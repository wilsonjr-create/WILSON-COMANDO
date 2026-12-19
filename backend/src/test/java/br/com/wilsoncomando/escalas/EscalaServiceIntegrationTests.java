package br.com.wilsoncomando.escalas;

import br.com.wilsoncomando.escalas.EscalaDtos.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@Transactional
class EscalaServiceIntegrationTests {
    @Autowired EscalaService service;
    @Autowired JdbcTemplate jdbc;
    private static final String AUTOR = "comandante-teste";
    private static final Instant INICIO = Instant.parse("2099-01-10T11:00:00Z");

    private MilitarResponse militar() {
        return service.criarMilitar(new MilitarRequest("Teste " + UUID.randomUUID(), "Sargento", true, null), AUTOR);
    }
    private EscalaRequest turno(UUID militar, Instant inicio, Instant fim, Long versao) {
        return new EscalaRequest(militar, "Apoio escolar", inicio, fim, null, versao);
    }
    private EscalaResponse turnoPadrao(MilitarResponse m) {
        return service.criarEscala(turno(m.id(), INICIO, INICIO.plusSeconds(3600), null), AUTOR);
    }

    @Test
    void cadastraConsultaEEditaMilitar() {
        MilitarResponse m = militar();
        assertTrue(m.ativo());
        assertEquals(0L, m.versao());
        MilitarResponse atualizado = service.atualizarMilitar(m.id(),
            new MilitarRequest("Nome revisado", "Subtenente", true, m.versao()), AUTOR);
        assertEquals(1L, atualizado.versao());
        assertEquals("Nome revisado", service.militar(m.id()).nome());
        assertEquals("Subtenente", atualizado.postoGraduacao());
    }

    @Test
    void listaAtivosEInativos() {
        MilitarResponse m = militar();
        long antes = service.militares(0, 100, true).total();
        service.atualizarMilitar(m.id(), new MilitarRequest(m.nome(), m.postoGraduacao(), false, m.versao()), AUTOR);
        assertFalse(service.militar(m.id()).ativo());
        assertEquals(antes - 1, service.militares(0, 100, true).total());
        assertTrue(service.militares(0, 100, false).total() >= antes);
    }

    @Test
    void criaEscalaEConsultaPorIntersecao() {
        MilitarResponse m = militar();
        EscalaResponse e = turnoPadrao(m);
        assertEquals("AGENDADA", e.situacao());
        assertEquals(m.id(), e.militarId());
        assertEquals(e.id(), service.escala(e.id()).id());
        assertTrue(service.escalas(INICIO.plusSeconds(1800), INICIO.plusSeconds(7200), 0, 100)
            .escalas().stream().anyMatch(s -> s.id().equals(e.id())));
        assertFalse(service.escalas(INICIO.plusSeconds(3600), INICIO.plusSeconds(7200), 0, 100)
            .escalas().stream().anyMatch(s -> s.id().equals(e.id())));
    }

