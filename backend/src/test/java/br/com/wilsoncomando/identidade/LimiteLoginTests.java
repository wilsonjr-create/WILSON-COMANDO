package br.com.wilsoncomando.identidade;

import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class LimiteLoginTests {
    AtomicLong clock;
    LimiteLogin limite;
    @BeforeEach void preparar() {
        clock = new AtomicLong(0);
        limite = new LimiteLogin(clock::get);
    }
    private void tentativa(String login, boolean sucesso) {
        var p = limite.admitir(login);
        assertTrue(p.admitida());
        limite.finalizar(p, sucesso);
    }
    @Test void cincoTentativasSextaBloqueada() {
        for (int i=0;i<5;i++) tentativa("comandante", false);
        var p=limite.admitir("comandante");
        assertFalse(p.admitida()); assertEquals(60,p.esperaSegundos()); assertTrue(p.registrarBloqueio());
    }
    @Test void bloqueioNaoEstendePrazo() {
        for (int i=0;i<5;i++) tentativa("comandante", false);
        assertFalse(limite.admitir("comandante").admitida());
        clock.set(59_000);
        var repetida=limite.admitir("comandante");
        assertFalse(repetida.admitida()); assertEquals(1,repetida.esperaSegundos());
        assertFalse(repetida.registrarBloqueio());
        clock.set(60_000); tentativa("comandante", false);
    }
    @Test void normalizaCapitalizacaoEEspacos() {
        for(int i=0;i<5;i++) tentativa(" COMANDANTE ",false);
        assertFalse(limite.admitir("comandante").admitida());
    }
    @Test void usuarioDiferenteNaoHerdabloqueio() {
        for(int i=0;i<5;i++) tentativa("comandante",false);
        tentativa("outro-usuario",true);
    }
    @Test void sucessoZeraOrcamentoIndividual() {
        for(int i=0;i<4;i++) tentativa("comandante",false);
        tentativa("comandante",true);
        for(int i=0;i<5;i++) tentativa("comandante",false);
        assertFalse(limite.admitir("comandante").admitida());
    }
    @Test void limiteGlobalMesmoComLoginsDiferentes() {
        for(int i=0;i<30;i++) tentativa("usuario-"+i,true);
        var negada=limite.admitir("novo-usuario");
        assertFalse(negada.admitida()); assertEquals(60,negada.esperaSegundos()); assertTrue(negada.registrarBloqueio());
        assertFalse(limite.admitir("outro-usuario").registrarBloqueio());
        clock.set(60_000); tentativa("novo-usuario",true);
    }
    @Test void duasTentativasConcorrentesNoMaximo() {
        var a=limite.admitir("usuario-a"); var b=limite.admitir("usuario-b");
        assertTrue(a.admitida()); assertTrue(b.admitida());
        var c=limite.admitir("usuario-c");
        assertFalse(c.admitida()); assertEquals(1,c.esperaSegundos());
        assertTrue(c.registrarBloqueio());
        assertFalse(limite.admitir("usuario-c").registrarBloqueio());
        limite.finalizar(a,false);
        tentativa("usuario-c",false);
        limite.finalizar(b,false);
    }
    @Test void nomesInvalidosCompartilhamOrcamentoLimitado() {
        for(int i=0;i<5;i++) tentativa("!" + i,false);
        assertFalse(limite.admitir(null).admitida());
        assertEquals("",LimiteLogin.chave("a".repeat(81)));
    }
    @Test void reservaContaMesmoAntesDoResultado() {
        for(int i=0;i<4;i++) tentativa("comandante",false);
        var p=limite.admitir("comandante"); assertTrue(p.admitida());
        assertFalse(limite.admitir("comandante").admitida());
        limite.finalizar(p,false);
    }
}
