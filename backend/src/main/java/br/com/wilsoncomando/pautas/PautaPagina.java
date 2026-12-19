package br.com.wilsoncomando.pautas;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record PautaPagina(
    List<Resumo> pautas,
    int pagina,
    int tamanho,
    long total,
    long totalPaginas
) {
    public record Resumo(
        UUID eventoId, String titulo, String categoria, Instant inicio,
        String eventoSituacao, String situacao, long versao, Instant atualizadoEm
    ) {}
}
