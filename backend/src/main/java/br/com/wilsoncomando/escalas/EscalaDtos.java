package br.com.wilsoncomando.escalas;

import jakarta.validation.constraints.*;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class EscalaDtos {
    private EscalaDtos() {}

    public record MilitarRequest(
        @NotBlank @Size(max = 120) String nome,
        @NotBlank @Size(max = 60) String postoGraduacao,
        Boolean ativo,
        @PositiveOrZero Long versao
    ) {}

    public record MilitarResponse(
        UUID id, String nome, String postoGraduacao, boolean ativo, long versao,
        Instant criadoEm, Instant atualizadoEm
    ) {}

    public record EscalaRequest(
        @NotNull UUID militarId,
        @NotBlank @Size(max = 120) String funcao,
        @NotNull Instant inicio,
        @NotNull Instant fim,
        @Size(max = 2000) String observacao,
        @PositiveOrZero Long versao
    ) {}

    public record CancelarRequest(@NotNull @PositiveOrZero Long versao) {}

    public record EscalaResponse(
        UUID id, UUID militarId, String nome, String postoGraduacao, boolean militarAtivo,
        String funcao, Instant inicio, Instant fim, String observacao, String situacao,
        long versao, Instant criadoEm, Instant atualizadoEm, Instant canceladoEm
    ) {}

    public record MilitarPagina(
        List<MilitarResponse> militares, int pagina, int tamanho, long total, long totalPaginas
    ) {}

    public record EscalaPagina(
        List<EscalaResponse> escalas, int pagina, int tamanho, long total, long totalPaginas
    ) {}

    public record ResumoHoje(
        LocalDate data, Instant agora, long militaresEmServico, long turnosHoje
    ) {}
}
