-- Wilson Comando Cloud 16.2B: opaque server sessions and distributed login throttle.
CREATE TABLE wc.cloud_sessoes (
    token_hash VARCHAR(64) PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    usuario_id UUID NOT NULL REFERENCES wc.usuarios(id) ON DELETE CASCADE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expira_em TIMESTAMPTZ NOT NULL DEFAULT (CURRENT_TIMESTAMP + INTERVAL '30 minutes'),
    CHECK (expira_em > criado_em AND expira_em <= criado_em + INTERVAL '30 minutes')
);
CREATE INDEX ix_cloud_sessoes_expira ON wc.cloud_sessoes(expira_em);
CREATE INDEX ix_cloud_sessoes_usuario ON wc.cloud_sessoes(usuario_id);

-- Global bounded login budget: one commander, no tracking of usernames/IP addresses.
CREATE TABLE wc.cloud_tentativas_login (
    singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
    janela TIMESTAMPTZ NOT NULL,
    tentativas INTEGER NOT NULL CHECK (tentativas BETWEEN 1 AND 7)
);
REVOKE ALL ON wc.cloud_sessoes, wc.cloud_tentativas_login FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, DELETE ON wc.cloud_sessoes TO wc_cloud_app;
GRANT SELECT, INSERT, UPDATE ON wc.cloud_tentativas_login TO wc_cloud_app;
ALTER TABLE wc.cloud_sessoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE wc.cloud_tentativas_login ENABLE ROW LEVEL SECURITY;
CREATE POLICY wc_session_read ON wc.cloud_sessoes FOR SELECT TO wc_cloud_app USING (true);
CREATE POLICY wc_session_insert ON wc.cloud_sessoes FOR INSERT TO wc_cloud_app WITH CHECK (true);
CREATE POLICY wc_session_delete ON wc.cloud_sessoes FOR DELETE TO wc_cloud_app USING (true);
CREATE POLICY wc_limit_read ON wc.cloud_tentativas_login FOR SELECT TO wc_cloud_app USING (true);
CREATE POLICY wc_limit_insert ON wc.cloud_tentativas_login FOR INSERT TO wc_cloud_app WITH CHECK (true);
CREATE POLICY wc_limit_update ON wc.cloud_tentativas_login FOR UPDATE TO wc_cloud_app USING (true) WITH CHECK (true);
