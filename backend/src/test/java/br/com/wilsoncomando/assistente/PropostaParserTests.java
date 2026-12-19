package br.com.wilsoncomando.assistente;

import br.com.wilsoncomando.agenda.Evento;
import br.com.wilsoncomando.assistente.AssistenteDtos.Situacao;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import java.time.Instant;
import static org.junit.jupiter.api.Assertions.*;

class PropostaParserTests {
    private static final Instant AGORA = Instant.parse("2026-12-18T20:00:00Z");
    private static final String VALIDO = """
        {"situacao":"PROPOSTA","titulo":"Reunião pedagógica","categoria":"PEDAGOGICA",
        "data":"2026-12-19","hora":"09:00","dataFim":"2026-12-19","horaFim":"10:00",
        "local":"Sala de reuniões"}
        """;
    private final PropostaParser parser = new PropostaParser(JsonMapper.builder().build());

    @Test void interpretaDataBrasilia() {
        var r = parser.interpretar(VALIDO, AGORA);
        assertEquals(Situacao.PROPOSTA, r.situacao());
        assertEquals(Instant.parse("2026-12-19T12:00:00Z"), r.proposta().inicio());
        assertEquals(Instant.parse("2026-12-19T13:00:00Z"), r.proposta().fim());
        assertEquals(Evento.Categoria.PEDAGOGICA, r.proposta().categoria());
        assertEquals("Sala de reuniões", r.proposta().local());
    }

    @Test void permiteSemFimELocal() {
        var r = parser.interpretar(VALIDO.replace("\"dataFim\":\"2026-12-19\"", "\"dataFim\":\"\"")
            .replace("\"horaFim\":\"10:00\"", "\"horaFim\":\"\"")
            .replace("Sala de reuniões", ""), AGORA);
        assertEquals(Situacao.PROPOSTA, r.situacao());
        assertNull(r.proposta().fim());
        assertNull(r.proposta().local());
    }

    @Test void pedeEsclarecimentoQuandoFaltaHorario() { rejeitar(VALIDO.replace("09:00", "")); }
    @Test void rejeitaDataInexistente() { rejeitar(VALIDO.replace("2026-12-19", "2026-02-30")); }
    @Test void rejeitaDataPassada() { rejeitar(VALIDO.replace("2026-12-19", "2026-12-17")); }
    @Test void rejeitaHorarioInvalido() { rejeitar(VALIDO.replace("09:00", "25:00")); }
    @Test void rejeitaFimAnterior() { rejeitar(VALIDO.replace("10:00", "08:00")); }
    @Test void rejeitaFimIncompleto() { rejeitar(VALIDO.replace("10:00", "")); }
    @Test void rejeitaCategoriaInvalida() { rejeitar(VALIDO.replace("PEDAGOGICA", "QUALQUER")); }
    @Test void rejeitaTituloLongo() { rejeitar(VALIDO.replace("Reunião pedagógica", "x".repeat(161))); }
    @Test void rejeitaTituloVazio() { rejeitar(VALIDO.replace("Reunião pedagógica", " ")); }
    @Test void rejeitaJsonInvalido() { rejeitar("não é JSON"); }
    @Test void rejeitaCampoInesperado() { rejeitar(VALIDO.replace("\"local\":", "\"extra\":1,\"local\":")); }
    @Test void rejeitaCampoNaoTextual() { rejeitar(VALIDO.replace("\"09:00\"", "9")); }
    @Test void respeitaEsclarecimentoDoModelo() { rejeitar(VALIDO.replace("PROPOSTA", "PRECISA_ESCLARECER")); }
    @Test void foraDoEscopoNaoRetornaEvento() {
        var r = parser.interpretar(VALIDO.replace("PROPOSTA", "FORA_ESCOPO"), AGORA);
        assertEquals(Situacao.FORA_ESCOPO, r.situacao());
        assertNull(r.proposta());
    }

    private void rejeitar(String dados) {
        var r = parser.interpretar(dados, AGORA);
        assertEquals(Situacao.PRECISA_ESCLARECER, r.situacao());
        assertNull(r.proposta());
    }
}
