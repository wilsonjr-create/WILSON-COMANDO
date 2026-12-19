package br.com.wilsoncomando.auditoria;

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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
class AuditoriaSecurityTests {
    static final String API = "/api/v1/auditoria";
    @Autowired WebApplicationContext context;
    MockMvc mvc;

    @BeforeEach void preparar() {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
    }
    @Test void anonimoBloqueado() throws Exception {
        mvc.perform(get(API)).andExpect(status().isUnauthorized());
    }
    @Test void militarBloqueado() throws Exception {
        mvc.perform(get(API).with(user("militar").roles("MILITAR"))).andExpect(status().isForbidden());
    }
    @Test void comandantePodeConsultarSemCache() throws Exception {
        mvc.perform(get(API).with(user("comandante").roles("COMANDANTE")))
            .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"));
    }
    @Test void naoExisteEscrita() throws Exception {
        mvc.perform(post(API).with(user("comandante").roles("COMANDANTE")).with(csrf()))
            .andExpect(status().isForbidden());
        mvc.perform(delete(API).with(user("comandante").roles("COMANDANTE")).with(csrf()))
            .andExpect(status().isForbidden());
    }
    @Test void consultaInvalida() throws Exception {
        mvc.perform(get(API).param("modulo", "x").with(user("comandante").roles("COMANDANTE")))
            .andExpect(status().isBadRequest());
        mvc.perform(get(API).param("tamanho", "999").with(user("comandante").roles("COMANDANTE")))
            .andExpect(status().isBadRequest());
    }
}
