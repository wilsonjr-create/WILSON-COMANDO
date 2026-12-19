-- Registro mínimo, na mesma transação do dado de negócio. Sem cópia de conteúdo.
CREATE TABLE wc.auditoria (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ocorrido_em TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    ator VARCHAR(80) NOT NULL CHECK (ator = 'SEM_SESSAO' OR ator ~ '^[a-z0-9._-]{3,80}$'),
    modulo VARCHAR(24) NOT NULL CHECK (modulo IN ('AGENDA','PAUTAS','MILITARES','ESCALAS','PEDAGOGICO')),
    acao VARCHAR(24) NOT NULL CHECK (acao IN ('CADASTRAR','ATUALIZAR','CANCELAR','CONCLUIR','FINALIZAR','ATIVAR','INATIVAR','EXCLUIR')),
    registro_id UUID NOT NULL,
    versao BIGINT NOT NULL CHECK (versao >= 0)
);
CREATE INDEX ix_auditoria_modulo_id ON wc.auditoria (modulo, id DESC);
CREATE INDEX ix_auditoria_registro_id ON wc.auditoria (registro_id, id DESC);

-- A aplicação não pode inserir, editar, remover ou truncar o histórico diretamente.
REVOKE ALL ON TABLE wc.auditoria FROM PUBLIC, wc_app;
GRANT SELECT ON TABLE wc.auditoria TO wc_app;
REVOKE ALL ON SEQUENCE wc.auditoria_id_seq FROM PUBLIC, wc_app;

-- O proprietário da migração insere através de triggers fixos. Schema explícito,
-- sem SQL dinâmico e com search_path restrito; não expõe uma API de escrita.
CREATE FUNCTION wc.registrar_auditoria() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_modulo TEXT;
    v_acao TEXT;
    v_ator TEXT;
    v_registro UUID;
    v_versao BIGINT;
BEGIN
    IF TG_TABLE_SCHEMA <> 'wc' OR TG_LEVEL <> 'ROW' OR TG_WHEN <> 'AFTER' THEN
        RAISE EXCEPTION 'Contexto de auditoria inválido.';
    END IF;
    CASE TG_TABLE_NAME
        WHEN 'eventos' THEN v_modulo := 'AGENDA';
        WHEN 'pautas' THEN v_modulo := 'PAUTAS';
        WHEN 'militares' THEN v_modulo := 'MILITARES';
        WHEN 'escalas' THEN v_modulo := 'ESCALAS';
        WHEN 'atividades_pedagogicas' THEN v_modulo := 'PEDAGOGICO';
        ELSE RAISE EXCEPTION 'Tabela de auditoria não autorizada.';
    END CASE;

    IF TG_OP = 'DELETE' THEN
        v_acao := 'EXCLUIR';
        v_versao := OLD.versao;
        IF v_modulo = 'PAUTAS' THEN v_registro := OLD.evento_id;
        ELSE v_registro := OLD.id; END IF;
    ELSE
        v_versao := NEW.versao;
        IF v_modulo = 'PAUTAS' THEN v_registro := NEW.evento_id;
        ELSE v_registro := NEW.id; END IF;
        IF TG_OP = 'INSERT' THEN
            v_acao := 'CADASTRAR';
        ELSIF TG_OP = 'UPDATE' THEN
            IF NEW IS NOT DISTINCT FROM OLD THEN RETURN NULL; END IF;
            v_acao := 'ATUALIZAR';
            IF v_modulo = 'MILITARES' THEN
                IF NEW.ativo IS DISTINCT FROM OLD.ativo THEN
                    v_acao := CASE WHEN NEW.ativo THEN 'ATIVAR' ELSE 'INATIVAR' END;
                END IF;
            ELSE
                IF NEW.situacao IS DISTINCT FROM OLD.situacao THEN
                    v_acao := CASE NEW.situacao
                        WHEN 'CANCELADO' THEN 'CANCELAR'
                        WHEN 'CANCELADA' THEN 'CANCELAR'
                        WHEN 'CONCLUIDO' THEN 'CONCLUIR'
                        WHEN 'CONCLUIDA' THEN 'CONCLUIR'
                        WHEN 'FINALIZADA' THEN 'FINALIZAR'
                        ELSE 'ATUALIZAR'
                    END;
                END IF;
            END IF;
        ELSE
            RAISE EXCEPTION 'Operação de auditoria inválida.';
        END IF;
    END IF;

    v_ator := pg_catalog.current_setting('wc.audit_actor', true);
    IF v_ator IS NULL OR v_ator !~ '^[a-z0-9._-]{3,80}$' THEN v_ator := 'SEM_SESSAO'; END IF;
    INSERT INTO wc.auditoria (ator, modulo, acao, registro_id, versao)
    VALUES (v_ator, v_modulo, v_acao, v_registro, v_versao);
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION wc.registrar_auditoria() FROM PUBLIC, wc_app;

CREATE TRIGGER trg_auditoria_eventos AFTER INSERT OR UPDATE OR DELETE ON wc.eventos
    FOR EACH ROW EXECUTE FUNCTION wc.registrar_auditoria();
CREATE TRIGGER trg_auditoria_pautas AFTER INSERT OR UPDATE OR DELETE ON wc.pautas
    FOR EACH ROW EXECUTE FUNCTION wc.registrar_auditoria();
CREATE TRIGGER trg_auditoria_militares AFTER INSERT OR UPDATE OR DELETE ON wc.militares
    FOR EACH ROW EXECUTE FUNCTION wc.registrar_auditoria();
CREATE TRIGGER trg_auditoria_escalas AFTER INSERT OR UPDATE OR DELETE ON wc.escalas
    FOR EACH ROW EXECUTE FUNCTION wc.registrar_auditoria();
CREATE TRIGGER trg_auditoria_pedagogico AFTER INSERT OR UPDATE OR DELETE ON wc.atividades_pedagogicas
    FOR EACH ROW EXECUTE FUNCTION wc.registrar_auditoria();
