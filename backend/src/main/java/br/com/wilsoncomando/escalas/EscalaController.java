package br.com.wilsoncomando.escalas;

import br.com.wilsoncomando.escalas.EscalaDtos.*;
import jakarta.validation.Valid;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.net.URI;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
public class EscalaController {
    private final EscalaService service;
    public EscalaController(EscalaService service) { this.service = service; }

    @GetMapping("/militares")
    public ResponseEntity<MilitarPagina> militares(
        @RequestParam(name = "pagina", defaultValue = "0") int pagina,
        @RequestParam(name = "tamanho", defaultValue = "50") int tamanho,
        @RequestParam(name = "somenteAtivos", defaultValue = "false") boolean somenteAtivos
    ) { return ok(service.militares(pagina, tamanho, somenteAtivos)); }

    @GetMapping("/militares/{id}")
    public ResponseEntity<MilitarResponse> militar(@PathVariable("id") UUID id) { return ok(service.militar(id)); }

    @PostMapping("/militares")
    public ResponseEntity<MilitarResponse> criarMilitar(@Valid @RequestBody MilitarRequest body, Authentication auth) {
        MilitarResponse resposta = service.criarMilitar(body, auth.getName());
        return ResponseEntity.created(URI.create("/api/v1/militares/" + resposta.id()))
            .cacheControl(CacheControl.noStore()).body(resposta);
    }

    @PutMapping("/militares/{id}")
    public ResponseEntity<MilitarResponse> atualizarMilitar(
        @PathVariable("id") UUID id, @Valid @RequestBody MilitarRequest body, Authentication auth
    ) { return ok(service.atualizarMilitar(id, body, auth.getName())); }

    @GetMapping("/escalas")
    public ResponseEntity<EscalaPagina> escalas(
        @RequestParam("de") String de, @RequestParam("ate") String ate,
        @RequestParam(name = "pagina", defaultValue = "0") int pagina,
        @RequestParam(name = "tamanho", defaultValue = "50") int tamanho
    ) { return ok(service.escalas(interpretar(de), interpretar(ate), pagina, tamanho)); }

    @GetMapping("/escalas/hoje")
    public ResponseEntity<ResumoHoje> hoje() { return ok(service.hoje()); }

    @GetMapping("/escalas/{id}")
    public ResponseEntity<EscalaResponse> escala(@PathVariable("id") UUID id) { return ok(service.escala(id)); }

    @PostMapping("/escalas")
    public ResponseEntity<EscalaResponse> criarEscala(@Valid @RequestBody EscalaRequest body, Authentication auth) {
        EscalaResponse resposta = service.criarEscala(body, auth.getName());
        return ResponseEntity.created(URI.create("/api/v1/escalas/" + resposta.id()))
            .cacheControl(CacheControl.noStore()).body(resposta);
    }

    @PutMapping("/escalas/{id}")
    public ResponseEntity<EscalaResponse> atualizarEscala(
        @PathVariable("id") UUID id, @Valid @RequestBody EscalaRequest body, Authentication auth
    ) { return ok(service.atualizarEscala(id, body, auth.getName())); }

    @PostMapping("/escalas/{id}/cancelar")
    public ResponseEntity<EscalaResponse> cancelarEscala(
        @PathVariable("id") UUID id, @Valid @RequestBody CancelarRequest body, Authentication auth
    ) { return ok(service.cancelarEscala(id, body, auth.getName())); }

    private static <T> ResponseEntity<T> ok(T valor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(valor);
    }

    private static Instant interpretar(String texto) {
        try { return Instant.parse(texto); }
        catch (DateTimeParseException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Informe datas ISO 8601 com fuso horário.");
        }
    }
}
