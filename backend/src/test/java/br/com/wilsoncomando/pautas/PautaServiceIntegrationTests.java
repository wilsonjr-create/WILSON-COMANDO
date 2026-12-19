package br.com.wilsoncomando.pautas;

import br.com.wilsoncomando.agenda.Evento;
import br.com.wilsoncomando.agenda.EventoRequest;
import br.com.wilsoncomando.agenda.EventoResponse;
import br.com.wilsoncomando.agenda.EventoService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@Transactional
class PautaServiceIntegrationTests {
    @Autowired PautaService pautas;
    @Autowired EventoService eventos;
    @Autowired JdbcTemplate jdbc;

    private static final String AUTOR = "comandante-teste";

    private EventoResponse reuniao(Evento.Categoria categoria, Instant inicio) {
        return eventos.criar(new EventoRequest("Reunião " + UUID.randomUUID(), null, categoria,
            inicio, inicio.plusSeconds(3600), "Comando", null));
    }

    private EventoResponse anterior() {
        return reuniao(Evento.Categoria.PEDAGOGICA, Instant.now().minusSeconds(7200).truncatedTo(ChronoUnit.SECONDS));
    }

    private static PautaRequest documento(Long versao) {
        return new PautaRequest("1. Rotina escolar\n2. Planejamento", "Participante de teste",
            "Ata de teste", "Decisão de teste", "Encaminhamento de teste", versao);
    }

    @Test
    void criaConsultaAtualizaELista() {
        EventoResponse evento = anterior();
        PautaResponse criada = pautas.criar(evento.id(), documento(null), AUTOR);
        assertEquals(evento.id(), criada.eventoId());
        assertEquals("RASCUNHO", criada.situacao());
        assertEquals(0L, criada.versao());
        assertEquals(AUTOR, criada.criadoPor());

        PautaResponse editada = pautas.atualizar(evento.id(),
            new PautaRequest("Pauta revisada", "Participante", "Ata revisada", null, null, criada.versao()), AUTOR);
        assertEquals("Pauta revisada", pautas.buscar(evento.id()).pauta());
        assertEquals(1L, editada.versao());
        assertTrue(pautas.listar(0, 100).total() >= 1);
        assertTrue(pautas.listar(0, 100).pautas().stream().anyMatch(p -> p.eventoId().equals(evento.id())));
    }

    @Test
    void rejeitaPautaDuplicada() {
        EventoResponse evento = anterior();
        pautas.criar(evento.id(), documento(null), AUTOR);
        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
            () -> pautas.criar(evento.id(), documento(null), AUTOR));
        assertEquals(HttpStatus.CONFLICT, ex.getStatusCode());
    }

    @Test
    void rejeitaEventoComum() {
        EventoResponse evento = reuniao(Evento.Categoria.EVENTO, Instant.now());
        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
            () -> pautas.criar(evento.id(), documento(null), AUTOR));
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatusCode());
    }

    @Test
    void rejeitaEventoInexistente() {
        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
            () -> pautas.criar(UUID.randomUUID(), documento(null), AUTOR));
        assertEquals(HttpStatus.NOT_FOUND, ex.getStatusCode());
    }

    @Test
    void rejeitaEdicaoComVersaoAntiga() {
        EventoResponse evento = anterior();
        PautaResponse criada = pautas.criar(evento.id(), documento(null), AUTOR);
        pautas.atualizar(evento.id(), documento(criada.versao()), AUTOR);
        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
            () -> pautas.atualizar(evento.id(), documento(criada.versao()), AUTOR));
        assertEquals(HttpStatus.CONFLICT, ex.getStatusCode());
    }

    @Test
    void preservaRegistroDeReuniaoCancelada() {
        EventoResponse evento = anterior();
        PautaResponse pauta = pautas.criar(evento.id(), documento(null), AUTOR);
        eventos.cancelar(evento.id(), evento.versao());
        assertEquals("CANCELADO", pautas.buscar(evento.id()).eventoSituacao());
        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
            () -> pautas.atualizar(evento.id(), documento(pauta.versao()), AUTOR));
        assertEquals(HttpStatus.CONFLICT, ex.getStatusCode());
    }

    @Test
    void rejeitaFinalizacaoSemAtaOuParticipantes() {
        EventoResponse evento = anterior();
        PautaResponse pauta = pautas.criar(evento.id(),
            new PautaRequest("Pauta inicial", null, null, null, null, null), AUTOR);
        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
            () -> pautas.finalizar(evento.id(), new FinalizarPautaRequest(pauta.versao()), AUTOR));
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatusCode());
    }

    @Test
    void rejeitaFinalizacaoAntesDaReuniao() {
        EventoResponse evento = reuniao(Evento.Categoria.PROFESSORES, Instant.now().plusSeconds(86400));
        PautaResponse pauta = pautas.criar(evento.id(), documento(null), AUTOR);
        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
            () -> pautas.finalizar(evento.id(), new FinalizarPautaRequest(pauta.versao()), AUTOR));
        assertEquals(HttpStatus.CONFLICT, ex.getStatusCode());
    }

    @Test
    void finalizaEImpedeEdicaoPosterior() {
        EventoResponse evento = anterior();
        PautaResponse pauta = pautas.criar(evento.id(), documento(null), AUTOR);
        PautaResponse finalizada = pautas.finalizar(evento.id(), new FinalizarPautaRequest(pauta.versao()), AUTOR);
        assertEquals("FINALIZADA", finalizada.situacao());
        assertEquals(AUTOR, finalizada.finalizadaPor());
        assertNotNull(finalizada.finalizadaEm());
        assertEquals(1L, finalizada.versao());

        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
            () -> pautas.atualizar(evento.id(), documento(finalizada.versao()), AUTOR));
        assertEquals(HttpStatus.CONFLICT, ex.getStatusCode());
    }

    @Test
    void bancoBloqueiaAlteracaoDiretaDeAtaFinalizada() {
        EventoResponse evento = anterior();
        PautaResponse pauta = pautas.criar(evento.id(), documento(null), AUTOR);
        pautas.finalizar(evento.id(), new FinalizarPautaRequest(pauta.versao()), AUTOR);

        assertThrows(DataIntegrityViolationException.class,
            () -> jdbc.update("UPDATE wc.pautas SET ata = ? WHERE evento_id = ?",
                "Alteração indevida", evento.id()));
    }

    @Test
    void preservaCabecalhoFinalizadoQuandoAgendaMuda() {
        EventoResponse evento = anterior();
        PautaResponse pauta = pautas.criar(evento.id(), documento(null), AUTOR);
        PautaResponse finalizada = pautas.finalizar(evento.id(), new FinalizarPautaRequest(pauta.versao()), AUTOR);
        eventos.atualizar(evento.id(), new EventoRequest(
            "Título novo no calendário", null, Evento.Categoria.PROFESSORES,
            evento.inicio().plusSeconds(60), evento.fim().plusSeconds(60), "Outro local", evento.versao()));

        PautaResponse historico = pautas.buscar(evento.id());
        assertEquals(finalizada.titulo(), historico.titulo());
        assertEquals(finalizada.categoria(), historico.categoria());
        assertEquals(finalizada.inicio(), historico.inicio());
        assertEquals(finalizada.local(), historico.local());
    }
}
