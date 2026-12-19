package br.com.wilsoncomando.pedagogico;

import jakarta.validation.constraints.*;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public final class PedagogicoDtos {
    private PedagogicoDtos() {}

    public enum Categoria {
        PERIODO_LETIVO, AVALIACAO, CONSELHO_DE_CLASSE, FORMACAO,
        PROJETO, RECESSO, FERIADO, OUTRA
    }

    public enum Situacao { PLANEJADA, CONCLUIDA, CANCELADA }

    public record AtividadeRequest(
        @NotBlank @Size(max = 160) String titulo,
        @NotNull Categoria categoria,
        @NotNull LocalDate dataInicio,
        @NotNull LocalDate dataFim,
        @Size(max = 160) String responsavel,
        @Size(max = 120) String turma,
        @Size(max = 160) String local,
        @Size(max = 5000) String descricao,
        @PositiveOrZero Long versao
    ) {}

    public record EncerrarRequest(@NotNull @PositiveOrZero Long versao) {}

    public record AtividadeResponse(
        UUID id, String titulo, Categoria categoria, LocalDate dataInicio, LocalDate dataFim,
        String responsavel, String turma, String local, String descricao, Situacao situacao,
        long versao, Instant criadoEm, Instant atualizadoEm, Instant encerradoEm
    ) {}

    public record AtividadePagina(
        List<AtividadeResponse> atividades, int pagina, int tamanho, long total, long totalPaginas
    ) {}

    public record ResumoAnual(int ano, long total, long planejadas, long concluidas, long canceladas) {}
}
