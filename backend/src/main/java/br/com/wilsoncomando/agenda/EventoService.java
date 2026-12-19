package br.com.wilsoncomando.agenda;

import br.com.wilsoncomando.auditoria.AuditoriaContexto;
import org.springframework.jdbc.core.JdbcTemplate;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.server.ResponseStatusException;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

@Service
@Validated
@Transactional(readOnly = true)
public class EventoService {
    private final EventoRepository repository;

    private final JdbcTemplate jdbc;

    public EventoService(EventoRepository repository, JdbcTemplate jdbc) {
        this.repository = repository;
        this.jdbc = jdbc;
    }

    @Transactional
    public EventoResponse criar(@NotNull @Valid EventoRequest request) {
        validarPeriodo(request);
        if (request.versao() != null) {
            throw erro(HttpStatus.BAD_REQUEST, "Não informe a versão para um novo evento.");
        }
        AuditoriaContexto.definirDaSessao(jdbc);
        return EventoResponse.de(repository.saveAndFlush(new Evento(request)));
    }

    public EventoResponse buscar(UUID id) {
        return EventoResponse.de(encontrar(id));
    }

    public EventoPagina listar(Instant de, Instant ate, int pagina, int tamanho) {
        if (de == null || ate == null || !ate.isAfter(de)
                || Duration.between(de, ate).compareTo(Duration.ofDays(367)) > 0) {
            throw erro(HttpStatus.BAD_REQUEST, "Informe um intervalo válido de até 367 dias.");
        }
        return EventoPagina.de(repository.findByInicioGreaterThanEqualAndInicioLessThan(
            de, ate, paginacao(pagina, tamanho)
        ));
    }

    public EventoPagina alertas(int pagina, int tamanho) {
        Instant agora = Instant.now();
        return EventoPagina.de(repository.findBySituacaoAndInicioGreaterThanEqualAndInicioLessThanEqual(
            Evento.Situacao.AGENDADO, agora, agora.plus(Duration.ofHours(48)),
            paginacao(pagina, tamanho)
        ));
    }

    @Transactional
    public EventoResponse atualizar(UUID id, @NotNull @Valid EventoRequest request) {
        validarPeriodo(request);
        Evento evento = encontrar(id);
        verificarVersao(evento, request.versao());
        verificarAgendado(evento);
        evento.atualizar(request);
        AuditoriaContexto.definirDaSessao(jdbc);
        return EventoResponse.de(repository.saveAndFlush(evento));
    }

    @Transactional
    public EventoResponse cancelar(UUID id, long versao) {
        Evento evento = encontrar(id);
        verificarVersao(evento, versao);
        if (evento.getSituacao() == Evento.Situacao.CANCELADO) {
            return EventoResponse.de(evento);
        }
        verificarAgendado(evento);
        evento.cancelar();
        AuditoriaContexto.definirDaSessao(jdbc);
        return EventoResponse.de(repository.saveAndFlush(evento));
    }

    private Evento encontrar(UUID id) {
        return repository.findById(id).orElseThrow(
            () -> erro(HttpStatus.NOT_FOUND, "Evento não encontrado.")
        );
    }

    private static PageRequest paginacao(int pagina, int tamanho) {
        if (pagina < 0 || tamanho < 1 || tamanho > 100) {
            throw erro(HttpStatus.BAD_REQUEST, "A página deve ser positiva ou zero e o tamanho entre 1 e 100.");
        }
        return PageRequest.of(pagina, tamanho,
            Sort.by(Sort.Order.asc("inicio"), Sort.Order.asc("id")));
    }

    private static void validarPeriodo(EventoRequest request) {
        if (request.fim() != null && !request.fim().isAfter(request.inicio())) {
            throw erro(HttpStatus.BAD_REQUEST, "O término deve ser posterior ao início.");
        }
    }

    private static void verificarVersao(Evento evento, Long versao) {
        if (versao == null || versao < 0) {
            throw erro(HttpStatus.BAD_REQUEST, "Informe a versão atual do evento.");
        }
        if (evento.getVersao() != versao) {
            throw erro(HttpStatus.CONFLICT, "O evento foi alterado. Atualize a página e tente novamente.");
        }
    }

    private static void verificarAgendado(Evento evento) {
        if (evento.getSituacao() != Evento.Situacao.AGENDADO) {
            throw erro(HttpStatus.CONFLICT, "Somente eventos agendados podem ser alterados.");
        }
    }

    private static ResponseStatusException erro(HttpStatus status, String mensagem) {
        return new ResponseStatusException(status, mensagem);
    }
}
