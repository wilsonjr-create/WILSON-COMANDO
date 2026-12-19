package br.com.wilsoncomando.auditoria;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/** Contexto exclusivamente transacional; nunca usa cabeçalho ou campo enviado pelo cliente. */
public final class AuditoriaContexto {
    private static final String SEM_SESSAO = "SEM_SESSAO";

    private AuditoriaContexto() {}

    public static void definirDaSessao(JdbcTemplate jdbc) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        definir(jdbc, auth != null && auth.isAuthenticated()
            && !(auth instanceof AnonymousAuthenticationToken) ? auth.getName() : null);
    }

    /** Autor recebido internamente a partir da autenticação nos controllers. */
    public static void definir(JdbcTemplate jdbc, String autor) {
        if (!TransactionSynchronizationManager.isActualTransactionActive()) {
            throw new IllegalStateException("Auditoria requer transação ativa.");
        }
        String login = autor != null && autor.matches("[a-z0-9._-]{3,80}") ? autor : SEM_SESSAO;
        jdbc.queryForObject("SELECT pg_catalog.set_config('wc.audit_actor', ?, true)", String.class, login);
    }
}
