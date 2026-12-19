package br.com.wilsoncomando.agenda;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.net.URI;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/eventos")
public class EventoController {
    private final EventoService service;

    public EventoController(EventoService service) {
        this.service = service;
    }

    @PostMapping
    public ResponseEntity<EventoResponse> criar(@Valid @RequestBody EventoRequest request) {
        EventoResponse evento = service.criar(request);
        return ResponseEntity.created(URI.create("/api/v1/eventos/" + evento.id())).body(evento);
    }

    @GetMapping
    public EventoPagina listar(
        @RequestParam("de") String de,
        @RequestParam("ate") String ate,
        @RequestParam(name = "pagina", defaultValue = "0") int pagina,
        @RequestParam(name = "tamanho", defaultValue = "50") int tamanho
    ) {
        return service.listar(interpretarData(de), interpretarData(ate), pagina, tamanho);
    }

    @GetMapping("/alertas")
    public EventoPagina alertas(
        @RequestParam(name = "pagina", defaultValue = "0") int pagina,
        @RequestParam(name = "tamanho", defaultValue = "50") int tamanho
    ) {
        return service.alertas(pagina, tamanho);
    }

    @GetMapping("/{id}")
    public EventoResponse buscar(@PathVariable("id") UUID id) {
        return service.buscar(id);
    }

    @PutMapping("/{id}")
    public EventoResponse atualizar(
        @PathVariable("id") UUID id,
        @Valid @RequestBody EventoRequest request
    ) {
        return service.atualizar(id, request);
    }

    @PostMapping("/{id}/cancelar")
    public EventoResponse cancelar(
        @PathVariable("id") UUID id,
        @RequestParam("versao") long versao
    ) {
        return service.cancelar(id, versao);
    }

    private static Instant interpretarData(String texto) {
        try {
            return Instant.parse(texto);
        } catch (DateTimeParseException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Informe datas no formato ISO 8601, com fuso horário.");
        }
    }
}
