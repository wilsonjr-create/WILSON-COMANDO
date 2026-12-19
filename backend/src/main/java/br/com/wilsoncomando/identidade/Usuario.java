package br.com.wilsoncomando.identidade;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "usuarios", schema = "wc")
public class Usuario {
    enum Perfil { COMANDANTE, COORDENACAO, SECRETARIA, MILITAR, PROFESSOR }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false, unique = true, length = 80)
    private String login;

    @Column(nullable = false, length = 120)
    private String nome;

    @Column(name = "senha_hash", nullable = false, length = 100)
    private String senhaHash;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private Perfil perfil;

    @Column(nullable = false)
    private boolean ativo;

    @Column(name = "criado_em", nullable = false, updatable = false)
    private Instant criadoEm;

    protected Usuario() {}

    Usuario(String login, String nome, String senhaHash, Perfil perfil) {
        this.login = login;
        this.nome = nome;
        this.senhaHash = senhaHash;
        this.perfil = perfil;
        this.ativo = true;
        this.criadoEm = Instant.now();
    }

    UUID getId() { return id; }
    String getLogin() { return login; }
    String getNome() { return nome; }
    String getSenhaHash() { return senhaHash; }
    Perfil getPerfil() { return perfil; }
    boolean isAtivo() { return ativo; }
}
