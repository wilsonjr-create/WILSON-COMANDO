package br.com.wilsoncomando.assistente;

import br.com.wilsoncomando.assistente.AssistenteDtos.*;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import tools.jackson.databind.json.JsonMapper;
import java.time.Instant;

@RestController
@RequestMapping("/api/v1/assistente")
public class AssistenteController {
    private final OllamaClient cliente;
    private final PropostaParser parser;

    AssistenteController(OllamaClient cliente, JsonMapper json) {
        this.cliente = cliente;
        this.parser = new PropostaParser(json);
    }

    @PostMapping("/proposta-evento")
    public ResponseEntity<Resposta> propor(@Valid @RequestBody Pedido pedido) {
        Instant agora = Instant.now();
        String resposta = cliente.consultar(pedido.mensagem().strip(), agora.atZone(PropostaParser.BRASILIA));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(parser.interpretar(resposta, agora));
    }
}
