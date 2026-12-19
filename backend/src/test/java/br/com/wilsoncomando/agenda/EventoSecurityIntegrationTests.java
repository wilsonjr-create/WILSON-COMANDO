package br.com.wilsoncomando.agenda;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class EventoSecurityIntegrationTests {
    @Value("${local.server.port}")
    private int port;

    private final HttpClient client = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(5))
        .followRedirects(HttpClient.Redirect.NEVER)
        .build();

    @Test
    void bloqueiaConsultaAnonima() throws Exception {
        HttpRequest request = HttpRequest.newBuilder()
            .uri(URI.create("http://127.0.0.1:" + port + "/api/v1/eventos/alertas"))
            .header("Accept", "application/json")
            .timeout(Duration.ofSeconds(10))
            .GET()
            .build();
        int status = client.send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
        assertTrue(status == 401 || status == 403 || status == 302,
            "Consulta anônima deve ser bloqueada, status recebido: " + status);
    }

    @Test
    void bloqueiaCadastroAnonimo() throws Exception {
        HttpRequest request = HttpRequest.newBuilder()
            .uri(URI.create("http://127.0.0.1:" + port + "/api/v1/eventos"))
            .header("Accept", "application/json")
            .header("Content-Type", "application/json")
            .timeout(Duration.ofSeconds(10))
            .POST(HttpRequest.BodyPublishers.ofString("""
                {"titulo":"Teste sem autorização","categoria":"EVENTO","inicio":"2099-01-01T12:00:00Z"}
                """))
            .build();
        int status = client.send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
        assertTrue(status == 401 || status == 403 || status == 302,
            "Cadastro anônimo deve ser bloqueado, status recebido: " + status);
    }
}
