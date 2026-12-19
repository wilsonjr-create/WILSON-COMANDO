package br.com.wilsoncomando.escalas;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@Transactional
class EscalaSecurityIntegrationTests {
    @Autowired WebApplicationContext context;
    MockMvc mvc;

    @BeforeEach
    void preparar() {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
    }

    @Test
    void bloqueiaConsultaAnonima() throws Exception {
        mvc.perform(get("/api/v1/militares")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/escalas/hoje")).andExpect(status().isUnauthorized());
    }

    @Test
    void bloqueiaPerfilNaoAutorizado() throws Exception {
        mvc.perform(get("/api/v1/escalas/hoje").with(user("militar-teste").roles("MILITAR")))
            .andExpect(status().isForbidden());
    }

    @Test
    void bloqueiaCadastroSemCsrf() throws Exception {
        mvc.perform(post("/api/v1/militares").with(user("comandante-teste").roles("COMANDANTE"))
            .contentType("application/json").content("{\"nome\":\"Teste\",\"postoGraduacao\":\"Sargento\"}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void permiteCadastroEConsultaComandante() throws Exception {
        mvc.perform(post("/api/v1/militares").with(user("comandante-teste").roles("COMANDANTE")).with(csrf())
            .contentType("application/json").content("{\"nome\":\"Militar fictício\",\"postoGraduacao\":\"Sargento\"}"))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.ativo").value(true));
        mvc.perform(get("/api/v1/militares").with(user("comandante-teste").roles("COMANDANTE")))
            .andExpect(status().isOk()).andExpect(jsonPath("$.militares").isArray());
        mvc.perform(get("/api/v1/escalas/hoje").with(user("comandante-teste").roles("COMANDANTE")))
            .andExpect(status().isOk()).andExpect(jsonPath("$.militaresEmServico").isNumber());
    }

    @Test
    void rejeitaCadastroSemNome() throws Exception {
        mvc.perform(post("/api/v1/militares").with(user("comandante-teste").roles("COMANDANTE")).with(csrf())
            .contentType("application/json").content("{\"nome\":\" \",\"postoGraduacao\":\"Sargento\"}"))
            .andExpect(status().isBadRequest());
    }
}
