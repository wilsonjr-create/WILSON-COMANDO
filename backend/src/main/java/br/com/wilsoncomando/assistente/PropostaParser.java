package br.com.wilsoncomando.assistente;

import br.com.wilsoncomando.agenda.Evento;
import br.com.wilsoncomando.assistente.AssistenteDtos.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import java.time.*;
import java.util.Set;

final class PropostaParser {
    static final ZoneId BRASILIA = ZoneId.of("America/Sao_Paulo");
    private static final Set<String> CAMPOS = Set.of("situacao", "titulo", "categoria",
        "data", "hora", "dataFim", "horaFim", "local");
    private final JsonMapper json;

    PropostaParser(JsonMapper json) {
        this.json = json;
    }

    Resposta interpretar(String bruto, Instant agora) {
        try {
            if (bruto == null || bruto.length() > 8192) return esclarecer();
            JsonNode no = json.readTree(bruto);
            if (!no.isObject() || no.size() != CAMPOS.size() ||
                    CAMPOS.stream().anyMatch(c -> !no.has(c) || !no.get(c).isTextual())) {
                return esclarecer();
            }
            Situacao situacao = Situacao.valueOf(texto(no, "situacao"));
            if (situacao == Situacao.FORA_ESCOPO) {
                return new Resposta(situacao, "Posso ajudar a preparar um novo evento. "
                    + "Outras funções serão disponibilizadas posteriormente.", null);
            }
            if (situacao != Situacao.PROPOSTA) return esclarecer();
            String titulo = texto(no, "titulo");
            String local = texto(no, "local");
            if (titulo.isBlank() || titulo.length() > 160 || local.length() > 160 ||
                    titulo.chars().anyMatch(Character::isISOControl) ||
                    local.chars().anyMatch(Character::isISOControl)) return esclarecer();

            Evento.Categoria categoria = Evento.Categoria.valueOf(texto(no, "categoria"));
            Instant inicio = instante(texto(no, "data"), texto(no, "hora"));
            if (!inicio.isAfter(agora) ||
                    inicio.isAfter(agora.atZone(BRASILIA).plusYears(5).toInstant())) return esclarecer();
            String dataFim = texto(no, "dataFim");
            String horaFim = texto(no, "horaFim");
            Instant fim = null;
            if (!dataFim.isEmpty() || !horaFim.isEmpty()) {
                if (dataFim.isEmpty() || horaFim.isEmpty()) return esclarecer();
                fim = instante(dataFim, horaFim);
                if (!fim.isAfter(inicio) || fim.isAfter(inicio.atZone(BRASILIA).plusYears(1).toInstant()))
                    return esclarecer();
            }
            return new Resposta(Situacao.PROPOSTA,
                "Confira o título, a data e o horário antes de salvar. Nenhum evento foi criado.",
                new Proposta(titulo, categoria, inicio, fim, local.isEmpty() ? null : local));
        } catch (RuntimeException ex) {
            // Respostas de modelo são dados não confiáveis. Não expor a resposta bruta.
            return esclarecer();
        }
    }

    private static String texto(JsonNode objeto, String chave) {
        return objeto.get(chave).asString().strip();
    }

    private static Instant instante(String data, String hora) {
        if (!data.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}") ||
                !hora.matches("[0-9]{2}:[0-9]{2}")) throw new IllegalArgumentException();
        LocalDateTime local = LocalDateTime.of(LocalDate.parse(data), LocalTime.parse(hora));
        var offsets = BRASILIA.getRules().getValidOffsets(local);
        if (offsets.size() != 1) throw new IllegalArgumentException();
        return local.toInstant(offsets.getFirst());
    }

    private static Resposta esclarecer() {
        return new Resposta(Situacao.PRECISA_ESCLARECER,
            "Informe o nome do evento, a data e o horário de início. "
                + "Se houver término, informe também o horário de término.", null);
    }
}
