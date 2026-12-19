package br.com.wilsoncomando.assistente;

import br.com.wilsoncomando.agenda.Evento;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;

public final class AssistenteDtos {
    private AssistenteDtos() {}

    public record Pedido(
        @NotBlank @Size(max = 600) String mensagem
    ) {}

    public record Proposta(String titulo, Evento.Categoria categoria, Instant inicio,
                          Instant fim, String local) {}

    public enum Situacao { PROPOSTA, PRECISA_ESCLARECER, FORA_ESCOPO }

    public record Resposta(Situacao situacao, String mensagem, Proposta proposta) {}
}
