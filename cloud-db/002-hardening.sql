-- Pin the search_path of every inherited trigger function.
ALTER FUNCTION wc.proteger_pauta_finalizada() SET search_path = pg_catalog, pg_temp;
ALTER FUNCTION wc.validar_escala() SET search_path = pg_catalog, pg_temp;
ALTER FUNCTION wc.validar_inativacao_militar() SET search_path = pg_catalog, pg_temp;
ALTER FUNCTION wc.proteger_atividade_encerrada() SET search_path = pg_catalog, pg_temp;

