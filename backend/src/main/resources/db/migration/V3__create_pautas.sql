-- One meeting document per existing event. No destructive change to the agenda.
CREATE TABLE wc.pautas (
    evento_id UUID PRIMARY KEY REFERENCES wc.eventos(id) ON DELETE RESTRICT,
    pauta TEXT NOT NULL,
    participantes TEXT,
    ata TEXT,
    decisoes TEXT,
    encaminhamentos TEXT,
    situacao VARCHAR(20) NOT NULL DEFAULT 'RASCUNHO',
    versao BIGINT NOT NULL DEFAULT 0,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    criado_por VARCHAR(80) NOT NULL,
    atualizado_por VARCHAR(80) NOT NULL,
    finalizada_em TIMESTAMPTZ,
    finalizada_por VARCHAR(80),
    titulo_snapshot VARCHAR(160),
    categoria_snapshot VARCHAR(32),
    inicio_snapshot TIMESTAMPTZ,
    fim_snapshot TIMESTAMPTZ,
    local_snapshot VARCHAR(160),

    CONSTRAINT ck_pauta_texto CHECK (length(trim(pauta)) > 0 AND char_length(pauta) <= 10000),
    CONSTRAINT ck_pauta_participantes CHECK (char_length(participantes) <= 6000),
    CONSTRAINT ck_pauta_ata CHECK (char_length(ata) <= 20000),
    CONSTRAINT ck_pauta_decisoes CHECK (char_length(decisoes) <= 10000),
    CONSTRAINT ck_pauta_encaminhamentos CHECK (char_length(encaminhamentos) <= 10000),
    CONSTRAINT ck_pauta_versao CHECK (versao >= 0),
    CONSTRAINT ck_pauta_situacao CHECK (situacao IN ('RASCUNHO', 'FINALIZADA')),
    CONSTRAINT ck_pauta_finalizacao CHECK (
        (situacao = 'RASCUNHO'
            AND finalizada_em IS NULL AND finalizada_por IS NULL
            AND titulo_snapshot IS NULL AND categoria_snapshot IS NULL
            AND inicio_snapshot IS NULL AND fim_snapshot IS NULL AND local_snapshot IS NULL)
        OR
        (situacao = 'FINALIZADA'
            AND finalizada_em IS NOT NULL AND finalizada_por IS NOT NULL
            AND titulo_snapshot IS NOT NULL AND categoria_snapshot IS NOT NULL
            AND inicio_snapshot IS NOT NULL
            AND categoria_snapshot IN ('PEDAGOGICA', 'DISCIPLINAR', 'PROFESSORES')
            AND participantes IS NOT NULL AND length(trim(participantes)) > 0
            AND ata IS NOT NULL AND length(trim(ata)) > 0)
    ),
    CONSTRAINT ck_pauta_periodo_snapshot CHECK (
        fim_snapshot IS NULL OR fim_snapshot > inicio_snapshot
    )
);

CREATE INDEX ix_pautas_atualizado_em ON wc.pautas (atualizado_em DESC, evento_id);

-- A finalized record cannot be changed even by an accidental SQL update
-- performed with the application database role.
CREATE FUNCTION wc.proteger_pauta_finalizada() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.situacao = 'FINALIZADA' THEN
        RAISE EXCEPTION 'Uma ata finalizada não pode ser alterada.'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_pauta_finalizada_imutavel
BEFORE UPDATE ON wc.pautas
FOR EACH ROW EXECUTE FUNCTION wc.proteger_pauta_finalizada();

-- Application can read/create/update records, not delete them or change the schema.
GRANT SELECT, INSERT, UPDATE ON wc.pautas TO wc_app;
