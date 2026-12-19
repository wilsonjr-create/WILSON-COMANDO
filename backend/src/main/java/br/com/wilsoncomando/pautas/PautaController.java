package br.com.wilsoncomando.pautas;

import jakarta.validation.Valid;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import java.net.URI;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/pautas")
public class PautaController {
    private final PautaService service;

    public PautaController(PautaService service) {
        this.service = service;
    }

    @GetMapping
    public ResponseEntity<PautaPagina> listar(
        @RequestParam(name = "pagina", defaultValue = "0") int pagina,
        @RequestParam(name = "tamanho", defaultValue = "50") int tamanho
    ) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.listar(pagina, tamanho));
    }

    @GetMapping("/{eventoId}")
    public ResponseEntity<PautaResponse> buscar(@PathVariable("eventoId") UUID eventoId) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.buscar(eventoId));
    }

    @PostMapping("/{eventoId}")
    public ResponseEntity<PautaResponse> criar(
        @PathVariable("eventoId") UUID eventoId, @Valid @RequestBody PautaRequest request,
        Authentication authentication
    ) {
        PautaResponse pauta = service.criar(eventoId, request, authentication.getName());
        return ResponseEntity.created(URI.create("/api/v1/pautas/" + eventoId))
            .cacheControl(CacheControl.noStore()).body(pauta);
    }

    @PutMapping("/{eventoId}")
    public ResponseEntity<PautaResponse> atualizar(
        @PathVariable("eventoId") UUID eventoId, @Valid @RequestBody PautaRequest request,
        Authentication authentication
    ) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(service.atualizar(eventoId, request, authentication.getName()));
    }

    @PostMapping("/{eventoId}/finalizar")
    public ResponseEntity<PautaResponse> finalizar(
        @PathVariable("eventoId") UUID eventoId, @Valid @RequestBody FinalizarPautaRequest request,
        Authentication authentication
    ) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(service.finalizar(eventoId, request, authentication.getName()));
    }
}
