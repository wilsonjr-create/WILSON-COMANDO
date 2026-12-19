package br.com.wilsoncomando.pedagogico;

import br.com.wilsoncomando.pedagogico.PedagogicoDtos.*;
import br.com.wilsoncomando.auditoria.AuditoriaContexto;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.server.ResponseStatusException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
@Validated
@Transactional(readOnly = true)
public class PedagogicoService {
    private static final LocalDate PRIMEIRA_DATA = LocalDate.of(1900, 1, 1);
    private static final LocalDate ULTIMA_DATA = LocalDate.of(2199, 12, 31);
    private static final String TABELA = "wc.atividades_pedagogicas";
    private static final String COLUNAS = """
        SELECT id, titulo, categoria, data_inicio, data_fim, responsavel, turma, local,
            descricao, situacao, versao, criado_em, atualizado_em, encerrado_em
        FROM wc.atividades_pedagogicas
        """;
    private final JdbcTemplate jdbc;

    public PedagogicoService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public AtividadeResponse atividade(UUID id) {
        return jdbc.query(COLUNAS + " WHERE id = ?", PedagogicoService::mapear, id)
            .stream().findFirst().orElseThrow(() -> erro(HttpStatus.NOT_FOUND, "Atividade não encontrada."));
    }

    public AtividadePagina listar(int ano, Integer mes, Situacao situacao, int pagina, int tamanho) {
        Periodo periodo = periodo(ano, mes);
        if (pagina < 0 || tamanho < 1 || tamanho > 100) {
            throw erro(HttpStatus.BAD_REQUEST, "Informe uma página válida e tamanho entre 1 e 100.");
        }
        // Inclusive date ranges: activities spanning months/years appear in all intersecting periods.
        String filtro = " WHERE data_inicio <= ? AND data_fim >= ?";
        List<Object> args = new ArrayList<>(List.of(periodo.fim(), periodo.inicio()));
        if (situacao != null) {
            filtro += " AND situacao = ?";
            args.add(situacao.name());
        }
        Long quantidade = jdbc.queryForObject("SELECT count(*) FROM " + TABELA + filtro,
            Long.class, args.toArray());
        long total = quantidade == null ? 0 : quantidade;
        args.add(tamanho);
        args.add((long) pagina * tamanho);
        List<AtividadeResponse> itens = jdbc.query(COLUNAS + filtro +
            " ORDER BY data_inicio, data_fim, id LIMIT ? OFFSET ?", PedagogicoService::mapear, args.toArray());
        return new AtividadePagina(itens, pagina, tamanho, total, (total + tamanho - 1) / tamanho);
    }

    public ResumoAnual resumo(int ano) {
        Periodo p = periodo(ano, null);
        return jdbc.queryForObject("""
            SELECT count(*) AS total,
                count(*) FILTER (WHERE situacao = 'PLANEJADA') AS planejadas,
                count(*) FILTER (WHERE situacao = 'CONCLUIDA') AS concluidas,
                count(*) FILTER (WHERE situacao = 'CANCELADA') AS canceladas
            FROM wc.atividades_pedagogicas
            WHERE data_inicio <= ? AND data_fim >= ?
            """, (rs, row) -> new ResumoAnual(ano, rs.getLong("total"), rs.getLong("planejadas"),
                rs.getLong("concluidas"), rs.getLong("canceladas")), p.fim(), p.inicio());
    }

