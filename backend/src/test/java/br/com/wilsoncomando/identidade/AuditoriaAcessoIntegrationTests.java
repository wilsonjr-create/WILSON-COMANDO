package br.com.wilsoncomando.identidade;

import br.com.wilsoncomando.auditoria.AuditoriaAcessoService;
import br.com.wilsoncomando.auditoria.AuditoriaAcessoService.Tipo;
import java.util.UUID;
import java.util.List;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@Transactional
class AuditoriaAcessoIntegrationTests {
    private static final String LOGIN="/api/v1/auth/login";
    private static final String API="/api/v1/auditoria/acessos";
    @Autowired WebApplicationContext context;
    @Autowired UsuarioRepository usuarios;
    @Autowired PasswordEncoder encoder;
    @Autowired JdbcTemplate jdbc;
    @Autowired AuditoriaAcessoService service;
    MockMvc mvc;
    String login;
    String senha;

    @BeforeEach void preparar() {
        mvc=MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        login="teste-"+UUID.randomUUID(); senha=UUID.randomUUID().toString();
    }
    private long count(Tipo tipo) {
        return jdbc.queryForObject("SELECT count(*) FROM wc.auditoria_acessos WHERE tipo = ?", Long.class, tipo.name());
    }

    @Test void loginELogoutRegistramAutorERotacionamSessao() throws Exception {
        usuarios.saveAndFlush(new Usuario(login,"Usuário fictício",encoder.encode(senha),Usuario.Perfil.COMANDANTE));
        MockHttpSession pre = new MockHttpSession();
        String antigo=pre.getId();
        var result=mvc.perform(post(LOGIN).session(pre).with(csrf()).with(request -> { request.setRequestedSessionId(antigo); request.setRequestedSessionIdValid(true); request.setRequestedSessionIdFromCookie(true); return request; }).param("username",login).param("password",senha))
            .andExpect(status().isNoContent()).andReturn();
        MockHttpSession sessao=(MockHttpSession)result.getRequest().getSession(false);
        assertNotNull(sessao);assertNotEquals(antigo,sessao.getId());
        mvc.perform(get("/api/v1/auth/me").session(sessao)).andExpect(status().isOk());
        mvc.perform(post("/api/v1/auth/logout").session(sessao).with(csrf())).andExpect(status().isNoContent());
        assertTrue(sessao.isInvalid());
        var tipos=jdbc.queryForList("SELECT tipo FROM wc.auditoria_acessos WHERE ator=? ORDER BY id",String.class,login);
        assertEquals(List.of("LOGIN_SUCESSO","LOGOUT"),tipos);
    }

    @Test void senhaIncorretaRegistraFalhaSemUsuarioDigitado() throws Exception {
        long antes=count(Tipo.LOGIN_FALHA);
        mvc.perform(post(LOGIN).with(csrf()).param("username",login).param("password","ficticia"))
            .andExpect(status().isUnauthorized());
        assertEquals(antes+1,count(Tipo.LOGIN_FALHA));
        assertNull(service.listar(Tipo.LOGIN_FALHA,null,1).registros().getFirst().ator());
    }

    @Test void credencialMalformadaAuditada() throws Exception {
        long antes=count(Tipo.LOGIN_FALHA);
        mvc.perform(post(LOGIN).with(csrf()).param("username",login).param("password","a".repeat(73)))
            .andExpect(status().isUnauthorized());
        assertEquals(antes+1,count(Tipo.LOGIN_FALHA));
    }

    @Test void semCsrfNaoConsomeTentativaNemCriaAuditoria() throws Exception {
        long antes=count(Tipo.LOGIN_FALHA);
        for (int i=0;i<6;i++) mvc.perform(post(LOGIN).param("username",login).param("password",senha))
            .andExpect(status().isForbidden());
        assertEquals(antes,count(Tipo.LOGIN_FALHA));
        mvc.perform(post(LOGIN).with(csrf()).param("username",login).param("password","a".repeat(73)))
            .andExpect(status().isUnauthorized());
        assertEquals(antes+1,count(Tipo.LOGIN_FALHA));
    }

    @Test void bloqueioTemporario429SemDuplicarLogBloqueado() throws Exception {
        long falhas=count(Tipo.LOGIN_FALHA), bloqueios=count(Tipo.LOGIN_LIMITADO);
        // Credenciais inválidas e fictícias, evita BCrypt e não toca em contas reais.
        for(int i=0;i<5;i++) mvc.perform(post(LOGIN).with(csrf()).param("username",login).param("password","a".repeat(73)))
            .andExpect(status().isUnauthorized());
        for(int i=0;i<2;i++) mvc.perform(post(LOGIN).with(csrf()).param("username",login).param("password",senha))
            .andExpect(status().isTooManyRequests()).andExpect(header().exists("Retry-After"));
        assertEquals(falhas+5,count(Tipo.LOGIN_FALHA));
        assertEquals(bloqueios+1,count(Tipo.LOGIN_LIMITADO));
    }

    @Test void parametrosDuplicadosNaoAutenticam() throws Exception {
        long antes=count(Tipo.LOGIN_FALHA);
        mvc.perform(post(LOGIN).with(csrf()).param("username",login).param("password",senha,"duplicada"))
            .andExpect(status().isUnauthorized());
        assertEquals(antes+1,count(Tipo.LOGIN_FALHA));
    }

    @Test void consultaExigeComandanteEnaoTemEscrita() throws Exception {
        mvc.perform(get(API)).andExpect(status().isUnauthorized());
        mvc.perform(get(API).with(user("militar").roles("MILITAR"))).andExpect(status().isForbidden());
        mvc.perform(get(API).with(user(login).roles("COMANDANTE"))).andExpect(status().isOk())
            .andExpect(header().string("Cache-Control","no-store"));
        mvc.perform(post(API).with(user(login).roles("COMANDANTE")).with(csrf())).andExpect(status().isForbidden());
    }

    @Test void consultaPaginadaSemRepeticao() {
        service.registrar(Tipo.LOGIN_FALHA,login); service.registrar(Tipo.LOGIN_FALHA,login);
        var p=service.listar(Tipo.LOGIN_FALHA,null,1);
        assertNotNull(p.proximoAntesDe());
        var q=service.listar(Tipo.LOGIN_FALHA,Long.parseLong(p.proximoAntesDe()),1);
        assertNotEquals(p.registros().getFirst().id(),q.registros().getFirst().id());
        assertNull(p.registros().getFirst().ator());
    }

    @Test void permissoesDoLogApenasLeituraEFuncaoRestrita() {
        assertTrue(Boolean.TRUE.equals(jdbc.queryForObject("SELECT has_table_privilege('wc_app','wc.auditoria_acessos','SELECT')",Boolean.class)));
        for(String privilege:List.of("INSERT","UPDATE","DELETE","TRUNCATE","TRIGGER"))
            assertFalse(Boolean.TRUE.equals(jdbc.queryForObject("SELECT has_table_privilege('wc_app','wc.auditoria_acessos',?)",Boolean.class,privilege)),privilege);
        assertTrue(Boolean.TRUE.equals(jdbc.queryForObject("SELECT has_function_privilege('wc_app','wc.registrar_auditoria_acesso(text,text)','EXECUTE')",Boolean.class)));
    }
}
