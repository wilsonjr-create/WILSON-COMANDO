package br.com.wilsoncomando.auditoria;

import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auditoria/acessos")
public class AuditoriaAcessoController {
    private final AuditoriaAcessoService service;
    public AuditoriaAcessoController(AuditoriaAcessoService service) { this.service = service; }

    @GetMapping
    public ResponseEntity<AuditoriaAcessoService.Pagina> listar(
        @RequestParam(name="tipo", required=false) AuditoriaAcessoService.Tipo tipo,
        @RequestParam(name="antesDe", required=false) Long antesDe,
        @RequestParam(name="tamanho", defaultValue="30") int tamanho) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.listar(tipo, antesDe, tamanho));
    }
}
