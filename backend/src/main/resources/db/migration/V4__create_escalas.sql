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

GRANT SELECT, INSERT, UPDATE ON wc.militares, wc.escalas TO wc_app;
