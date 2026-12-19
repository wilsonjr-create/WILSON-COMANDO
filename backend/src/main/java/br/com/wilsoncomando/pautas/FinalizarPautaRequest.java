package br.com.wilsoncomando.pautas;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;

public record FinalizarPautaRequest(@NotNull @PositiveOrZero Long versao) {}
