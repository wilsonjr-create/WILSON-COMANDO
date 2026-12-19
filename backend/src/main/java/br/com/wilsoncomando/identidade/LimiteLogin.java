package br.com.wilsoncomando.identidade;

import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.function.LongSupplier;

/**
 * Janela móvel em memória, para uma instância local. Uma vaga é reservada ANTES
 * do BCrypt, inclusive para pedidos concorrentes. Não conhece senhas nem IPs.
 */
final class LimiteLogin {
    private static final int POR_CONTA = 5;
    private static final int GLOBAL = 30;
    private static final int CONCORRENTES = 2;
    private static final long JANELA_MS = 60_000L;
    private final LongSupplier agora;
    private final Map<String, Bucket> contas = new HashMap<>();
    private final Bucket global = new Bucket();
    private int ativos;
    private boolean ocupacaoRegistrada;

    LimiteLogin() { this(() -> TimeUnit.NANOSECONDS.toMillis(System.nanoTime())); }
    LimiteLogin(LongSupplier agora) { this.agora = agora; }

    static String chave(String login) {
        // Evita unicidade artificial por variação de capitalização/espaços.
        if (login == null || login.length() > 80) return "";
        String n = login.strip().toLowerCase(Locale.ROOT);
        return n.matches("[a-z0-9._-]{3,80}") ? n : "";
    }
    private static final class Bucket {
        final ArrayDeque<Long> instantes = new ArrayDeque<>();
        boolean bloqueioRegistrado;
        void limpar(long agora, int limite) {
            while (!instantes.isEmpty() && agora - instantes.getFirst() >= JANELA_MS) instantes.removeFirst();
            if (instantes.size() < limite) bloqueioRegistrado = false;
        }
        int esperar(long agora) {
            return (int) Math.max(1, (JANELA_MS - (agora - instantes.getFirst()) + 999) / 1000);
        }
    }

    // O ticket nunca é retornado pela API nem persistido.
    record Permissao(boolean admitida, int esperaSegundos, boolean registrarBloqueio, String chave) {}

    synchronized Permissao admitir(String login) {
        long now = agora.getAsLong();
        global.limpar(now, GLOBAL);
        contas.entrySet().removeIf(e -> {
            e.getValue().limpar(now, POR_CONTA);
            return e.getValue().instantes.isEmpty();
        });
        if (global.instantes.size() >= GLOBAL) return negar(global, now);
        String chave = chave(login);
        Bucket conta = contas.get(chave);
        if (conta != null && conta.instantes.size() >= POR_CONTA) return negar(conta, now);
        if (ativos >= CONCORRENTES) {
            boolean registrar = !ocupacaoRegistrada;
            ocupacaoRegistrada = true;
            return new Permissao(false, 1, registrar, null);
        }
        if (conta == null) {
            conta = new Bucket();
            contas.put(chave, conta);
        }
        conta.instantes.addLast(now);
        global.instantes.addLast(now);
        ativos++;
        return new Permissao(true, 0, false, chave);
    }

    private static Permissao negar(Bucket b, long now) {
        boolean registrar = !b.bloqueioRegistrado;
        b.bloqueioRegistrado = true;
        // Bloqueios não estendem a janela; a conta não fica bloqueada indefinidamente
        // por chamadas rejeitadas.
        return new Permissao(false, b.esperar(now), registrar, null);
    }

    synchronized void finalizar(Permissao permissao, boolean sucesso) {
        if (!permissao.admitida()) return;
        if (ativos <= 0) throw new IllegalStateException("Sem tentativa ativa.");
        ativos--;
        if (ativos < CONCORRENTES) ocupacaoRegistrada = false;
        if (sucesso) contas.remove(permissao.chave());
        // O orçamento global permanece válido mesmo depois de logins bem-sucedidos.
    }
}
