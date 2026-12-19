package br.com.wilsoncomando.auditoria;

import br.com.wilsoncomando.agenda.*;
import br.com.wilsoncomando.escalas.EscalaService;
import br.com.wilsoncomando.escalas.EscalaDtos.*;
import br.com.wilsoncomando.pautas.*;
import br.com.wilsoncomando.pedagogico.PedagogicoService;
import br.com.wilsoncomando.pedagogico.PedagogicoDtos.*;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@Transactional
class AuditoriaIntegrationTests {
    private static final String AUTOR = "comandante-teste";
    @Autowired EventoService eventos;
    @Autowired PautaService pautas;
    @Autowired EscalaService escalas;
    @Autowired PedagogicoService pedagogico;
    @Autowired AuditoriaService auditoria;
    @Autowired JdbcTemplate jdbc;
    @Autowired PlatformTransactionManager transactionManager;

    @AfterEach void limpar() { SecurityContextHolder.clearContext(); }

    private void autenticar(String login) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
            login, null, AuthorityUtils.createAuthorityList("ROLE_COMANDANTE")));
    }

    private EventoRequest pedido(String titulo, Long versao) {
        Instant inicio = Instant.now().minusSeconds(7200);
        return new EventoRequest(titulo, "Conteúdo privado fictício", Evento.Categoria.PEDAGOGICA,
            inicio, inicio.plusSeconds(3600), null, versao);
    }

    private List<AuditoriaService.Item> registros(String modulo, UUID id) {
        return auditoria.listar(modulo, id, null, 100).registros();
    }

    private void acoes(String modulo, UUID id, String... esperadas) {
        List<AuditoriaService.Item> itens = registros(modulo, id);
        assertEquals(List.of(esperadas), itens.stream().map(AuditoriaService.Item::acao).toList());
        assertTrue(itens.stream().allMatch(i -> AUTOR.equals(i.ator()) && i.ocorridoEm() != null));
    }

    @Test void agendaRegistraCadastroEdicaoCancelamentoSemDuplicar() {
        autenticar(AUTOR);
        var e = eventos.criar(pedido("Reunião de teste", null));
        var editado = eventos.atualizar(e.id(), pedido("Reunião revisada", e.versao()));
        var cancelado = eventos.cancelar(e.id(), editado.versao());
        eventos.cancelar(e.id(), cancelado.versao());
        acoes("AGENDA", e.id(), "CANCELAR", "ATUALIZAR", "CADASTRAR");
        assertEquals(cancelado.versao(), registros("AGENDA", e.id()).getFirst().versao());
    }

    @Test void sessaoDiferenteRegistraAutorReal() {
        autenticar(AUTOR);
        var e = eventos.criar(pedido("Teste", null));
        autenticar("outro-comandante");
        eventos.atualizar(e.id(), pedido("Teste alterado", e.versao()));
        assertEquals(List.of("outro-comandante", AUTOR),
            registros("AGENDA", e.id()).stream().map(AuditoriaService.Item::ator).toList());
    }

    @Test void pautaRegistraCriacaoEdicaoFinalizacao() {
        var e = eventos.criar(pedido("Reunião anterior", null));
        var p = pautas.criar(e.id(), new PautaRequest("Pauta", "Pessoa fictícia", "Ata", null, null, null), AUTOR);
        var editada = pautas.atualizar(e.id(), new PautaRequest("Revisão", "Pessoa fictícia", "Ata", null, null, p.versao()), AUTOR);
        pautas.finalizar(e.id(), new FinalizarPautaRequest(editada.versao()), AUTOR);
        acoes("PAUTAS", e.id(), "FINALIZAR", "ATUALIZAR", "CADASTRAR");
        assertEquals(1, registros("AGENDA", e.id()).size());
    }

    @Test void militaresRegistramMudancaDeSituacao() {
        var m = escalas.criarMilitar(new MilitarRequest("Militar fictício", "Sargento", true, null), AUTOR);
        var inativo = escalas.atualizarMilitar(m.id(), new MilitarRequest(m.nome(), m.postoGraduacao(), false, m.versao()), AUTOR);
        escalas.atualizarMilitar(m.id(), new MilitarRequest(m.nome(), m.postoGraduacao(), true, inativo.versao()), AUTOR);
        acoes("MILITARES", m.id(), "ATIVAR", "INATIVAR", "CADASTRAR");
    }

    @Test void escalaRegistraEdicaoECancelamento() {
        var m = escalas.criarMilitar(new MilitarRequest("Militar fictício", "Sargento", true, null), AUTOR);
        Instant inicio = Instant.parse("2099-09-01T12:00:00Z");
        var e = escalas.criarEscala(new EscalaRequest(m.id(), "Teste", inicio, inicio.plusSeconds(3600), null, null), AUTOR);
        var editada = escalas.atualizarEscala(e.id(), new EscalaRequest(m.id(), "Teste revisado", inicio, inicio.plusSeconds(3600), null, e.versao()), AUTOR);
        escalas.cancelarEscala(e.id(), new CancelarRequest(editada.versao()), AUTOR);
        acoes("ESCALAS", e.id(), "CANCELAR", "ATUALIZAR", "CADASTRAR");
    }

    private AtividadeRequest atividade(String titulo, Long versao) {
        return new AtividadeRequest(titulo, Categoria.PROJETO, LocalDate.of(2099, 3, 10),
            LocalDate.of(2099, 3, 10), null, null, null, null, versao);
    }

    @Test void pedagogicoRegistraConclusaoECancelamento() {
        var a = pedagogico.criar(atividade("Teste", null), AUTOR);
        var editada = pedagogico.atualizar(a.id(), atividade("Teste editado", a.versao()), AUTOR);
        pedagogico.concluir(a.id(), new EncerrarRequest(editada.versao()), AUTOR);
        acoes("PEDAGOGICO", a.id(), "CONCLUIR", "ATUALIZAR", "CADASTRAR");
        var b = pedagogico.criar(atividade("Outro teste", null), AUTOR);
        pedagogico.cancelar(b.id(), new EncerrarRequest(b.versao()), AUTOR);
        acoes("PEDAGOGICO", b.id(), "CANCELAR", "CADASTRAR");
    }

    @Test void paginaSemRepeticaoEFiltros() {
        autenticar(AUTOR);
        var e = eventos.criar(pedido("Teste", null));
        eventos.atualizar(e.id(), pedido("Editado", e.versao()));
        var p1 = auditoria.listar("AGENDA", e.id(), null, 1);
        assertNotNull(p1.proximoAntesDe());
        var p2 = auditoria.listar("AGENDA", e.id(), Long.parseLong(p1.proximoAntesDe()), 1);
        assertEquals(1, p2.registros().size());
        assertNull(p2.proximoAntesDe());
        assertNotEquals(p1.registros().getFirst().id(), p2.registros().getFirst().id());
        assertEquals("CADASTRAR", p2.registros().getFirst().acao());
        assertTrue(registros("ESCALAS", e.id()).isEmpty());
    }

    @Test void rejeitaFiltrosInvalidos() {
        assertThrows(ResponseStatusException.class, () -> auditoria.listar("INEXISTENTE", null, null, 30));
        assertThrows(ResponseStatusException.class, () -> auditoria.listar(null, null, 0L, 30));
        assertThrows(ResponseStatusException.class, () -> auditoria.listar(null, null, null, 101));
    }

    @Test void papelAplicacaoSoLeAuditoria() {
        assertTrue(Boolean.TRUE.equals(jdbc.queryForObject(
            "SELECT has_table_privilege('wc_app','wc.auditoria','SELECT')", Boolean.class)));
        for (String privilege : List.of("INSERT", "UPDATE", "DELETE", "TRUNCATE", "TRIGGER")) {
            assertFalse(Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT has_table_privilege('wc_app','wc.auditoria',?)", Boolean.class, privilege)), privilege);
        }
        assertFalse(Boolean.TRUE.equals(jdbc.queryForObject(
            "SELECT has_function_privilege('wc_app','wc.registrar_auditoria()','EXECUTE')", Boolean.class)));
    }

    @Test void semSessaoNaoInventaAutor() {
        SecurityContextHolder.clearContext();
        var e = eventos.criar(pedido("Teste interno", null));
        assertEquals("SEM_SESSAO", registros("AGENDA", e.id()).getFirst().ator());
    }

    @Test void validacaoRejeitadaNaoCriaAuditoria() {
        autenticar(AUTOR);
        var id = UUID.randomUUID();
        assertThrows(ResponseStatusException.class, () -> eventos.cancelar(id, 0L));
        // A exceção marca esta transação de teste para rollback, mas não emite SQL de escrita.
        assertTrue(registros("AGENDA", id).isEmpty());
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void rollbackRemoveRegistroETrilhaNaMesmaTransacao() {
        autenticar(AUTOR);
        var tx = new TransactionTemplate(transactionManager);
        UUID id = tx.execute(status -> {
            var e = eventos.criar(pedido("Teste rollback", null));
            assertEquals(1, registros("AGENDA", e.id()).size());
            status.setRollbackOnly();
            return e.id();
        });
        assertNotNull(id);
        assertTrue(registros("AGENDA", id).isEmpty());
        assertThrows(ResponseStatusException.class, () -> eventos.buscar(id));
    }

    @Test void naoArmazenaConteudoOuCredenciaisNaTabela() {
        var colunas = jdbc.queryForList("""
            SELECT column_name FROM information_schema.columns
            WHERE table_schema='wc' AND table_name='auditoria' ORDER BY ordinal_position
            """, String.class);
        assertEquals(List.of("id", "ocorrido_em", "ator", "modulo", "acao", "registro_id", "versao"), colunas);
    }
}
