package br.com.wilsoncomando.pedagogico;

import br.com.wilsoncomando.pedagogico.PedagogicoDtos.*;
import jakarta.validation.ConstraintViolationException;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.time.LocalDate;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@Transactional
class PedagogicoServiceIntegrationTests {
    @Autowired PedagogicoService service;
    @Autowired JdbcTemplate jdbc;

    private static final String AUTOR = "comandante-teste";
    private static final LocalDate DIA = LocalDate.of(2096, 2, 29);

    private AtividadeRequest dados(String titulo, LocalDate inicio, LocalDate fim, Long versao) {
        return new AtividadeRequest(titulo, Categoria.PROJETO, inicio, fim,
            "Coordenação pedagógica", "6º ano", "Sala de reuniões", "Registro fictício", versao);
    }

    private AtividadeResponse criar(LocalDate inicio, LocalDate fim) {
        return service.criar(dados("Teste " + UUID.randomUUID(), inicio, fim, null), AUTOR);
    }

    private boolean contem(AtividadePagina pagina, UUID id) {
        return pagina.atividades().stream().anyMatch(a -> a.id().equals(id));
    }

    @Test
    void criaConsultaEPreservaDataCivil() {
        AtividadeResponse a = service.criar(dados("  Feira de ciências  ", DIA, DIA, null), AUTOR);
        assertEquals("Feira de ciências", a.titulo());
        assertEquals(DIA, a.dataInicio());
        assertEquals(DIA, a.dataFim());
        assertEquals(Situacao.PLANEJADA, a.situacao());
        assertEquals(0L, a.versao());
        assertEquals("Coordenação pedagógica", a.responsavel());
        assertEquals("6º ano", a.turma());
        assertEquals("Sala de reuniões", service.atividade(a.id()).local());
        assertNotNull(a.criadoEm());
    }

    @Test
    void aceitaCamposOpcionaisVazios() {
        AtividadeResponse a = service.criar(new AtividadeRequest("Atividade", Categoria.OUTRA,
            DIA, DIA, "  ", null, "", null, null), AUTOR);
        assertNull(a.responsavel());
        assertNull(a.turma());
        assertNull(a.local());
        assertNull(a.descricao());
    }

    @Test
    void consultaMesesComIntersecaoInclusive() {
        AtividadeResponse a = criar(LocalDate.of(2096, 2, 29), LocalDate.of(2096, 3, 1));
        assertTrue(contem(service.listar(2096, 2, null, 0, 100), a.id()));
        assertTrue(contem(service.listar(2096, 3, null, 0, 100), a.id()));
        assertFalse(contem(service.listar(2096, 1, null, 0, 100), a.id()));
        assertFalse(contem(service.listar(2096, 4, null, 0, 100), a.id()));
    }

    @Test
    void consultaAtividadeQueCruzaAno() {
        AtividadeResponse a = criar(LocalDate.of(2095, 12, 31), LocalDate.of(2096, 1, 1));
        assertTrue(contem(service.listar(2095, null, null, 0, 100), a.id()));
        assertTrue(contem(service.listar(2096, null, null, 0, 100), a.id()));
        assertFalse(contem(service.listar(2097, null, null, 0, 100), a.id()));
    }

    @Test
    void aceitaAnoBissextoInteiro() {
        assertNotNull(criar(LocalDate.of(2096, 1, 1), LocalDate.of(2096, 12, 31)).id());
    }

