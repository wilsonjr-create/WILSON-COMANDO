CREATE TABLE wc.eventos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    titulo VARCHAR(160) NOT NULL,
    descricao TEXT,
    categoria VARCHAR(32) NOT NULL,
    inicio TIMESTAMPTZ NOT NULL,
    fim TIMESTAMPTZ,
    local VARCHAR(160),
    situacao VARCHAR(20) NOT NULL DEFAULT 'AGENDADO',
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    versao BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT ck_evento_titulo
        CHECK (length(trim(titulo)) > 0),

    CONSTRAINT ck_evento_categoria
        CHECK (categoria IN (
            'EVENTO',
            'PEDAGOGICA',
            'DISCIPLINAR',
            'PROFESSORES'
        )),

    CONSTRAINT ck_evento_situacao
        CHECK (situacao IN (
            'AGENDADO',
            'CONCLUIDO',
            'CANCELADO'
        )),

    CONSTRAINT ck_evento_periodo
        CHECK (fim IS NULL OR fim > inicio),

    CONSTRAINT ck_evento_versao
        CHECK (versao >= 0)
);

CREATE INDEX idx_eventos_inicio
    ON wc.eventos (inicio);

GRANT SELECT, INSERT, UPDATE
    ON wc.eventos TO wc_app;
