package br.com.wilsoncomando.assistente;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = "WC_ASSISTENTE_ENABLED=false")
class AssistenteSecurityIntegrationTests {
    private static final String API = "/api/v1/assistente/proposta-evento";
    private static final String PEDIDO = "{\"mensagem\":\"Marque uma reunião amanhã às 9h\"}";
    @Autowired WebApplicationContext context;
    MockMvc mvc;

    @BeforeEach void preparar() {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
    }

    @Test void anonimo() throws Exception {
        mvc.perform(post(API).with(csrf()).contentType("application/json").content(PEDIDO))
            .andExpect(status().isUnauthorized());
    }
    @Test void militarSemPermissao() throws Exception {
        mvc.perform(post(API).with(csrf()).with(user("militar").roles("MILITAR"))
            .contentType("application/json").content(PEDIDO)).andExpect(status().isForbidden());
    }
    @Test void semCsrf() throws Exception {
        mvc.perform(post(API).with(user("comandante").roles("COMANDANTE"))
            .contentType("application/json").content(PEDIDO)).andExpect(status().isForbidden());
    }
    @Test void desabilitada() throws Exception {
        mvc.perform(post(API).with(csrf()).with(user("comandante").roles("COMANDANTE"))
            .contentType("application/json").content(PEDIDO))
            .andExpect(status().isServiceUnavailable())
            .andExpect(header().string("Cache-Control", "no-store"));
    }
    @Test void vazio() throws Exception {
        mvc.perform(post(API).with(csrf()).with(user("comandante").roles("COMANDANTE"))
            .contentType("application/json").content("{\"mensagem\":\" \"}"))
            .andExpect(status().isBadRequest());
    }
    @Test void longo() throws Exception {
        mvc.perform(post(API).with(csrf()).with(user("comandante").roles("COMANDANTE"))
            .contentType("application/json").content("{\"mensagem\":\"" + "x".repeat(601) + "\"}"))
            .andExpect(status().isBadRequest());
    }
    @Test void rotasNaoAutorizadas() throws Exception {
        mvc.perform(post("/api/v1/assistente/executar").with(csrf()).with(user("comandante").roles("COMANDANTE"))
            .contentType("application/json").content(PEDIDO)).andExpect(status().isForbidden());
    }
}
