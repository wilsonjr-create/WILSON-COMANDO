package br.com.wilsoncomando.auditoria;

import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auditoria")
public class AuditoriaController {
    private final AuditoriaService service;
    public AuditoriaController(AuditoriaService service) { this.service = service; }

    @GetMapping
    public ResponseEntity<AuditoriaService.Pagina> listar(
        @RequestParam(name = "modulo", required = false) String modulo,
        @RequestParam(name = "registroId", required = false) UUID registroId,
        @RequestParam(name = "antesDe", required = false) Long antesDe,
        @RequestParam(name = "tamanho", defaultValue = "30") int tamanho) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
            .body(service.listar(modulo, registroId, antesDe, tamanho));
    }
}
