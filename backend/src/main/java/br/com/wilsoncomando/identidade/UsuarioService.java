package br.com.wilsoncomando.identidade;

import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

@Service
@Transactional(readOnly = true)
public class UsuarioService {
    private final UsuarioRepository repository;
    private final PasswordEncoder encoder;

    UsuarioService(UsuarioRepository repository, PasswordEncoder encoder) {
        this.repository = repository;
        this.encoder = encoder;
    }

    public UserDetails carregar(String login) {
        Usuario usuario = encontrar(login);
        return User.withUsername(usuario.getLogin())
            .password(usuario.getSenhaHash())
            .roles(usuario.getPerfil().name())
            .disabled(!usuario.isAtivo())
            .build();
    }

    public PerfilResponse perfil(String login) {
        Usuario usuario = encontrar(login);
        if (!usuario.isAtivo()) {
            throw new UsernameNotFoundException("Usuário indisponível.");
        }
        return new PerfilResponse(usuario.getLogin(), usuario.getNome(), usuario.getPerfil().name());
    }

    // A primeira conta só é criada por uma operação local explícita.
    // Não existe endpoint público de cadastro ou redefinição de senha.
    @Transactional
    public boolean provisionarPrimeiroComandante(String login, String nome, String senha) {
        if (repository.existsByPerfil(Usuario.Perfil.COMANDANTE)) {
            return false;
        }

        String normalizado = normalizar(login);
        if (!normalizado.matches("[a-z0-9._-]{3,80}")) {
            throw new IllegalArgumentException("Login inválido: use de 3 a 80 letras minúsculas, números, pontos, hífens ou sublinhados.");
        }
        if (nome == null || nome.isBlank() || nome.strip().length() > 120) {
            throw new IllegalArgumentException("Nome de usuário inválido.");
        }
        if (senha == null || senha.length() < 12 || senha.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new IllegalArgumentException("A senha precisa ter pelo menos 12 caracteres e no máximo 72 bytes em UTF-8.");
        }

        repository.saveAndFlush(new Usuario(
            normalizado, nome.strip(), encoder.encode(senha), Usuario.Perfil.COMANDANTE
        ));
        return true;
    }

    private Usuario encontrar(String login) {
        return repository.findByLogin(normalizar(login))
            .orElseThrow(() -> new UsernameNotFoundException("Usuário indisponível."));
    }

    private static String normalizar(String login) {
        return login == null ? "" : login.strip().toLowerCase(Locale.ROOT);
    }

    public record PerfilResponse(String login, String nome, String perfil) {}
}
