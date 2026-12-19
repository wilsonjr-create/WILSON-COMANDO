-- Wilson Comando Cloud | Phase 16.2A | PostgreSQL 17 / Supabase
-- For a newly provisioned project only. No business records, accounts or passwords.
-- Source: wilsonjr-create/WILSON-COMANDO, local edition V1–V7.
-- Keep wc private; never add it to PostgREST exposed schemas.
-- The Next.js backend will use a dedicated credential, not postgres/service_role.
-- The application role remains NOLOGIN until secure credential provisioning.
CREATE ROLE wc_cloud_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;
CREATE SCHEMA wc AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA wc FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA wc TO wc_cloud_app;

-- Supabase Auth owns the password and identity; this is the private authorization profile.
CREATE TABLE wc.usuarios (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
    login VARCHAR(80) NOT NULL UNIQUE CHECK (login ~ '^[a-z0-9._-]{3,80}$'),
    email VARCHAR(254) NOT NULL UNIQUE CHECK (email = lower(trim(email)) AND position('@' IN email) > 1),
    nome VARCHAR(120) NOT NULL CHECK (length(trim(nome)) > 0),
    perfil VARCHAR(30) NOT NULL CHECK (perfil IN ('COMANDANTE','COORDENACAO','SECRETARIA','MILITAR','PROFESSOR')),
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- Provisioning remains admin-only; the runtime may only read the profiles.
GRANT SELECT ON wc.usuarios TO wc_cloud_app;

-- Adapted from V1__create_eventos.sql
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
    ON wc.eventos TO wc_cloud_app;


-- Adapted from V3__create_pautas.sql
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
GRANT SELECT, INSERT, UPDATE ON wc.pautas TO wc_cloud_app;


-- Adapted from V4__create_escalas.sql
CREATE TABLE wc.militares (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nome VARCHAR(120) NOT NULL CHECK (length(trim(nome)) > 0),
    posto_graduacao VARCHAR(60) NOT NULL CHECK (length(trim(posto_graduacao)) > 0),
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    versao BIGINT NOT NULL DEFAULT 0 CHECK (versao >= 0),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    criado_por VARCHAR(80) NOT NULL,
    atualizado_por VARCHAR(80) NOT NULL
);

CREATE TABLE wc.escalas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    militar_id UUID NOT NULL REFERENCES wc.militares(id) ON DELETE RESTRICT,
    funcao VARCHAR(120) NOT NULL CHECK (length(trim(funcao)) > 0),
    inicio TIMESTAMPTZ NOT NULL,
    fim TIMESTAMPTZ NOT NULL,
    observacao TEXT CHECK (char_length(observacao) <= 2000),
    situacao VARCHAR(20) NOT NULL DEFAULT 'AGENDADA' CHECK (situacao IN ('AGENDADA', 'CANCELADA')),
    versao BIGINT NOT NULL DEFAULT 0 CHECK (versao >= 0),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    criado_por VARCHAR(80) NOT NULL,
    atualizado_por VARCHAR(80) NOT NULL,
    cancelado_em TIMESTAMPTZ,
    cancelado_por VARCHAR(80),
    CONSTRAINT ck_escala_periodo CHECK (fim > inicio AND fim - inicio <= INTERVAL '48 hours'),
    CONSTRAINT ck_escala_cancelamento CHECK (
        (situacao = 'AGENDADA' AND cancelado_em IS NULL AND cancelado_por IS NULL)
        OR (situacao = 'CANCELADA' AND cancelado_em IS NOT NULL AND cancelado_por IS NOT NULL)
    )
);

CREATE INDEX ix_militares_nome ON wc.militares (nome, id);
CREATE INDEX ix_escalas_periodo ON wc.escalas (inicio, fim);
CREATE INDEX ix_escalas_militar_ativo ON wc.escalas (militar_id, inicio, fim)
    WHERE situacao = 'AGENDADA';

-- Serialize writes for each military member, including direct application-role writes.
-- Explicit service locking also serializes overlap checks before issuing writes.
CREATE FUNCTION wc.validar_escala() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE militar_ativo BOOLEAN;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF OLD.situacao = 'CANCELADA' THEN
            RAISE EXCEPTION 'Uma escala cancelada não pode ser alterada.' USING ERRCODE = '23514';
        END IF;
        IF NEW.militar_id <> OLD.militar_id THEN
            RAISE EXCEPTION 'O militar de uma escala não pode ser substituído diretamente.' USING ERRCODE = '23514';
        END IF;
    END IF;
    SELECT ativo INTO militar_ativo FROM wc.militares WHERE id = NEW.militar_id FOR UPDATE;
    IF NEW.situacao = 'AGENDADA' THEN
        IF militar_ativo IS DISTINCT FROM TRUE THEN
            RAISE EXCEPTION 'Militar indisponível.' USING ERRCODE = '23514';
        END IF;
        IF EXISTS (
            SELECT 1 FROM wc.escalas
            WHERE militar_id = NEW.militar_id AND situacao = 'AGENDADA'
                AND id <> NEW.id AND inicio < NEW.fim AND fim > NEW.inicio
        ) THEN
            RAISE EXCEPTION 'Já existe uma escala neste período.' USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_validar_escala
