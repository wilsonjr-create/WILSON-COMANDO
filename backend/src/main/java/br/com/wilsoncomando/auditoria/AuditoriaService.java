package br.com.wilsoncomando.auditoria;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Transactional(readOnly = true)
public class AuditoriaService {
    private static final Set<String> MODULOS = Set.of("AGENDA", "PAUTAS", "MILITARES", "ESCALAS", "PEDAGOGICO");
    private final JdbcTemplate jdbc;

    public AuditoriaService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public Pagina listar(String modulo, UUID registroId, Long antesDe, int tamanho) {
        if ((modulo != null && !MODULOS.contains(modulo)) || (antesDe != null && antesDe <= 0)
            || tamanho < 1 || tamanho > 100) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Filtros de auditoria inválidos.");
        }
        StringBuilder sql = new StringBuilder("""
            SELECT id, ocorrido_em, ator, modulo, acao, registro_id, versao
            FROM wc.auditoria WHERE 1=1
            """);
        List<Object> args = new ArrayList<>();
        if (modulo != null) { sql.append(" AND modulo = ?"); args.add(modulo); }
        if (registroId != null) { sql.append(" AND registro_id = ?"); args.add(registroId); }
        if (antesDe != null) { sql.append(" AND id < ?"); args.add(antesDe); }
        sql.append(" ORDER BY id DESC LIMIT ?");
        args.add(tamanho + 1);
        List<Item> itens = jdbc.query(sql.toString(), (rs, row) -> new Item(
            Long.toString(rs.getLong("id")), rs.getObject("ocorrido_em", OffsetDateTime.class).toInstant(),
            rs.getString("ator"), rs.getString("modulo"), rs.getString("acao"),
            rs.getObject("registro_id", UUID.class), rs.getLong("versao")), args.toArray());
        boolean temMais = itens.size() > tamanho;
        List<Item> pagina = List.copyOf(itens.subList(0, Math.min(tamanho, itens.size())));
        return new Pagina(pagina, temMais ? pagina.get(pagina.size() - 1).id() : null);
    }

    // ID do log via string para evitar perda de precisão no JavaScript.
    public record Item(String id, Instant ocorridoEm, String ator, String modulo, String acao,
                       UUID registroId, long versao) {}
    public record Pagina(List<Item> registros, String proximoAntesDe) {}
}
