package br.com.wilsoncomando.pautas;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

public record PautaRequest(
    @NotBlank(message = "Informe os tópicos da pauta.")
    @Size(max = 10000, message = "A pauta deve ter até 10000 caracteres.")
    String pauta,
    @Size(max = 6000) String participantes,
    @Size(max = 20000) String ata,
    @Size(max = 10000) String decisoes,
    @Size(max = 10000) String encaminhamentos,
    @PositiveOrZero Long versao
) {}
