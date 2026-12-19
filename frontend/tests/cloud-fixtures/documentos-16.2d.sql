-- Additive cloud migration. Run only against the Wilson Comando cloud project.
-- No school records, passwords or files are inserted.
BEGIN;
CREATE TABLE wc.documentos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    titulo varchar(160) NOT NULL CHECK (length(btrim(titulo)) BETWEEN 1 AND 160),
    categoria varchar(24) NOT NULL CHECK (categoria IN ('ADMINISTRATIVO','PEDAGOGICO','ATAS','NORMAS','OUTROS')),
    nome_arquivo varchar(180) NOT NULL CHECK (length(btrim(nome_arquivo)) BETWEEN 1 AND 180),
    formato varchar(4) NOT NULL CHECK (formato IN ('pdf','docx','xlsx')),
    conteudo bytea NOT NULL,
    tamanho integer GENERATED ALWAYS AS (octet_length(conteudo)) STORED CHECK (tamanho BETWEEN 1 AND 3145728),
    sha256 varchar(64) NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    criado_em timestamptz NOT NULL DEFAULT now(),
    CHECK (lower(right(nome_arquivo,length(formato)+1)) = '.'||formato)
);
CREATE TABLE wc.documentos_quota (
    singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
    arquivos integer NOT NULL DEFAULT 0 CHECK(arquivos BETWEEN 0 AND 200),
    bytes bigint NOT NULL DEFAULT 0 CHECK(bytes BETWEEN 0 AND 67108864)
);
INSERT INTO wc.documentos_quota(singleton) VALUES(true);

ALTER TABLE wc.documentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE wc.documentos_quota ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON wc.documentos,wc.documentos_quota FROM PUBLIC,anon,authenticated,service_role,wc_cloud_app;
GRANT SELECT, INSERT, DELETE ON wc.documentos TO wc_cloud_app;
CREATE POLICY wc_server_read ON wc.documentos FOR SELECT TO wc_cloud_app USING (true);
CREATE POLICY wc_server_insert ON wc.documentos FOR INSERT TO wc_cloud_app WITH CHECK (true);
CREATE POLICY wc_server_delete ON wc.documentos FOR DELETE TO wc_cloud_app USING (true);

-- Extend the existing audit vocabulary without changing existing records.
ALTER TABLE wc.auditoria ADD CONSTRAINT auditoria_modulo_16_2d_check
 CHECK(modulo IN ('AGENDA','PAUTAS','MILITARES','ESCALAS','PEDAGOGICO','DOCUMENTOS'));
ALTER TABLE wc.auditoria DROP CONSTRAINT auditoria_modulo_check;

-- The quota row serializes concurrent writes. Reservation and audit share
-- the transaction with the bytes; failure rolls back the whole operation.
CREATE FUNCTION wc.controlar_documento() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text;
BEGIN
  IF TG_TABLE_SCHEMA <> 'wc' OR TG_TABLE_NAME <> 'documentos' OR TG_WHEN <> 'AFTER' OR TG_LEVEL <> 'ROW' THEN
    RAISE EXCEPTION 'Contexto invalido';
  END IF;
  actor := current_setting('wc.audit_actor',true);
  IF actor IS NULL OR actor !~ '^[a-z0-9._-]{3,80}$' THEN
    RAISE EXCEPTION 'Ator obrigatorio' USING ERRCODE='42501';
  END IF;
  IF TG_OP='INSERT' THEN
    UPDATE wc.documentos_quota SET arquivos=arquivos+1,bytes=bytes+NEW.tamanho
     WHERE singleton AND arquivos<200 AND bytes+NEW.tamanho<=67108864;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cota de documentos atingida' USING ERRCODE='23514'; END IF;
    INSERT INTO wc.auditoria(ator,modulo,acao,registro_id,versao) VALUES(actor,'DOCUMENTOS','CADASTRAR',NEW.id,0);
    RETURN NEW;
  ELSIF TG_OP='DELETE' THEN
    UPDATE wc.documentos_quota SET arquivos=arquivos-1,bytes=bytes-OLD.tamanho WHERE singleton;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cota ausente'; END IF;
    INSERT INTO wc.auditoria(ator,modulo,acao,registro_id,versao) VALUES(actor,'DOCUMENTOS','EXCLUIR',OLD.id,0);
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Operacao invalida';
END;
$$;
REVOKE ALL ON FUNCTION wc.controlar_documento() FROM PUBLIC,anon,authenticated,service_role,wc_cloud_app;
CREATE TRIGGER trg_documentos AFTER INSERT OR DELETE ON wc.documentos
FOR EACH ROW EXECUTE FUNCTION wc.controlar_documento();

COMMIT;
