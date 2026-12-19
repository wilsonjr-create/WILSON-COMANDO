package br.com.wilsoncomando.agenda;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@Transactional
class EventoServiceIntegrationTests {
    @Autowired EventoService service;
    @Autowired EventoRepository repository;

    private static EventoRequest requisicao(String titulo, Instant inicio, Long versao) {
        return new EventoRequest(titulo, "Registro de teste", Evento.Categoria.PEDAGOGICA,
            inicio, inicio.plus(Duration.ofHours(1)), "Sala de reuniões", versao);
    }

    @Test
    void criaEditaCancelaSemExcluir() {
        Instant inicio = Instant.now().plus(Duration.ofDays(2)).truncatedTo(ChronoUnit.SECONDS);
        EventoResponse criado = service.criar(requisicao("Teste " + UUID.randomUUID(), inicio, null));
        assertNotNull(criado.id());
        assertEquals(Evento.Situacao.AGENDADO, criado.situacao());

        EventoResponse editado = service.atualizar(criado.id(),
            requisicao("Reunião atualizada", inicio.plusSeconds(3600), criado.versao()));
        assertEquals("Reunião atualizada", editado.titulo());
        assertTrue(editado.versao() > criado.versao());

        EventoResponse cancelado = service.cancelar(editado.id(), editado.versao());
        assertEquals(Evento.Situacao.CANCELADO, cancelado.situacao());
        assertTrue(repository.existsById(cancelado.id()));
        assertEquals(Evento.Situacao.CANCELADO, service.buscar(cancelado.id()).situacao());
    }

    @Test
    void rejeitaPeriodoInvalido() {
        Instant inicio = Instant.now();
        EventoRequest request = new EventoRequest("Teste", null, Evento.Categoria.EVENTO,
            inicio, inicio.minusSeconds(1), null, null);
        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () -> service.criar(request));
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatusCode());
    }

    @Test
    void rejeitaVersaoDesatualizada() {
        Instant inicio = Instant.now().plus(Duration.ofDays(3));
        EventoResponse criado = service.criar(requisicao("Original", inicio, null));
        service.atualizar(criado.id(), requisicao("Alterado", inicio, criado.versao()));

        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
            () -> service.atualizar(criado.id(), requisicao("Versão antiga", inicio, criado.versao())));
        assertEquals(HttpStatus.CONFLICT, ex.getStatusCode());
    }

    @Test
    void consultaAlertasProximas48HorasSemCancelados() {
        Instant agora = Instant.now();
        EventoResponse proximo = service.criar(requisicao("Próximo", agora.plus(Duration.ofHours(12)), null));
        EventoResponse distante = service.criar(requisicao("Distante", agora.plus(Duration.ofHours(49)), null));
        EventoResponse cancelado = service.criar(requisicao("Cancelado", agora.plus(Duration.ofHours(24)), null));
        service.cancelar(cancelado.id(), cancelado.versao());

        EventoPagina alertas = service.alertas(0, 100);
        assertTrue(alertas.eventos().stream().anyMatch(e -> e.id().equals(proximo.id())));
        assertFalse(alertas.eventos().stream().anyMatch(e -> e.id().equals(distante.id())));
        assertFalse(alertas.eventos().stream().anyMatch(e -> e.id().equals(cancelado.id())));
    }

    @Test
    void listaDentroDoPeriodo() {
        Instant inicio = Instant.parse("2099-04-10T12:00:00Z");
        EventoResponse dentro = service.criar(requisicao("Dentro", inicio, null));
        EventoResponse fora = service.criar(requisicao("Fora", inicio.plus(Duration.ofDays(2)), null));

        EventoPagina pagina = service.listar(inicio.minusSeconds(1), inicio.plus(Duration.ofDays(1)), 0, 100);
        assertTrue(pagina.eventos().stream().anyMatch(e -> e.id().equals(dentro.id())));
        assertFalse(pagina.eventos().stream().anyMatch(e -> e.id().equals(fora.id())));
    }

    @Test
    void rejeitaIntervaloExcessivo() {
        Instant inicio = Instant.now();
        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
            () -> service.listar(inicio, inicio.plus(Duration.ofDays(368)), 0, 50));
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatusCode());
    }
}
