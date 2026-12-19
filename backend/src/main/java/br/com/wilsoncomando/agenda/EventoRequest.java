package br.com.wilsoncomando.agenda;

import jakarta.validation.constraints.*;
import java.time.Instant;

public record EventoRequest(
    @NotBlank(message = "Informe o título.")
    @Size(max = 160, message = "O título deve ter até 160 caracteres.")
    String titulo,
    @Size(max = 5000, message = "A descrição deve ter até 5000 caracteres.")
    String descricao,
    @NotNull(message = "Informe a categoria.")
    Evento.Categoria categoria,
    @NotNull(message = "Informe a data e o horário.")
    Instant inicio,
    Instant fim,
    @Size(max = 160, message = "O local deve ter até 160 caracteres.")
    String local,
    @PositiveOrZero(message = "A versão deve ser maior ou igual a zero.")
    Long versao
) {}