BEFORE INSERT OR UPDATE ON wc.escalas
FOR EACH ROW EXECUTE FUNCTION wc.validar_escala();

CREATE FUNCTION wc.validar_inativacao_militar() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.ativo AND NOT NEW.ativo AND EXISTS (
        SELECT 1 FROM wc.escalas WHERE militar_id = NEW.id
            AND situacao = 'AGENDADA' AND fim > CURRENT_TIMESTAMP
    ) THEN
        RAISE EXCEPTION 'Militar possui escalas vigentes ou futuras.' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_validar_inativacao_militar
BEFORE UPDATE OF ativo ON wc.militares
FOR EACH ROW EXECUTE FUNCTION wc.validar_inativacao_militar();

GRANT SELECT, INSERT, UPDATE ON wc.militares, wc.escalas TO wc_cloud_app;


-- Adapted from V5__create_atividades_pedagogicas.sql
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

GRANT SELECT, INSERT, UPDATE ON wc.atividades_pedagogicas TO wc_cloud_app;


-- Adapted from V6__create_auditoria.sql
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
REVOKE ALL ON TABLE wc.auditoria FROM PUBLIC, wc_cloud_app;
GRANT SELECT ON TABLE wc.auditoria TO wc_cloud_app;
REVOKE ALL ON SEQUENCE wc.auditoria_id_seq FROM PUBLIC, wc_cloud_app;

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
REVOKE ALL ON FUNCTION wc.registrar_auditoria() FROM PUBLIC, wc_cloud_app;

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


-- Adapted from V7__create_auditoria_acessos.sql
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
REVOKE ALL ON TABLE wc.auditoria_acessos FROM PUBLIC, wc_cloud_app;
GRANT SELECT ON TABLE wc.auditoria_acessos TO wc_cloud_app;
REVOKE ALL ON SEQUENCE wc.auditoria_acessos_id_seq FROM PUBLIC, wc_cloud_app;

CREATE FUNCTION wc.registrar_auditoria_acesso(p_tipo TEXT, p_ator TEXT) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    -- A tabela valida tipo e ator. Somente metadados de acesso, nunca a senha.
    INSERT INTO wc.auditoria_acessos(tipo, ator) VALUES (p_tipo, p_ator);
    RETURN TRUE;
END;
$$;
REVOKE ALL ON FUNCTION wc.registrar_auditoria_acesso(TEXT,TEXT) FROM PUBLIC, wc_cloud_app;
GRANT EXECUTE ON FUNCTION wc.registrar_auditoria_acesso(TEXT,TEXT) TO wc_cloud_app;

-- Supabase exposure boundary: application tables are not accessible to browser/API roles.
REVOKE ALL ON ALL TABLES IN SCHEMA wc FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA wc FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA wc FROM PUBLIC, anon, authenticated, service_role;

-- The trusted server role sees only permitted operations. No direct DELETE,
-- no profile mutation, and no direct audit insertion/update/truncation.
-- User authorization is enforced by the Next.js backend, not JWT user_metadata.
DO $rls$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['eventos','pautas','militares','escalas','atividades_pedagogicas','usuarios','auditoria','auditoria_acessos'] LOOP
        EXECUTE format('ALTER TABLE wc.%I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('CREATE POLICY wc_server_read ON wc.%I FOR SELECT TO wc_cloud_app USING (true)', t);
    END LOOP;
    FOREACH t IN ARRAY ARRAY['eventos','pautas','militares','escalas','atividades_pedagogicas'] LOOP
        EXECUTE format('CREATE POLICY wc_server_insert ON wc.%I FOR INSERT TO wc_cloud_app WITH CHECK (true)', t);
        EXECUTE format('CREATE POLICY wc_server_update ON wc.%I FOR UPDATE TO wc_cloud_app USING (true) WITH CHECK (true)', t);
    END LOOP;
END;
$rls$;

-- Allow the database administrator to explicitly assume the restricted role for validation.
GRANT wc_cloud_app TO postgres WITH INHERIT FALSE, SET TRUE;

-- Pin the search_path of every inherited trigger function.
ALTER FUNCTION wc.proteger_pauta_finalizada() SET search_path = pg_catalog, pg_temp;
ALTER FUNCTION wc.validar_escala() SET search_path = pg_catalog, pg_temp;
ALTER FUNCTION wc.validar_inativacao_militar() SET search_path = pg_catalog, pg_temp;
ALTER FUNCTION wc.proteger_atividade_encerrada() SET search_path = pg_catalog, pg_temp;

