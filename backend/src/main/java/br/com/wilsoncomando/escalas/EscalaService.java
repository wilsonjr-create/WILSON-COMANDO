package br.com.wilsoncomando.escalas;

import br.com.wilsoncomando.escalas.EscalaDtos.*;
import br.com.wilsoncomando.auditoria.AuditoriaContexto;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.server.ResponseStatusException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.*;
import java.util.List;
import java.util.UUID;

@Service
@Validated
@Transactional(readOnly = true)
public class EscalaService {
    private static final ZoneId BRASILIA = ZoneId.of("America/Sao_Paulo");
    private static final String SELECT_MILITAR = """
        SELECT id, nome, posto_graduacao, ativo, versao, criado_em, atualizado_em FROM wc.militares
        """;
    private static final String SELECT_ESCALA = """
        SELECT s.id, s.militar_id, m.nome, m.posto_graduacao, m.ativo AS militar_ativo,
            s.funcao, s.inicio, s.fim, s.observacao, s.situacao, s.versao,
            s.criado_em, s.atualizado_em, s.cancelado_em
        FROM wc.escalas s JOIN wc.militares m ON m.id = s.militar_id
        """;
    private final JdbcTemplate jdbc;
    public EscalaService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @Transactional
    public MilitarResponse criarMilitar(@NotNull @Valid MilitarRequest request, String autor) {
        AuditoriaContexto.definir(jdbc, autor);
        validarNovaVersao(request.versao());
        UUID id = UUID.randomUUID();
        jdbc.update("""
            INSERT INTO wc.militares (id, nome, posto_graduacao, ativo, criado_por, atualizado_por)
            VALUES (?, ?, ?, ?, ?, ?)
            """, id, request.nome().strip(), request.postoGraduacao().strip(),
            request.ativo() == null || request.ativo(), autor, autor);
        return militar(id);
    }

    public MilitarResponse militar(UUID id) {
        return jdbc.query(SELECT_MILITAR + " WHERE id = ?", EscalaService::mapMilitar, id)
            .stream().findFirst().orElseThrow(() -> erro(HttpStatus.NOT_FOUND, "Militar não encontrado."));
    }

    public MilitarPagina militares(int pagina, int tamanho, boolean somenteAtivos) {
        long offset = offset(pagina, tamanho);
        String filtro = somenteAtivos ? " WHERE ativo = TRUE" : "";
        long total = contar("SELECT count(*) FROM wc.militares" + filtro);
        List<MilitarResponse> itens = jdbc.query(SELECT_MILITAR + filtro +
            " ORDER BY nome, id LIMIT ? OFFSET ?", EscalaService::mapMilitar, tamanho, offset);
        return new MilitarPagina(itens, pagina, tamanho, total, paginas(total, tamanho));
    }

    @Transactional
    public MilitarResponse atualizarMilitar(UUID id, @NotNull @Valid MilitarRequest request, String autor) {
        AuditoriaContexto.definir(jdbc, autor);
        MilitarResponse atual = bloquearMilitar(id);
        verificarVersao(atual.versao(), request.versao());
        if (request.ativo() == null) throw erro(HttpStatus.BAD_REQUEST, "Informe a situação do militar.");
        if (atual.ativo() && !request.ativo() && Boolean.TRUE.equals(jdbc.queryForObject("""
            SELECT EXISTS (SELECT 1 FROM wc.escalas WHERE militar_id = ?
                AND situacao = 'AGENDADA' AND fim > CURRENT_TIMESTAMP)
            """, Boolean.class, id))) {
            throw erro(HttpStatus.CONFLICT, "Cancele as escalas vigentes ou futuras antes de inativar o militar.");
        }
        verificarAlteracao(jdbc.update("""
            UPDATE wc.militares SET nome = ?, posto_graduacao = ?, ativo = ?,
                atualizado_em = CURRENT_TIMESTAMP, atualizado_por = ?, versao = versao + 1
            WHERE id = ? AND versao = ?
            """, request.nome().strip(), request.postoGraduacao().strip(), request.ativo(),
            autor, id, request.versao()));
        return militar(id);
    }

    @Transactional
    public EscalaResponse criarEscala(@NotNull @Valid EscalaRequest request, String autor) {
        AuditoriaContexto.definir(jdbc, autor);
        validarNovaVersao(request.versao());
        validarTurno(request.inicio(), request.fim());
        MilitarResponse militar = bloquearMilitar(request.militarId());
        verificarAtivo(militar);
        UUID id = UUID.randomUUID();
        verificarSobreposicao(militar.id(), id, request.inicio(), request.fim());
        try {
            jdbc.update("""
                INSERT INTO wc.escalas (id, militar_id, funcao, inicio, fim, observacao, criado_por, atualizado_por)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """, id, militar.id(), request.funcao().strip(), banco(request.inicio()),
                banco(request.fim()), normalizar(request.observacao()), autor, autor);
        } catch (DataIntegrityViolationException ex) {
            throw erro(HttpStatus.CONFLICT, "Não foi possível cadastrar a escala. Confira o militar e o período.");
        }
        return escala(id);
    }

