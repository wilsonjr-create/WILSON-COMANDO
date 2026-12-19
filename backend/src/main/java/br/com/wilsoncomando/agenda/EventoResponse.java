package br.com.wilsoncomando.agenda;

import java.time.Instant;
import java.util.UUID;

public record EventoResponse(
    UUID id,
    String titulo,
    String descricao,
    Evento.Categoria categoria,
    Instant inicio,
    Instant fim,
    String local,
    Evento.Situacao situacao,
    Instant criadoEm,
    Instant atualizadoEm,
    long versao
) {
    static EventoResponse de(Evento evento) {
        return new EventoResponse(
            evento.getId(), evento.getTitulo(), evento.getDescricao(),
            evento.getCategoria(), evento.getInicio(), evento.getFim(),
            evento.getLocal(), evento.getSituacao(), evento.getCriadoEm(),
            evento.getAtualizadoEm(), evento.getVersao()
        );
    }
}
