package br.com.wilsoncomando.pedagogico;

import br.com.wilsoncomando.pedagogico.PedagogicoDtos.*;
import jakarta.validation.Valid;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import java.net.URI;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/pedagogico")
public class PedagogicoController {
    private final PedagogicoService service;
    public PedagogicoController(PedagogicoService service) { this.service = service; }

    @GetMapping
    public ResponseEntity<AtividadePagina> listar(
        @RequestParam("ano") int ano,
        @RequestParam(name = "mes", required = false) Integer mes,
        @RequestParam(name = "situacao", required = false) Situacao situacao,
        @RequestParam(name = "pagina", defaultValue = "0") int pagina,
        @RequestParam(name = "tamanho", defaultValue = "50") int tamanho
    ) { return ok(service.listar(ano, mes, situacao, pagina, tamanho)); }

    @GetMapping("/resumo")
    public ResponseEntity<ResumoAnual> resumo(@RequestParam("ano") int ano) {
        return ok(service.resumo(ano));
    }

    @GetMapping("/{id}")
    public ResponseEntity<AtividadeResponse> buscar(@PathVariable("id") UUID id) {
        return ok(service.atividade(id));
    }

    @PostMapping
    public ResponseEntity<AtividadeResponse> criar(@Valid @RequestBody AtividadeRequest body, Authentication auth) {
        AtividadeResponse atividade = service.criar(body, auth.getName());
        return ResponseEntity.created(URI.create("/api/v1/pedagogico/" + atividade.id()))
            .cacheControl(CacheControl.noStore()).body(atividade);
    }

    @PutMapping("/{id}")
    public ResponseEntity<AtividadeResponse> atualizar(@PathVariable("id") UUID id,
            @Valid @RequestBody AtividadeRequest body, Authentication auth) {
        return ok(service.atualizar(id, body, auth.getName()));
    }

    @PostMapping("/{id}/concluir")
    public ResponseEntity<AtividadeResponse> concluir(@PathVariable("id") UUID id,
            @Valid @RequestBody EncerrarRequest body, Authentication auth) {
        return ok(service.concluir(id, body, auth.getName()));
    }

    @PostMapping("/{id}/cancelar")
    public ResponseEntity<AtividadeResponse> cancelar(@PathVariable("id") UUID id,
            @Valid @RequestBody EncerrarRequest body, Authentication auth) {
        return ok(service.cancelar(id, body, auth.getName()));
    }

    private static <T> ResponseEntity<T> ok(T valor) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(valor);
    }
}
