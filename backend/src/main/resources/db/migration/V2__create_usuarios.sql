CREATE TABLE wc.usuarios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    login VARCHAR(80) NOT NULL UNIQUE,
    nome VARCHAR(120) NOT NULL,
    senha_hash VARCHAR(100) NOT NULL,
    perfil VARCHAR(30) NOT NULL,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT ck_usuario_login
        CHECK (login ~ '^[a-z0-9._-]{3,80}$'),

    CONSTRAINT ck_usuario_nome
        CHECK (length(trim(nome)) > 0),

    CONSTRAINT ck_usuario_perfil
        CHECK (perfil IN (
            'COMANDANTE', 'COORDENACAO', 'SECRETARIA', 'MILITAR', 'PROFESSOR'
        ))
);

GRANT SELECT, INSERT, UPDATE ON wc.usuarios TO wc_app;