    public EscalaResponse escala(UUID id) {
        return jdbc.query(SELECT_ESCALA + " WHERE s.id = ?", EscalaService::mapEscala, id)
            .stream().findFirst().orElseThrow(() -> erro(HttpStatus.NOT_FOUND, "Escala não encontrada."));
    }

    public EscalaPagina escalas(Instant de, Instant ate, int pagina, int tamanho) {
        if (de == null || ate == null || !ate.isAfter(de)
                || Duration.between(de, ate).compareTo(Duration.ofDays(367)) > 0) {
            throw erro(HttpStatus.BAD_REQUEST, "Informe um intervalo válido de até 367 dias.");
        }
        long offset = offset(pagina, tamanho);
        long total = contar("SELECT count(*) FROM wc.escalas WHERE inicio < ? AND fim > ?", banco(ate), banco(de));
        List<EscalaResponse> itens = jdbc.query(SELECT_ESCALA +
            " WHERE s.inicio < ? AND s.fim > ? ORDER BY s.inicio, s.id LIMIT ? OFFSET ?",
            EscalaService::mapEscala, banco(ate), banco(de), tamanho, offset);
        return new EscalaPagina(itens, pagina, tamanho, total, paginas(total, tamanho));
    }

    @Transactional
    public EscalaResponse atualizarEscala(UUID id, @NotNull @Valid EscalaRequest request, String autor) {
        AuditoriaContexto.definir(jdbc, autor);
        validarTurno(request.inicio(), request.fim());
        // All mutations lock the military row before checking the shift/version.
        UUID militarId = escala(id).militarId();
        MilitarResponse militar = bloquearMilitar(militarId);
        EscalaResponse atual = escala(id);
        verificarVersao(atual.versao(), request.versao());
        verificarAgendada(atual);
        verificarAtivo(militar);
        if (!militarId.equals(request.militarId())) {
            throw erro(HttpStatus.BAD_REQUEST, "Para substituir o militar, cancele a escala e cadastre outra.");
        }
        verificarSobreposicao(militarId, id, request.inicio(), request.fim());
        verificarAlteracao(jdbc.update("""
            UPDATE wc.escalas SET funcao = ?, inicio = ?, fim = ?, observacao = ?,
                atualizado_em = CURRENT_TIMESTAMP, atualizado_por = ?, versao = versao + 1
            WHERE id = ? AND versao = ? AND situacao = 'AGENDADA'
            """, request.funcao().strip(), banco(request.inicio()), banco(request.fim()),
            normalizar(request.observacao()), autor, id, request.versao()));
        return escala(id);
    }

    @Transactional
    public EscalaResponse cancelarEscala(UUID id, @NotNull @Valid CancelarRequest request, String autor) {
        AuditoriaContexto.definir(jdbc, autor);
        bloquearMilitar(escala(id).militarId());
        EscalaResponse atual = escala(id);
        verificarVersao(atual.versao(), request.versao());
        if ("CANCELADA".equals(atual.situacao())) return atual;
        verificarAlteracao(jdbc.update("""
            UPDATE wc.escalas SET situacao = 'CANCELADA', cancelado_em = CURRENT_TIMESTAMP, cancelado_por = ?,
                atualizado_em = CURRENT_TIMESTAMP, atualizado_por = ?, versao = versao + 1
            WHERE id = ? AND versao = ? AND situacao = 'AGENDADA'
            """, autor, autor, id, request.versao()));
        return escala(id);
    }

    public ResumoHoje hoje() {
        Instant agora = Instant.now();
        LocalDate dia = agora.atZone(BRASILIA).toLocalDate();
        Instant inicio = dia.atStartOfDay(BRASILIA).toInstant();
        Instant fim = dia.plusDays(1).atStartOfDay(BRASILIA).toInstant();
        return jdbc.queryForObject("""
            SELECT count(DISTINCT militar_id) FILTER (WHERE inicio <= ? AND fim > ?) AS militares,
                count(*) AS turnos
            FROM wc.escalas
            WHERE situacao = 'AGENDADA' AND inicio < ? AND fim > ?
            """, (rs, row) -> new ResumoHoje(dia, agora, rs.getLong("militares"), rs.getLong("turnos")),
            banco(agora), banco(agora), banco(fim), banco(inicio));
    }

