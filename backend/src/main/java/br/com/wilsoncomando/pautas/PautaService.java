package br.com.wilsoncomando.pautas;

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
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Service
@Validated
@Transactional(readOnly = true)
public class PautaService {
    private static final Set<String> CATEGORIAS_REUNIAO =
        Set.of("PEDAGOGICA", "DISCIPLINAR", "PROFESSORES");
    private static final String CABECALHO = """
        SELECT p.evento_id,
            CASE WHEN p.situacao = 'FINALIZADA' THEN p.titulo_snapshot ELSE e.titulo END AS titulo,
            CASE WHEN p.situacao = 'FINALIZADA' THEN p.categoria_snapshot ELSE e.categoria END AS categoria,
            CASE WHEN p.situacao = 'FINALIZADA' THEN p.inicio_snapshot ELSE e.inicio END AS inicio,
            CASE WHEN p.situacao = 'FINALIZADA' THEN p.fim_snapshot ELSE e.fim END AS fim,
            CASE WHEN p.situacao = 'FINALIZADA' THEN p.local_snapshot ELSE e.local END AS local,
            e.situacao AS evento_situacao,
            p.situacao, p.versao, p.atualizado_em
        """;
    private static final String ORIGEM = """
        FROM wc.pautas p JOIN wc.eventos e ON e.id = p.evento_id
        """;

    private final JdbcTemplate jdbc;

    public PautaService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public PautaResponse buscar(UUID eventoId) {
        return encontrar(eventoId);
    }

    public PautaPagina listar(int pagina, int tamanho) {
        if (pagina < 0 || tamanho < 1 || tamanho > 100) {
            throw erro(HttpStatus.BAD_REQUEST, "Informe uma página válida e tamanho entre 1 e 100.");
        }
        long offset = (long) pagina * tamanho;
        Long quantidade = jdbc.queryForObject("SELECT count(*) FROM wc.pautas", Long.class);
        long total = quantidade == null ? 0 : quantidade;
        List<PautaPagina.Resumo> pautas = jdbc.query(
            CABECALHO + ORIGEM + " ORDER BY p.atualizado_em DESC, p.evento_id LIMIT ? OFFSET ?",
            (rs, row) -> new PautaPagina.Resumo(
                rs.getObject("evento_id", UUID.class), rs.getString("titulo"),
                rs.getString("categoria"), instante(rs, "inicio"),
                rs.getString("evento_situacao"), rs.getString("situacao"),
                rs.getLong("versao"), instante(rs, "atualizado_em")),
            tamanho, offset);
        return new PautaPagina(pautas, pagina, tamanho, total, (total + tamanho - 1) / tamanho);
    }

