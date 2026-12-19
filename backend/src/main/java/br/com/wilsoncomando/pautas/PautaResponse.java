package br.com.wilsoncomando.pautas;

import java.time.Instant;
import java.util.UUID;

public record PautaResponse(
    UUID eventoId,
    String titulo,
    String categoria,
    Instant inicio,
    Instant fim,
    String local,
    String eventoSituacao,
    String pauta,
    String participantes,
    String ata,
    String decisoes,
    String encaminhamentos,
    String situacao,
    long versao,
    Instant criadoEm,
    Instant atualizadoEm,
    String criadoPor,
    String atualizadoPor,
    Instant finalizadaEm,
    String finalizadaPor
) {}
