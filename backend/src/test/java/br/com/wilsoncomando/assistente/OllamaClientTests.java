package br.com.wilsoncomando.assistente;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.json.JsonMapper;
import java.time.ZonedDateTime;
import java.nio.charset.StandardCharsets;
import static org.junit.jupiter.api.Assertions.*;

class OllamaClientTests {
    private final OllamaClient cliente = new OllamaClient(JsonMapper.builder().build(), false);
    @Test void desabilitadoNaoFazRequisicao() {
        var e = assertThrows(ResponseStatusException.class,
            () -> cliente.consultar("Crie um evento", ZonedDateTime.now()));
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, e.getStatusCode());
    }
    @Test void destinoSomenteLocal() {
        assertEquals("127.0.0.1", OllamaClient.ENDPOINT.getHost());
        assertEquals(11434, OllamaClient.ENDPOINT.getPort());
        assertEquals("/api/chat", OllamaClient.ENDPOINT.getPath());
        assertEquals("qwen3:4b-instruct-2507-q4_K_M", OllamaClient.MODELO);
    }
    @Test void respostaCompleta() {
        String resposta = """
            {"done":true,"done_reason":"stop","message":{"content":"{}"}}
            """;
        assertEquals("{}", cliente.extrair(resposta.getBytes(StandardCharsets.UTF_8)));
    }
    @Test void respostaTruncada() {
        String resposta = """
            {"done":true,"done_reason":"length","message":{"content":"{}"}}
            """;
        var e = assertThrows(ResponseStatusException.class,
            () -> cliente.extrair(resposta.getBytes(StandardCharsets.UTF_8)));
        assertEquals(HttpStatus.BAD_GATEWAY, e.getStatusCode());
    }
    @Test void respostaSemConteudo() {
        String resposta = """
            {"done":true,"done_reason":"stop","message":{}}
            """;
        assertThrows(RuntimeException.class,
            () -> cliente.extrair(resposta.getBytes(StandardCharsets.UTF_8)));
    }
}
