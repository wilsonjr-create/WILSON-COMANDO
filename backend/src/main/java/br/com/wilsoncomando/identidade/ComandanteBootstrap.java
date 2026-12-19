package br.com.wilsoncomando.identidade;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

@Component
class ComandanteBootstrap implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(ComandanteBootstrap.class);
    private final UsuarioService usuarios;
    private final Environment environment;

    ComandanteBootstrap(UsuarioService usuarios, Environment environment) {
        this.usuarios = usuarios;
        this.environment = environment;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (!"true".equalsIgnoreCase(environment.getProperty("WC_BOOTSTRAP_ENABLED", "false"))) {
            return;
        }
        String login = environment.getProperty("WC_BOOTSTRAP_LOGIN");
        String nome = environment.getProperty("WC_BOOTSTRAP_NOME", "Comandante");
        String senha = environment.getProperty("WC_BOOTSTRAP_PASSWORD");

        if (login == null || senha == null) {
            throw new IllegalStateException("O provisionamento requer login e senha.");
        }

        boolean criado = usuarios.provisionarPrimeiroComandante(login, nome, senha);
        if (criado) {
            log.info("Primeira conta do comandante criada com sucesso.");
        } else {
            log.info("Já existe uma conta de comandante. Nenhuma credencial foi alterada.");
        }
    }
}