    @Test
    void rejeitaPeriodoInvertido() {
        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
            () -> criar(DIA, DIA.minusDays(1)));
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatusCode());
    }

    @Test
    void rejeitaMaisDe366Dias() {
        ResponseStatusException ex = assertThrows(ResponseStatusException.class,
            () -> criar(DIA, DIA.plusDays(366)));
        assertEquals(HttpStatus.BAD_REQUEST, ex.getStatusCode());
    }

    @Test
    void rejeitaDatasForaDoIntervalo() {
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class,
            () -> criar(LocalDate.of(1899, 12, 31), LocalDate.of(1900, 1, 1))).getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class,
            () -> criar(LocalDate.of(2199, 12, 31), LocalDate.of(2200, 1, 1))).getStatusCode());
    }

    @Test
    void rejeitaAnoMesEPaginacaoInvalidos() {
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class,
            () -> service.listar(2200, null, null, 0, 100)).getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class,
            () -> service.listar(2096, 13, null, 0, 100)).getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class,
            () -> service.listar(2096, null, null, -1, 100)).getStatusCode());
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class,
            () -> service.listar(2096, null, null, 0, 101)).getStatusCode());
    }

    @Test
    void rejeitaVersaoNoCadastro() {
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class,
            () -> service.criar(dados("Atividade", DIA, DIA, 0L), AUTOR)).getStatusCode());
    }

    @Test
    void rejeitaCaracterNuloNoTexto() {
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class,
            () -> service.criar(dados("Título" + (char) 0, DIA, DIA, null), AUTOR)).getStatusCode());
    }

    @Test
    void editaAtividadeERejeitaVersaoObsoleta() {
        AtividadeResponse a = criar(DIA, DIA);
        AtividadeResponse editada = service.atualizar(a.id(),
            dados("Atividade revisada", DIA.plusDays(1), DIA.plusDays(2), a.versao()), AUTOR);
        assertEquals(1L, editada.versao());
        assertEquals("Atividade revisada", service.atividade(a.id()).titulo());
        assertEquals(DIA.plusDays(1), editada.dataInicio());
        assertEquals(HttpStatus.CONFLICT, assertThrows(ResponseStatusException.class,
            () -> service.atualizar(a.id(), dados("Versão antiga", DIA, DIA, a.versao()), AUTOR)).getStatusCode());
    }

    @Test
    void rejeitaEdicaoSemVersao() {
        AtividadeResponse a = criar(DIA, DIA);
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ResponseStatusException.class,
            () -> service.atualizar(a.id(), dados("Teste", DIA, DIA, null), AUTOR)).getStatusCode());
    }

    @Test
    void retornaNaoEncontrado() {
        assertEquals(HttpStatus.NOT_FOUND, assertThrows(ResponseStatusException.class,
            () -> service.atividade(UUID.randomUUID())).getStatusCode());
    }

    @Test
    void resumoContaCadaAtividadeUmaVezEFiltraSituacao() {
        ResumoAnual antes = service.resumo(2096);
        AtividadeResponse planejada = criar(DIA, DIA.plusDays(15));
        AtividadeResponse concluida = criar(DIA, DIA);
        AtividadeResponse cancelada = criar(DIA, DIA);
        service.concluir(concluida.id(), new EncerrarRequest(concluida.versao()), AUTOR);
        service.cancelar(cancelada.id(), new EncerrarRequest(cancelada.versao()), AUTOR);
        ResumoAnual depois = service.resumo(2096);
        assertEquals(antes.total() + 3, depois.total());
        assertEquals(antes.planejadas() + 1, depois.planejadas());
        assertEquals(antes.concluidas() + 1, depois.concluidas());
        assertEquals(antes.canceladas() + 1, depois.canceladas());
        assertTrue(contem(service.listar(2096, 2, Situacao.PLANEJADA, 0, 100), planejada.id()));
        assertFalse(contem(service.listar(2096, 2, Situacao.PLANEJADA, 0, 100), cancelada.id()));
        assertTrue(contem(service.listar(2096, 2, Situacao.CONCLUIDA, 0, 100), concluida.id()));
        assertTrue(contem(service.listar(2096, 2, Situacao.CANCELADA, 0, 100), cancelada.id()));
    }

    @Test
    void paginaComOrdenacaoEstavel() {
        criar(DIA, DIA);
        criar(DIA, DIA);
        AtividadePagina primeira = service.listar(2096, 2, null, 0, 1);
        AtividadePagina segunda = service.listar(2096, 2, null, 1, 1);
        assertEquals(1, primeira.atividades().size());
        assertEquals(1, segunda.atividades().size());
        assertEquals(primeira.total(), segunda.total());
        assertEquals(primeira.total(), primeira.totalPaginas());
        assertNotEquals(primeira.atividades().getFirst().id(), segunda.atividades().getFirst().id());
    }

    @Test
    void conclusaoPreservaHistoricoERejeitaAlteracao() {
        AtividadeResponse a = criar(DIA, DIA);
        AtividadeResponse fechada = service.concluir(a.id(), new EncerrarRequest(a.versao()), AUTOR);
        assertEquals(Situacao.CONCLUIDA, fechada.situacao());
        assertEquals(1L, fechada.versao());
        assertNotNull(fechada.encerradoEm());
        assertEquals(a.titulo(), service.atividade(a.id()).titulo());
        assertEquals(HttpStatus.CONFLICT, assertThrows(ResponseStatusException.class,
            () -> service.atualizar(a.id(), dados("Alteração", DIA, DIA, fechada.versao()), AUTOR)).getStatusCode());
    }

    @Test
    void cancelamentoPreservaHistoricoERejeitaConclusao() {
        AtividadeResponse a = criar(DIA, DIA);
        AtividadeResponse cancelada = service.cancelar(a.id(), new EncerrarRequest(a.versao()), AUTOR);
        assertEquals(Situacao.CANCELADA, cancelada.situacao());
        assertNotNull(cancelada.encerradoEm());
        assertEquals(Situacao.CANCELADA, service.atividade(a.id()).situacao());
        assertEquals(HttpStatus.CONFLICT, assertThrows(ResponseStatusException.class,
            () -> service.concluir(a.id(), new EncerrarRequest(cancelada.versao()), AUTOR)).getStatusCode());
    }

    @Test
    void encerramentoRepetidoComVersaoAtualNaoIncrementaVersao() {
        AtividadeResponse a = criar(DIA, DIA);
        AtividadeResponse fechada = service.concluir(a.id(), new EncerrarRequest(a.versao()), AUTOR);
        AtividadeResponse repetida = service.concluir(a.id(), new EncerrarRequest(fechada.versao()), AUTOR);
        assertEquals(fechada.versao(), repetida.versao());
        assertEquals(fechada.encerradoEm(), repetida.encerradoEm());
    }

    @Test
    void rejeitaEncerramentoComVersaoAntiga() {
        AtividadeResponse a = criar(DIA, DIA);
        service.atualizar(a.id(), dados("Revisão", DIA, DIA, a.versao()), AUTOR);
        assertEquals(HttpStatus.CONFLICT, assertThrows(ResponseStatusException.class,
            () -> service.cancelar(a.id(), new EncerrarRequest(a.versao()), AUTOR)).getStatusCode());
    }

    @Test
    void validaCamposObrigatoriosNoServico() {
        assertThrows(ConstraintViolationException.class, () -> service.criar(
            dados(" ", DIA, DIA, null), AUTOR));
    }

    @Test
    void bancoRejeitaPeriodoInvalidoDireto() {
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update("""
            INSERT INTO wc.atividades_pedagogicas
                (titulo, categoria, data_inicio, data_fim, criado_por, atualizado_por)
            VALUES (?, ?, ?, ?, ?, ?)
            """, "Teste de restrição", "PROJETO", DIA, DIA.minusDays(1), AUTOR, AUTOR));
    }

    @Test
    void bancoRejeitaEdicaoDeAtividadeEncerrada() {
        AtividadeResponse a = criar(DIA, DIA);
        service.cancelar(a.id(), new EncerrarRequest(a.versao()), AUTOR);
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
            "UPDATE wc.atividades_pedagogicas SET titulo = ? WHERE id = ?", "Alteração indevida", a.id()));
    }

    @Test
    void bancoRejeitaEncerramentoSemAuditoria() {
        AtividadeResponse a = criar(DIA, DIA);
        assertThrows(DataIntegrityViolationException.class, () -> jdbc.update(
            "UPDATE wc.atividades_pedagogicas SET situacao = 'CONCLUIDA' WHERE id = ?", a.id()));
    }
}