    @Transactional
    public AtividadeResponse criar(@NotNull @Valid AtividadeRequest request, String autor) {
        AuditoriaContexto.definir(jdbc, autor);
        if (request.versao() != null) {
            throw erro(HttpStatus.BAD_REQUEST, "Não informe a versão ao cadastrar uma atividade.");
        }
        validar(request);
        UUID id = UUID.randomUUID();
        jdbc.update("""
            INSERT INTO wc.atividades_pedagogicas
                (id, titulo, categoria, data_inicio, data_fim, responsavel, turma, local, descricao,
                criado_por, atualizado_por)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, id, request.titulo().strip(), request.categoria().name(), request.dataInicio(),
            request.dataFim(), normalizar(request.responsavel()), normalizar(request.turma()),
            normalizar(request.local()), normalizar(request.descricao()), autor, autor);
        return atividade(id);
    }

    @Transactional
    public AtividadeResponse atualizar(UUID id, @NotNull @Valid AtividadeRequest request, String autor) {
        AuditoriaContexto.definir(jdbc, autor);
        validar(request);
        AtividadeResponse atual = atividade(id);
        verificarVersao(atual, request.versao());
        verificarPlanejada(atual);
        verificarAlteracao(jdbc.update("""
            UPDATE wc.atividades_pedagogicas SET titulo = ?, categoria = ?, data_inicio = ?, data_fim = ?,
                responsavel = ?, turma = ?, local = ?, descricao = ?, atualizado_por = ?,
                atualizado_em = CURRENT_TIMESTAMP, versao = versao + 1
            WHERE id = ? AND versao = ? AND situacao = 'PLANEJADA'
            """, request.titulo().strip(), request.categoria().name(), request.dataInicio(),
            request.dataFim(), normalizar(request.responsavel()), normalizar(request.turma()),
            normalizar(request.local()), normalizar(request.descricao()), autor, id, request.versao()));
        return atividade(id);
    }

    @Transactional
    public AtividadeResponse concluir(UUID id, @NotNull @Valid EncerrarRequest request, String autor) {
        AuditoriaContexto.definir(jdbc, autor);
        return encerrar(id, request, autor, Situacao.CONCLUIDA);
    }

    @Transactional
    public AtividadeResponse cancelar(UUID id, @NotNull @Valid EncerrarRequest request, String autor) {
        AuditoriaContexto.definir(jdbc, autor);
        return encerrar(id, request, autor, Situacao.CANCELADA);
    }

    private AtividadeResponse encerrar(UUID id, EncerrarRequest request, String autor, Situacao destino) {
        AtividadeResponse atual = atividade(id);
        verificarVersao(atual, request.versao());
        // Same state and current version: no duplicate write or audit change.
        if (atual.situacao() == destino) return atual;
        verificarPlanejada(atual);
        verificarAlteracao(jdbc.update("""
            UPDATE wc.atividades_pedagogicas SET situacao = ?, encerrado_em = CURRENT_TIMESTAMP,
                encerrado_por = ?, atualizado_em = CURRENT_TIMESTAMP, atualizado_por = ?, versao = versao + 1
            WHERE id = ? AND versao = ? AND situacao = 'PLANEJADA'
            """, destino.name(), autor, autor, id, request.versao()));
        return atividade(id);
    }

    private static void validar(AtividadeRequest request) {
        LocalDate inicio = request.dataInicio(), fim = request.dataFim();
        if (inicio == null || fim == null || inicio.isBefore(PRIMEIRA_DATA) ||
                fim.isAfter(ULTIMA_DATA) || fim.isBefore(inicio) ||
                ChronoUnit.DAYS.between(inicio, fim) > 365) {
            throw erro(HttpStatus.BAD_REQUEST, "Informe um período válido de até 366 dias, entre 1900 e 2199.");
        }
        if (request.titulo() == null || request.titulo().isBlank()) {
            throw erro(HttpStatus.BAD_REQUEST, "Informe o título da atividade.");
        }
        // PostgreSQL text does not support NUL. Validate rather than returning a database error.
        for (String texto : new String[]{request.titulo(), request.responsavel(), request.turma(),
                request.local(), request.descricao()}) {
            if (texto != null && texto.indexOf(0) >= 0) {
                throw erro(HttpStatus.BAD_REQUEST, "Remova caracteres inválidos dos campos de texto.");
            }
        }
    }

    private static Periodo periodo(int ano, Integer mes) {
        if (ano < 1900 || ano > 2199 || (mes != null && (mes < 1 || mes > 12))) {
            throw erro(HttpStatus.BAD_REQUEST, "Informe um ano entre 1900 e 2199 e um mês de 1 a 12.");
        }
        if (mes == null) return new Periodo(LocalDate.of(ano, 1, 1), LocalDate.of(ano, 12, 31));
        YearMonth periodo = YearMonth.of(ano, mes);
        return new Periodo(periodo.atDay(1), periodo.atEndOfMonth());
    }

    private static void verificarVersao(AtividadeResponse atual, Long enviada) {
        if (enviada == null || enviada < 0) {
            throw erro(HttpStatus.BAD_REQUEST, "Informe a versão atual da atividade.");
        }
        if (atual.versao() != enviada) {
            throw erro(HttpStatus.CONFLICT, "A atividade foi alterada. Atualize antes de continuar.");
        }
    }

    private static void verificarPlanejada(AtividadeResponse atual) {
        if (atual.situacao() != Situacao.PLANEJADA) {
            throw erro(HttpStatus.CONFLICT, "Uma atividade concluída ou cancelada não pode ser alterada.");
        }
    }

    private static void verificarAlteracao(int quantidade) {
        if (quantidade != 1) {
            throw erro(HttpStatus.CONFLICT, "A atividade foi alterada. Atualize antes de continuar.");
        }
    }

    private static AtividadeResponse mapear(ResultSet rs, int row) throws SQLException {
        return new AtividadeResponse(rs.getObject("id", UUID.class), rs.getString("titulo"),
            Categoria.valueOf(rs.getString("categoria")), rs.getObject("data_inicio", LocalDate.class),
            rs.getObject("data_fim", LocalDate.class), rs.getString("responsavel"),
            rs.getString("turma"), rs.getString("local"), rs.getString("descricao"),
            Situacao.valueOf(rs.getString("situacao")), rs.getLong("versao"),
            instante(rs, "criado_em"), instante(rs, "atualizado_em"), instante(rs, "encerrado_em"));
    }

    private static Instant instante(ResultSet rs, String coluna) throws SQLException {
        OffsetDateTime valor = rs.getObject(coluna, OffsetDateTime.class);
        return valor == null ? null : valor.toInstant();
    }

    private static String normalizar(String valor) {
        return valor == null || valor.isBlank() ? null : valor.strip();
    }

    private static ResponseStatusException erro(HttpStatus status, String mensagem) {
        return new ResponseStatusException(status, mensagem);
    }

    private record Periodo(LocalDate inicio, LocalDate fim) {}
}
