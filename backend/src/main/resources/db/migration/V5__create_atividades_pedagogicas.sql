CREATE TABLE wc.atividades_pedagogicas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    titulo VARCHAR(160) NOT NULL CHECK (length(trim(titulo)) > 0),
    categoria VARCHAR(32) NOT NULL CHECK (categoria IN (
        'PERIODO_LETIVO', 'AVALIACAO', 'CONSELHO_DE_CLASSE', 'FORMACAO',
        'PROJETO', 'RECESSO', 'FERIADO', 'OUTRA'
    )),
    data_inicio DATE NOT NULL,
    data_fim DATE NOT NULL,
    responsavel VARCHAR(160),
    turma VARCHAR(120),
    local VARCHAR(160),
    descricao TEXT CHECK (char_length(descricao) <= 5000),
    situacao VARCHAR(20) NOT NULL DEFAULT 'PLANEJADA'
        CHECK (situacao IN ('PLANEJADA', 'CONCLUIDA', 'CANCELADA')),
    versao BIGINT NOT NULL DEFAULT 0 CHECK (versao >= 0),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    criado_por VARCHAR(80) NOT NULL,
    atualizado_por VARCHAR(80) NOT NULL,
    encerrado_em TIMESTAMPTZ,
    encerrado_por VARCHAR(80),
    CONSTRAINT ck_atividade_periodo CHECK (
        data_inicio >= DATE '1900-01-01' AND data_fim <= DATE '2199-12-31'
        AND data_fim >= data_inicio AND data_fim - data_inicio <= 365
    ),
    CONSTRAINT ck_atividade_encerramento CHECK (
        (situacao = 'PLANEJADA' AND encerrado_em IS NULL AND encerrado_por IS NULL)
        OR (situacao IN ('CONCLUIDA', 'CANCELADA') AND encerrado_em IS NOT NULL AND encerrado_por IS NOT NULL)
    )
);

CREATE INDEX ix_atividades_pedagogicas_inicio ON wc.atividades_pedagogicas (data_inicio, id);
CREATE INDEX ix_atividades_pedagogicas_fim ON wc.atividades_pedagogicas (data_fim);

-- A atividade encerrada permanece no histórico; nem a role da aplicação pode editá-la.
CREATE FUNCTION wc.proteger_atividade_encerrada() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.situacao IN ('CONCLUIDA', 'CANCELADA') THEN
        RAISE EXCEPTION 'A atividade encerrada não pode ser alterada.' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_proteger_atividade_encerrada
BEFORE UPDATE ON wc.atividades_pedagogicas
FOR EACH ROW EXECUTE FUNCTION wc.proteger_atividade_encerrada();

GRANT SELECT, INSERT, UPDATE ON wc.atividades_pedagogicas TO wc_app;
