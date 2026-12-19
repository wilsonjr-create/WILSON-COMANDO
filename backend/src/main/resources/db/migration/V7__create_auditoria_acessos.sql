-- Trilha separada da auditoria de negócio: autenticação não é mutação de agenda.
CREATE TABLE wc.auditoria_acessos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ocorrido_em TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    tipo VARCHAR(24) NOT NULL CHECK (tipo IN ('LOGIN_SUCESSO','LOGIN_FALHA','LOGIN_LIMITADO','LOGOUT')),
    ator VARCHAR(80),
    CONSTRAINT ck_auditoria_acessos_ator CHECK (
        (tipo IN ('LOGIN_SUCESSO','LOGOUT') AND ator IS NOT NULL AND ator ~ '^[a-z0-9._-]{3,80}$')
        OR (tipo IN ('LOGIN_FALHA','LOGIN_LIMITADO') AND ator IS NULL)
    )
);
CREATE INDEX ix_auditoria_acessos_tipo_id ON wc.auditoria_acessos (tipo, id DESC);
REVOKE ALL ON TABLE wc.auditoria_acessos FROM PUBLIC, wc_app;
GRANT SELECT ON TABLE wc.auditoria_acessos TO wc_app;
REVOKE ALL ON SEQUENCE wc.auditoria_acessos_id_seq FROM PUBLIC, wc_app;

CREATE FUNCTION wc.registrar_auditoria_acesso(p_tipo TEXT, p_ator TEXT) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    -- A tabela valida tipo e ator. Somente metadados de acesso, nunca a senha.
    INSERT INTO wc.auditoria_acessos(tipo, ator) VALUES (p_tipo, p_ator);
    RETURN TRUE;
END;
$$;
REVOKE ALL ON FUNCTION wc.registrar_auditoria_acesso(TEXT,TEXT) FROM PUBLIC, wc_app;
GRANT EXECUTE ON FUNCTION wc.registrar_auditoria_acesso(TEXT,TEXT) TO wc_app;