    @Test
    void rejeitaSobreposicaoParaMesmoMilitar() {
        MilitarResponse m = militar();
        turnoPadrao(m);
        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () -> service.criarEscala(
            turno(m.id(), INICIO.plusSeconds(1800), INICIO.plusSeconds(7200), null), AUTOR));
        assertEquals(HttpStatus.CONFLICT, ex.getStatusCode());
    }

    @Test
    void permiteTurnosAdjacentesEParaMilitaresDiferentes() {
        MilitarResponse m = militar();
        turnoPadrao(m);
        EscalaResponse seguinte = service.criarEscala(turno(m.id(), INICIO.plusSeconds(3600),
            INICIO.plusSeconds(7200), null), AUTOR);
        EscalaResponse outro = turnoPadrao(militar());
        assertNotNull(seguinte.id());
        assertNotEquals(m.id(), outro.militarId());
    }

    @Test
    void permiteTurnoQueAtravessaMeiaNoite() {
        MilitarResponse m = militar();
        Instant noite = Instant.parse("2099-01-11T01:00:00Z");
        EscalaResponse e = service.criarEscala(turno(m.id(), noite, noite.plusSeconds(28800), null), AUTOR);
        assertTrue(service.escalas(Instant.parse("2099-01-11T03:00:00Z"),
            Instant.parse("2099-01-12T03:00:00Z"), 0, 100).escalas().stream().anyMatch(s -> s.id().equals(e.id())));
    }

    @Test
    void rejeitaIntervaloInvertido() {
        MilitarResponse m = militar();
        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () -> service.criarEscala(
            turno(m.id(), INICIO, INICIO.minusSeconds(1), null), AUTOR));
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatusCode());
    }

    @Test
    void rejeitaTurnoSuperiorA48Horas() {
        MilitarResponse m = militar();
        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () -> service.criarEscala(
            turno(m.id(), INICIO, INICIO.plusSeconds(48 * 3600L + 1), null), AUTOR));
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatusCode());
    }

    @Test
    void rejeitaMilitarInativo() {
        MilitarResponse m = service.criarMilitar(new MilitarRequest("Inativo " + UUID.randomUUID(),
            "Sargento", false, null), AUTOR);
        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () -> turnoPadrao(m));
        assertEquals(HttpStatus.CONFLICT, ex.getStatusCode());
    }

    @Test
    void rejeitaInativacaoComEscalaFutura() {
        MilitarResponse m = militar();
        turnoPadrao(m);
        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () -> service.atualizarMilitar(
            m.id(), new MilitarRequest(m.nome(), m.postoGraduacao(), false, m.versao()), AUTOR));
        assertEquals(HttpStatus.CONFLICT, ex.getStatusCode());
    }

    @Test
    void editaEscalaERejeitaVersaoAntiga() {
        MilitarResponse m = militar();
        EscalaResponse e = turnoPadrao(m);
        EscalaResponse atual = service.atualizarEscala(e.id(), turno(m.id(), INICIO.plusSeconds(1800),
            INICIO.plusSeconds(5400), e.versao()), AUTOR);
        assertEquals(e.versao() + 1, atual.versao());
        assertEquals(INICIO.plusSeconds(1800), atual.inicio());
        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () -> service.atualizarEscala(
            e.id(), turno(m.id(), INICIO, INICIO.plusSeconds(3600), e.versao()), AUTOR));
        assertEquals(HttpStatus.CONFLICT, ex.getStatusCode());
    }

    @Test
    void rejeitaTrocaDiretaDeMilitar() {
        MilitarResponse m = militar();
        EscalaResponse e = turnoPadrao(m);
        MilitarResponse outro = militar();
        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () -> service.atualizarEscala(
            e.id(), turno(outro.id(), INICIO, INICIO.plusSeconds(3600), e.versao()), AUTOR));
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatusCode());
    }

    @Test
    void cancelaPreservaHistoricoELiberaHorario() {
        MilitarResponse m = militar();
        EscalaResponse e = turnoPadrao(m);
        EscalaResponse cancelada = service.cancelarEscala(e.id(), new CancelarRequest(e.versao()), AUTOR);
        assertEquals("CANCELADA", cancelada.situacao());
        assertNotNull(cancelada.canceladoEm());
        assertEquals("CANCELADA", service.escala(e.id()).situacao());
        assertNotNull(turnoPadrao(m).id());
    }

    @Test
    void resumoContaSomenteTurnoVigente() {
        ResumoHoje antes = service.hoje();
        MilitarResponse m = militar();
        Instant agora = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        EscalaResponse e = service.criarEscala(turno(m.id(), agora.minusSeconds(1800), agora.plusSeconds(1800), null), AUTOR);
        ResumoHoje durante = service.hoje();
        assertEquals(antes.militaresEmServico() + 1, durante.militaresEmServico());
        service.cancelarEscala(e.id(), new CancelarRequest(e.versao()), AUTOR);
        assertEquals(antes.militaresEmServico(), service.hoje().militaresEmServico());
    }

    @Test
    void bancoImpedeSobreposicaoDireta() {
        MilitarResponse m = militar();
        turnoPadrao(m);
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update("""
            INSERT INTO wc.escalas (id, militar_id, funcao, inicio, fim, criado_por, atualizado_por)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """, UUID.randomUUID(), m.id(), "Teste de restrição", INICIO.atOffset(ZoneOffset.UTC),
            INICIO.plusSeconds(1800).atOffset(ZoneOffset.UTC), AUTOR, AUTOR));
    }

    @Test
    void bancoImpedeAlteracaoDeEscalaCancelada() {
        EscalaResponse e = turnoPadrao(militar());
        service.cancelarEscala(e.id(), new CancelarRequest(e.versao()), AUTOR);
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
            "UPDATE wc.escalas SET funcao = ? WHERE id = ?", "Alteração indevida", e.id()));
    }
}
