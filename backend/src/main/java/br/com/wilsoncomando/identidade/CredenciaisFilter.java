package br.com.wilsoncomando.identidade;

import br.com.wilsoncomando.auditoria.AuditoriaAcessoService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.filter.OncePerRequestFilter;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

final class CredenciaisFilter extends OncePerRequestFilter {
    private final LimiteLogin limite;
    private final AuditoriaAcessoService auditoria;

    CredenciaisFilter(LimiteLogin limite, AuditoriaAcessoService auditoria) {
        this.limite = limite;
        this.auditoria = auditoria;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !("POST".equals(request.getMethod())
            && (request.getContextPath() + "/api/v1/auth/login").equals(request.getRequestURI()));
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        String[] usuarios = request.getParameterValues("username");
        String login = usuarios != null && usuarios.length == 1 ? usuarios[0] : null;
        LimiteLogin.Permissao permissao = limite.admitir(login);
        if (!permissao.admitida()) {
            if (permissao.registrarBloqueio()) auditoria.registrar(AuditoriaAcessoService.Tipo.LOGIN_LIMITADO, null);
            response.setHeader("Retry-After", Integer.toString(permissao.esperaSegundos()));
            response.setHeader("Cache-Control", "no-store");
            response.setStatus(429);
            return;
        }
        boolean sucesso = false;
        try {
            String[] senhas = request.getParameterValues("password");
            String senha = senhas != null && senhas.length == 1 ? senhas[0] : null;
            if (request.getQueryString() != null || LimiteLogin.chave(login).isEmpty()
                    || senha == null || senha.isEmpty()
                    || senha.getBytes(StandardCharsets.UTF_8).length > 72) {
                auditoria.registrar(AuditoriaAcessoService.Tipo.LOGIN_FALHA, null);
                response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
                return;
            }
            chain.doFilter(request, response);
            // O success handler do Spring é o único que produz 204 nessa rota.
            sucesso = response.getStatus() == HttpServletResponse.SC_NO_CONTENT;
        } finally {
            limite.finalizar(permissao, sucesso);
        }
    }
}
