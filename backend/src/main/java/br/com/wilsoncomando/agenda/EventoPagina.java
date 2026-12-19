package br.com.wilsoncomando.agenda;

import org.springframework.data.domain.Page;
import java.util.List;

public record EventoPagina(
    List<EventoResponse> eventos,
    int pagina,
    int tamanho,
    long total,
    int totalPaginas
) {
    static EventoPagina de(Page<Evento> page) {
        return new EventoPagina(
            page.getContent().stream().map(EventoResponse::de).toList(),
            page.getNumber(), page.getSize(), page.getTotalElements(), page.getTotalPages()
        );
    }
}
