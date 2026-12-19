package br.com.wilsoncomando.agenda;

import jakarta.persistence.*;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

@Entity
@Table(name = "eventos", schema = "wc")
public class Evento {
    public enum Categoria { EVENTO, PEDAGOGICA, DISCIPLINAR, PROFESSORES }
    public enum Situacao { AGENDADO, CONCLUIDO, CANCELADO }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;
    @Column(nullable = false, length = 160)
    private String titulo;
    @Column(columnDefinition = "text")
    private String descricao;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 32)
    private Categoria categoria;
    @Column(nullable = false)
    private Instant inicio;
    private Instant fim;
    @Column(length = 160)
    private String local;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Situacao situacao;
    @Column(name = "criado_em", nullable = false, updatable = false)
    private Instant criadoEm;
    @Column(name = "atualizado_em", nullable = false)
    private Instant atualizadoEm;
    @Version
    @Column(nullable = false)
    private long versao;

    protected Evento() {}

    Evento(EventoRequest request) {
        situacao = Situacao.AGENDADO;
        criadoEm = agora();
        atualizar(request);
    }

    void atualizar(EventoRequest request) {
        titulo = request.titulo().strip();
        descricao = normalizar(request.descricao());
        categoria = request.categoria();
        inicio = request.inicio();
        fim = request.fim();
        local = normalizar(request.local());
        atualizadoEm = agora();
    }

    void cancelar() {
        situacao = Situacao.CANCELADO;
        atualizadoEm = agora();
    }

    private static String normalizar(String valor) {
        return valor == null || valor.isBlank() ? null : valor.strip();
    }
    private static Instant agora() {
        return Instant.now().truncatedTo(ChronoUnit.MICROS);
    }

    public UUID getId() { return id; }
    public String getTitulo() { return titulo; }
    public String getDescricao() { return descricao; }
    public Categoria getCategoria() { return categoria; }
    public Instant getInicio() { return inicio; }
    public Instant getFim() { return fim; }
    public String getLocal() { return local; }
    public Situacao getSituacao() { return situacao; }
    public Instant getCriadoEm() { return criadoEm; }
    public Instant getAtualizadoEm() { return atualizadoEm; }
    public long getVersao() { return versao; }
}
