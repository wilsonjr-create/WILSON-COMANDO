package br.com.wilsoncomando.auditoria;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AuditoriaAcessoService {
    public enum Tipo { LOGIN_SUCESSO, LOGIN_FALHA, LOGIN_LIMITADO, LOGOUT }
    private static final Logger log = LoggerFactory.getLogger(AuditoriaAcessoService.class);
    private final JdbcTemplate jdbc;

    public AuditoriaAcessoService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public void registrar(Tipo tipo, String atorAutenticado) {
        String ator = (tipo == Tipo.LOGIN_SUCESSO || tipo == Tipo.LOGOUT) ? atorAutenticado : null;
        if ((tipo == Tipo.LOGIN_SUCESSO || tipo == Tipo.LOGOUT)
                && (ator == null || !ator.matches("[a-z0-9._-]{3,80}"))) {
            log.warn("AUDITORIA_ACESSO_AUTOR_INVALIDO tipo={}", tipo);
            return;
        }
        try {
            jdbc.queryForObject("SELECT wc.registrar_auditoria_acesso(CAST(? AS TEXT), CAST(? AS TEXT))",
                Boolean.class, tipo.name(), ator);
        } catch (DataAccessException ex) {
            // Fail-open para autenticação: degradação do log não deve prender o operador.
            // Não inclui mensagem da exceção, login, senha, cookies nem corpo da solicitação.
            log.warn("AUDITORIA_ACESSO_INDISPONIVEL tipo={}", tipo);
        }
    }

    public Pagina listar(Tipo tipo, Long antesDe, int tamanho) {
        if (tamanho < 1 || tamanho > 100 || (antesDe != null && antesDe <= 0))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Filtros de acesso inválidos.");
        StringBuilder sql = new StringBuilder("""
            SELECT id, ocorrido_em, tipo, ator FROM wc.auditoria_acessos WHERE 1=1
            """);
        List<Object> args = new ArrayList<>();
        if (tipo != null) { sql.append(" AND tipo = ?"); args.add(tipo.name()); }
        if (antesDe != null) { sql.append(" AND id < ?"); args.add(antesDe); }
        sql.append(" ORDER BY id DESC LIMIT ?");
        args.add(tamanho + 1);
        var itens = jdbc.query(sql.toString(), (rs, row) -> new Item(
            Long.toString(rs.getLong("id")), rs.getObject("ocorrido_em", OffsetDateTime.class).toInstant(),
            Tipo.valueOf(rs.getString("tipo")), rs.getString("ator")), args.toArray());
        boolean mais = itens.size() > tamanho;
        List<Item> pagina = List.copyOf(itens.subList(0, Math.min(tamanho, itens.size())));
        return new Pagina(pagina, mais ? pagina.get(pagina.size() - 1).id() : null);
    }
    public record Item(String id, Instant ocorridoEm, Tipo tipo, String ator) {}
    public record Pagina(List<Item> registros, String proximoAntesDe) {}
}
