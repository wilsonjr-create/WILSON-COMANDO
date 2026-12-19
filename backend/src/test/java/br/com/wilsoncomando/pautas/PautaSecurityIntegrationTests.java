package br.com.wilsoncomando.pautas;

import br.com.wilsoncomando.agenda.Evento;
import br.com.wilsoncomando.agenda.EventoRequest;
import br.com.wilsoncomando.agenda.EventoResponse;
import br.com.wilsoncomando.agenda.EventoService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;
import java.time.Instant;
import java.util.UUID;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@Transactional
class PautaSecurityIntegrationTests {
    @Autowired WebApplicationContext context;
    @Autowired EventoService eventos;
    MockMvc mvc;

    @BeforeEach
    void preparar() {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
    }

    @Test
    void bloqueiaAnonimo() throws Exception {
        mvc.perform(get("/api/v1/pautas")).andExpect(status().isUnauthorized());
    }

    @Test
    void bloqueiaPerfilMilitar() throws Exception {
        mvc.perform(get("/api/v1/pautas").with(user("militar-teste").roles("MILITAR")))
            .andExpect(status().isForbidden());
    }

    @Test
    void bloqueiaEscritaSemCsrf() throws Exception {
        mvc.perform(post("/api/v1/pautas/" + UUID.randomUUID())
                .with(user("comandante-teste").roles("COMANDANTE"))
                .contentType("application/json").content("{\"pauta\":\"Teste\"}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void criaEConsultaComComandante() throws Exception {
        EventoResponse evento = eventos.criar(new EventoRequest("Reunião teste HTTP", null,
            Evento.Categoria.DISCIPLINAR, Instant.now().plusSeconds(86400), null, "Comando", null));
        String url = "/api/v1/pautas/" + evento.id();

        mvc.perform(post(url).with(user("comandante-teste").roles("COMANDANTE")).with(csrf())
                .contentType("application/json").content("{\"pauta\":\"Primeiro tópico\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.eventoId").value(evento.id().toString()))
            .andExpect(jsonPath("$.situacao").value("RASCUNHO"));

        mvc.perform(get(url).with(user("comandante-teste").roles("COMANDANTE")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.pauta").value("Primeiro tópico"));
    }

    @Test
    void rejeitaPautaVazia() throws Exception {
        mvc.perform(post("/api/v1/pautas/" + UUID.randomUUID())
                .with(user("comandante-teste").roles("COMANDANTE")).with(csrf())
                .contentType("application/json").content("{\"pauta\":\" \"}"))
            .andExpect(status().isBadRequest());
    }
}
