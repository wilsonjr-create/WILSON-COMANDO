package br.com.wilsoncomando.identidade;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@Transactional
class AutenticacaoIntegrationTests {
    @Autowired WebApplicationContext context;
    @Autowired UsuarioRepository repository;
    @Autowired PasswordEncoder encoder;
    private MockMvc mvc;
    private String login;
    private String senha;

    @BeforeEach
    void preparar() {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        login = "teste-" + UUID.randomUUID();
        senha = UUID.randomUUID().toString();
    }

    @Test
    void senhaArmazenadaComoHash() {
        String hash = encoder.encode(senha);
        repository.saveAndFlush(new Usuario(login, "Teste", hash, Usuario.Perfil.COMANDANTE));
        Usuario usuario = repository.findByLogin(login).orElseThrow();
        assertNotEquals(senha, usuario.getSenhaHash());
        assertTrue(encoder.matches(senha, usuario.getSenhaHash()));
    }

    @Test
    void permiteObterCsrfAntesDoLogin() throws Exception {
        String body = mvc.perform(get("/api/v1/auth/csrf"))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertTrue(body.contains("headerName"));
        assertTrue(body.contains("token"));
    }

    @Test
    void loginComandanteSessaoAgendaELogout() throws Exception {
        repository.saveAndFlush(new Usuario(login, "Comandante de teste",
            encoder.encode(senha), Usuario.Perfil.COMANDANTE));

        MvcResult result = mvc.perform(post("/api/v1/auth/login")
                .with(csrf()).param("username", login).param("password", senha))
            .andExpect(status().isNoContent()).andReturn();

        MockHttpSession session = (MockHttpSession) result.getRequest().getSession(false);
        assertNotNull(session);

        mvc.perform(get("/api/v1/auth/me").session(session))
            .andExpect(status().isOk());
        mvc.perform(get("/api/v1/eventos/alertas").session(session))
            .andExpect(status().isOk());
        mvc.perform(post("/api/v1/auth/logout").session(session).with(csrf()))
            .andExpect(status().isNoContent());
        assertTrue(session.isInvalid());
    }

    @Test
    void rejeitaSenhaIncorreta() throws Exception {
        repository.saveAndFlush(new Usuario(login, "Teste",
            encoder.encode(senha), Usuario.Perfil.COMANDANTE));
        mvc.perform(post("/api/v1/auth/login").with(csrf())
                .param("username", login).param("password", "senha-incorreta"))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void rejeitaSenhaMaiorQueLimiteDoBCrypt() throws Exception {
        mvc.perform(post("/api/v1/auth/login").with(csrf())
                .param("username", login).param("password", "a".repeat(73)))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void rejeitaLoginSemCsrf() throws Exception {
        mvc.perform(post("/api/v1/auth/login")
                .param("username", login).param("password", senha))
            .andExpect(status().isForbidden());
    }

    @Test
    void restringeAgendaParaPerfilNaoAutorizado() throws Exception {
        mvc.perform(get("/api/v1/eventos/alertas")
                .with(user("militar-teste").roles("MILITAR")))
            .andExpect(status().isForbidden());
    }

    @Test
    void bloqueiaAlteracaoAutenticadaSemCsrf() throws Exception {
        mvc.perform(post("/api/v1/eventos")
                .with(user("comandante-teste").roles("COMANDANTE"))
                .contentType("application/json").content("{}"))
            .andExpect(status().isForbidden());
    }
}
