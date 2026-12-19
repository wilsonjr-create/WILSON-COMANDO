package br.com.wilsoncomando.pedagogico;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@Transactional
class PedagogicoSecurityIntegrationTests {
    private static final String API = "/api/v1/pedagogico";
    private static final String DADOS = """
        {"titulo":"Feira fictícia","categoria":"PROJETO","dataInicio":"2096-02-29",
         "dataFim":"2096-03-01","responsavel":"Coordenação"}
        """;
    @Autowired WebApplicationContext context;
    MockMvc mvc;

    @BeforeEach
    void preparar() {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
    }

    @Test
    void bloqueiaAcessoAnonimo() throws Exception {
        mvc.perform(get(API).param("ano", "2096")).andExpect(status().isUnauthorized());
        mvc.perform(get(API + "/resumo").param("ano", "2096")).andExpect(status().isUnauthorized());
        mvc.perform(post(API).with(csrf()).contentType("application/json").content(DADOS))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void bloqueiaPerfilNaoAutorizado() throws Exception {
        mvc.perform(get(API).param("ano", "2096").with(user("militar-teste").roles("MILITAR")))
            .andExpect(status().isForbidden());
        mvc.perform(post(API).with(user("militar-teste").roles("MILITAR")).with(csrf())
            .contentType("application/json").content(DADOS)).andExpect(status().isForbidden());
    }

    @Test
    void bloqueiaEscritasSemCsrf() throws Exception {
        mvc.perform(post(API).with(user("comandante-teste").roles("COMANDANTE"))
            .contentType("application/json").content(DADOS)).andExpect(status().isForbidden());
        mvc.perform(post(API + "/00000000-0000-0000-0000-000000000001/cancelar")
            .with(user("comandante-teste").roles("COMANDANTE"))
            .contentType("application/json").content("{\"versao\":0}")).andExpect(status().isForbidden());
    }

    @Test
    void permiteCadastrarConsultarEditarEConcluir() throws Exception {
        String url = mvc.perform(post(API).with(user("comandante-teste").roles("COMANDANTE")).with(csrf())
            .contentType("application/json").content(DADOS))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.situacao").value("PLANEJADA"))
            .andExpect(jsonPath("$.dataInicio").value("2096-02-29")).andExpect(jsonPath("$.versao").value(0))
            .andReturn().getResponse().getHeader("Location");
        assertNotNull(url);
        mvc.perform(get(url).with(user("comandante-teste").roles("COMANDANTE")))
            .andExpect(status().isOk()).andExpect(jsonPath("$.titulo").value("Feira fictícia"));
        mvc.perform(put(url).with(user("comandante-teste").roles("COMANDANTE")).with(csrf())
            .contentType("application/json").content("""
                {"titulo":"Feira revisada","categoria":"PROJETO","dataInicio":"2096-02-29",
                 "dataFim":"2096-03-02","versao":0}
                """))
            .andExpect(status().isOk()).andExpect(jsonPath("$.versao").value(1));
        mvc.perform(post(url + "/concluir").with(user("comandante-teste").roles("COMANDANTE")).with(csrf())
            .contentType("application/json").content("{\"versao\":1}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.situacao").value("CONCLUIDA"));
        mvc.perform(get(API).param("ano", "2096").param("mes", "2")
            .param("situacao", "CONCLUIDA").with(user("comandante-teste").roles("COMANDANTE")))
            .andExpect(status().isOk()).andExpect(jsonPath("$.atividades").isArray());
        mvc.perform(get(API + "/resumo").param("ano", "2096").with(user("comandante-teste").roles("COMANDANTE")))
            .andExpect(status().isOk()).andExpect(jsonPath("$.concluidas").isNumber());
    }

    @Test
    void rejeitaCategoriaOuDataInvalidas() throws Exception {
        mvc.perform(post(API).with(user("comandante-teste").roles("COMANDANTE")).with(csrf())
            .contentType("application/json").content(DADOS.replace("PROJETO", "INVALIDA")))
            .andExpect(status().isBadRequest());
        mvc.perform(post(API).with(user("comandante-teste").roles("COMANDANTE")).with(csrf())
            .contentType("application/json").content(DADOS.replace("2096-02-29", "2096-02-30")))
            .andExpect(status().isBadRequest());
    }

    @Test
    void rejeitaCamposObrigatoriosAusentes() throws Exception {
        mvc.perform(post(API).with(user("comandante-teste").roles("COMANDANTE")).with(csrf())
            .contentType("application/json").content("{\"titulo\":\" \"}"))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.campos").exists());
    }

    @Test
    void rejeitaFiltrosInvalidos() throws Exception {
        mvc.perform(get(API).with(user("comandante-teste").roles("COMANDANTE")))
            .andExpect(status().isBadRequest());
        mvc.perform(get(API).param("ano", "2096").param("mes", "13")
            .with(user("comandante-teste").roles("COMANDANTE"))).andExpect(status().isBadRequest());
        mvc.perform(get(API).param("ano", "2096").param("situacao", "INEXISTENTE")
            .with(user("comandante-teste").roles("COMANDANTE"))).andExpect(status().isBadRequest());
    }

    @Test
    void conflitoDeVersaoECancelamentoPelaApi() throws Exception {
        String url = mvc.perform(post(API).with(user("comandante-teste").roles("COMANDANTE")).with(csrf())
            .contentType("application/json").content(DADOS))
            .andExpect(status().isCreated()).andReturn().getResponse().getHeader("Location");
        assertNotNull(url);
        mvc.perform(post(url + "/cancelar").with(user("comandante-teste").roles("COMANDANTE")).with(csrf())
            .contentType("application/json").content("{\"versao\":12}")).andExpect(status().isConflict());
        mvc.perform(post(url + "/cancelar").with(user("comandante-teste").roles("COMANDANTE")).with(csrf())
            .contentType("application/json").content("{\"versao\":0}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.situacao").value("CANCELADA"));
    }
}