    @Transactional
    public PautaResponse criar(UUID eventoId, @NotNull @Valid PautaRequest request, String autor) {
        AuditoriaContexto.definir(jdbc, autor);
        if (request.versao() != null) {
            throw erro(HttpStatus.BAD_REQUEST, "Não informe a versão ao criar uma pauta.");
        }
        EventoReuniao evento = bloquearEvento(eventoId);
        validarEvento(evento);
        if (Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM wc.pautas WHERE evento_id = ?)", Boolean.class, eventoId))) {
            throw erro(HttpStatus.CONFLICT, "Esta reunião já possui uma pauta. Abra o registro existente.");
        }
        jdbc.update("""
            INSERT INTO wc.pautas
                (evento_id, pauta, participantes, ata, decisoes, encaminhamentos, criado_por, atualizado_por)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, eventoId, request.pauta().strip(), normalizar(request.participantes()),
            normalizar(request.ata()), normalizar(request.decisoes()),
            normalizar(request.encaminhamentos()), autor, autor);
        return encontrar(eventoId);
    }

    @Transactional
    public PautaResponse atualizar(UUID eventoId, @NotNull @Valid PautaRequest request, String autor) {
        AuditoriaContexto.definir(jdbc, autor);
        EventoReuniao evento = bloquearEvento(eventoId);
        PautaResponse atual = encontrar(eventoId);
        validarEdicao(atual, request.versao());
        validarEvento(evento);
        int alterados = jdbc.update("""
            UPDATE wc.pautas SET pauta = ?, participantes = ?, ata = ?, decisoes = ?,
                encaminhamentos = ?, atualizado_por = ?, atualizado_em = CURRENT_TIMESTAMP,
                versao = versao + 1
            WHERE evento_id = ? AND versao = ? AND situacao = 'RASCUNHO'
            """, request.pauta().strip(), normalizar(request.participantes()),
            normalizar(request.ata()), normalizar(request.decisoes()),
            normalizar(request.encaminhamentos()), autor, eventoId, request.versao());
        verificarAlteracao(alterados);
        return encontrar(eventoId);
    }

    @Transactional
    public PautaResponse finalizar(UUID eventoId, @NotNull @Valid FinalizarPautaRequest request, String autor) {
        AuditoriaContexto.definir(jdbc, autor);
        EventoReuniao evento = bloquearEvento(eventoId);
        PautaResponse atual = encontrar(eventoId);
        validarEdicao(atual, request.versao());
        validarEvento(evento);
        if (evento.inicio().isAfter(Instant.now())) {
            throw erro(HttpStatus.CONFLICT, "A ata só pode ser finalizada após o início da reunião.");
        }
        if (atual.participantes() == null || atual.participantes().isBlank()
                || atual.ata() == null || atual.ata().isBlank()) {
            throw erro(HttpStatus.BAD_REQUEST, "Preencha os participantes e o texto da ata antes de finalizar.");
        }
        int alterados = jdbc.update("""
            UPDATE wc.pautas SET situacao = 'FINALIZADA',
                finalizada_em = CURRENT_TIMESTAMP, finalizada_por = ?,
                atualizado_em = CURRENT_TIMESTAMP, atualizado_por = ?, versao = versao + 1,
                titulo_snapshot = ?, categoria_snapshot = ?, inicio_snapshot = ?, fim_snapshot = ?, local_snapshot = ?
            WHERE evento_id = ? AND versao = ? AND situacao = 'RASCUNHO'
            """, autor, autor, evento.titulo(), evento.categoria(),
            banco(evento.inicio()), banco(evento.fim()), evento.local(), eventoId, request.versao());
        verificarAlteracao(alterados);
        return encontrar(eventoId);
    }

    private EventoReuniao bloquearEvento(UUID id) {
        List<EventoReuniao> linhas = jdbc.query("""
            SELECT titulo, categoria, inicio, fim, local, situacao
            FROM wc.eventos WHERE id = ? FOR UPDATE
            """, (rs, row) -> new EventoReuniao(
                rs.getString("titulo"), rs.getString("categoria"), instante(rs, "inicio"),
                instante(rs, "fim"), rs.getString("local"), rs.getString("situacao")), id);
        return linhas.stream().findFirst().orElseThrow(
            () -> erro(HttpStatus.NOT_FOUND, "Compromisso não encontrado."));
    }

    private PautaResponse encontrar(UUID eventoId) {
        List<PautaResponse> registros = jdbc.query(CABECALHO + """
            , p.pauta, p.participantes, p.ata, p.decisoes, p.encaminhamentos,
            p.criado_em, p.criado_por, p.atualizado_por, p.finalizada_em, p.finalizada_por
            """ + ORIGEM + " WHERE p.evento_id = ?",
            (rs, row) -> new PautaResponse(
                rs.getObject("evento_id", UUID.class), rs.getString("titulo"),
                rs.getString("categoria"), instante(rs, "inicio"), instante(rs, "fim"),
                rs.getString("local"), rs.getString("evento_situacao"),
                rs.getString("pauta"), rs.getString("participantes"), rs.getString("ata"),
                rs.getString("decisoes"), rs.getString("encaminhamentos"),
                rs.getString("situacao"), rs.getLong("versao"),
                instante(rs, "criado_em"), instante(rs, "atualizado_em"),
                rs.getString("criado_por"), rs.getString("atualizado_por"),
                instante(rs, "finalizada_em"), rs.getString("finalizada_por")), eventoId);
        return registros.stream().findFirst().orElseThrow(
            () -> erro(HttpStatus.NOT_FOUND, "Esta reunião ainda não possui uma pauta."));
    }

    private static void validarEvento(EventoReuniao evento) {
        if (!CATEGORIAS_REUNIAO.contains(evento.categoria())) {
            throw erro(HttpStatus.BAD_REQUEST, "Escolha uma reunião pedagógica, disciplinar ou dos professores.");
        }
        if ("CANCELADO".equals(evento.situacao())) {
            throw erro(HttpStatus.CONFLICT, "Reuniões canceladas não podem receber alterações de pauta ou ata.");
        }
    }

    private static void validarEdicao(PautaResponse atual, Long versao) {
        if (versao == null || versao < 0) {
            throw erro(HttpStatus.BAD_REQUEST, "Informe a versão atual do registro.");
        }
        if (atual.versao() != versao) {
            throw erro(HttpStatus.CONFLICT, "O registro foi alterado. Atualize a página antes de continuar.");
        }
        if (!"RASCUNHO".equals(atual.situacao())) {
            throw erro(HttpStatus.CONFLICT, "A ata já foi finalizada e seu histórico deve ser preservado.");
        }
    }

    private static void verificarAlteracao(int quantidade) {
        if (quantidade != 1) throw erro(HttpStatus.CONFLICT, "O registro mudou. Atualize antes de tentar novamente.");
    }

    private static String normalizar(String texto) {
        return texto == null || texto.isBlank() ? null : texto.strip();
    }

    private static Instant instante(ResultSet rs, String coluna) throws SQLException {
        OffsetDateTime valor = rs.getObject(coluna, OffsetDateTime.class);
        return valor == null ? null : valor.toInstant();
    }

    private static OffsetDateTime banco(Instant instante) {
        return instante == null ? null : instante.atOffset(ZoneOffset.UTC);
    }

    private static ResponseStatusException erro(HttpStatus status, String mensagem) {
        return new ResponseStatusException(status, mensagem);
    }

    private record EventoReuniao(
        String titulo, String categoria, Instant inicio, Instant fim, String local, String situacao
    ) {}
}