    private MilitarResponse bloquearMilitar(UUID id) {
        return jdbc.query(SELECT_MILITAR + " WHERE id = ? FOR UPDATE", EscalaService::mapMilitar, id)
            .stream().findFirst().orElseThrow(() -> erro(HttpStatus.NOT_FOUND, "Militar não encontrado."));
    }

    private void verificarSobreposicao(UUID militarId, UUID ignorarId, Instant inicio, Instant fim) {
        if (Boolean.TRUE.equals(jdbc.queryForObject("""
            SELECT EXISTS (SELECT 1 FROM wc.escalas WHERE militar_id = ?
                AND id <> ? AND situacao = 'AGENDADA' AND inicio < ? AND fim > ?)
            """, Boolean.class, militarId, ignorarId, banco(fim), banco(inicio)))) {
            throw erro(HttpStatus.CONFLICT, "Este militar já está escalado durante o período informado.");
        }
    }

    private static MilitarResponse mapMilitar(ResultSet rs, int row) throws SQLException {
        return new MilitarResponse(rs.getObject("id", UUID.class), rs.getString("nome"),
            rs.getString("posto_graduacao"), rs.getBoolean("ativo"), rs.getLong("versao"),
            instante(rs, "criado_em"), instante(rs, "atualizado_em"));
    }

    private static EscalaResponse mapEscala(ResultSet rs, int row) throws SQLException {
        return new EscalaResponse(rs.getObject("id", UUID.class), rs.getObject("militar_id", UUID.class),
            rs.getString("nome"), rs.getString("posto_graduacao"), rs.getBoolean("militar_ativo"),
            rs.getString("funcao"), instante(rs, "inicio"), instante(rs, "fim"),
            rs.getString("observacao"), rs.getString("situacao"), rs.getLong("versao"),
            instante(rs, "criado_em"), instante(rs, "atualizado_em"), instante(rs, "cancelado_em"));
    }

    private long contar(String sql, Object... args) {
        Long total = jdbc.queryForObject(sql, Long.class, args);
        return total == null ? 0 : total;
    }
    private static long offset(int pagina, int tamanho) {
        if (pagina < 0 || tamanho < 1 || tamanho > 100) throw erro(HttpStatus.BAD_REQUEST, "Página inválida ou tamanho fora de 1 a 100.");
        return (long) pagina * tamanho;
    }
    private static long paginas(long total, int tamanho) { return (total + tamanho - 1) / tamanho; }
    private static void validarTurno(Instant inicio, Instant fim) {
        if (inicio == null || fim == null || !fim.isAfter(inicio) ||
            Duration.between(inicio, fim).compareTo(Duration.ofHours(48)) > 0) {
            throw erro(HttpStatus.BAD_REQUEST, "O término deve ser posterior ao início e o turno deve ter no máximo 48 horas.");
        }
        // PostgreSQL stores microseconds; reject sub-microsecond boundaries rather than rounding silently.
        if (inicio.getNano() % 1000 != 0 || fim.getNano() % 1000 != 0) {
            throw erro(HttpStatus.BAD_REQUEST, "Informe horários com precisão de até microssegundos.");
        }
    }
    private static void verificarAtivo(MilitarResponse militar) {
        if (!militar.ativo()) throw erro(HttpStatus.CONFLICT, "Selecione um militar ativo.");
    }
    private static void verificarAgendada(EscalaResponse escala) {
        if (!"AGENDADA".equals(escala.situacao())) throw erro(HttpStatus.CONFLICT, "A escala cancelada não pode ser alterada.");
    }
    private static void validarNovaVersao(Long versao) {
        if (versao != null) throw erro(HttpStatus.BAD_REQUEST, "Não informe versão em um novo cadastro.");
    }
    private static void verificarVersao(long atual, Long enviada) {
        if (enviada == null || enviada < 0) throw erro(HttpStatus.BAD_REQUEST, "Informe a versão atual do registro.");
        if (atual != enviada) throw erro(HttpStatus.CONFLICT, "O registro foi alterado. Atualize antes de continuar.");
    }
    private static void verificarAlteracao(int quantidade) {
        if (quantidade != 1) throw erro(HttpStatus.CONFLICT, "O registro foi alterado. Atualize antes de continuar.");
    }
    private static String normalizar(String valor) { return valor == null || valor.isBlank() ? null : valor.strip(); }
    private static OffsetDateTime banco(Instant valor) { return valor.atOffset(ZoneOffset.UTC); }
    private static Instant instante(ResultSet rs, String coluna) throws SQLException {
        OffsetDateTime valor = rs.getObject(coluna, OffsetDateTime.class);
        return valor == null ? null : valor.toInstant();
    }
    private static ResponseStatusException erro(HttpStatus status, String msg) { return new ResponseStatusException(status, msg); }
}
