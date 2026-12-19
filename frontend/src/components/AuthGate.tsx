'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Image from 'next/image';
import FlameBackground from './FlameBackground';
import Dashboard from './Dashboard';
import './auth.css';
import { AuthError, entrar, perfilAtual, sair, type Perfil } from '../lib/auth';

type Screen = 'checking' | 'login' | 'dashboard' | 'unavailable' | 'forbidden';

export default function AuthGate() {
  const [screen, setScreen] = useState<Screen>('checking');
  const [profile, setProfile] = useState<Perfil | null>(null);
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [retry, setRetry] = useState(0);
  const loginInput = useRef<HTMLInputElement>(null);

  function applyProfile(value: Perfil | null) {
    setProfile(value);
    setScreen(value ? value.perfil === 'COMANDANTE' ? 'dashboard' : 'forbidden' : 'login');
  }

  useEffect(() => {
    const controller = new AbortController();
    perfilAtual(controller.signal)
      .then(value => { if (!controller.signal.aborted) applyProfile(value); })
      .catch(() => {
        if (!controller.signal.aborted) setScreen('unavailable');
      });
    return () => controller.abort();
  }, [retry]);

  useEffect(() => {
    if (screen === 'login') loginInput.current?.focus();
  }, [screen]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !login.trim() || !password) return;
    setMessage('');
    setBusy(true);
    try {
      applyProfile(await entrar(login, password));
    } catch (error) {
      setMessage(error instanceof AuthError ? error.message : 'Não foi possível conectar ao sistema. Confira a conexão.');
    } finally {
      setPassword('');
      setVisible(false);
      setBusy(false);
    }
  }

  async function logout() {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await sair();
      setProfile(null);
      setScreen('login');
      setPassword('');
      setMessage('Sessão encerrada com segurança.');
    } catch {
      setMessage('Não foi possível sair do sistema. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  const onSessionExpired = useCallback(() => {
    setProfile(null);
    setScreen('login');
    setPassword('');
    setMessage('Sua sessão expirou. Entre novamente.');
  }, []);

  if (screen === 'dashboard' && profile) {
    return <Dashboard profile={profile} logout={logout} loggingOut={busy} authMessage={message} onSessionExpired={onSessionExpired} />;
  }

  return <main className="auth-shell">
    <FlameBackground enabled={true} />
    <div className="auth-card">
      <div className="auth-brand">
        <div className="auth-logo">
          <Image src="/brand/wilson-comando.png" alt="Wilson Comando — Gestão Institucional Inteligente"
            width={1254} height={1254} priority />
        </div>
        <div className="auth-brand-copy">
          <h1>Gestão institucional</h1>
          <p>Acesse sua central de gestão escolar.</p>
        </div>
      </div>
      <section className="auth-form-area">
        {screen === 'checking' ? <div className="auth-state" role="status">
          <span className="auth-spinner" aria-hidden="true" />
          <h2>Verificando acesso...</h2>
          <p>Aguarde um momento.</p>
        </div> : screen === 'unavailable' ? <div className="auth-state">
          <h2>Sistema indisponível</h2>
          <p>Não foi possível conectar ao servidor. Confira sua conexão e tente novamente.</p>
          <button className="auth-submit" onClick={() => { setScreen('checking'); setRetry(value => value + 1); }}>Tentar novamente</button>
        </div> : screen === 'forbidden' ? <div className="auth-state">
          <h2>Acesso restrito</h2>
          <p>Esta conta ainda não possui acesso ao painel do comandante.</p>
          {message && <p className="auth-feedback error" role="alert">{message}</p>}
          <button className="auth-submit" disabled={busy} onClick={logout}>{busy ? 'Saindo...' : 'Sair da conta'}</button>
        </div> : <>
          <div className="auth-heading">
            <h2>Bem-vindo, Comandante!</h2>
            <p>Informe seu usuário e sua senha para entrar.</p>
          </div>
          <form className="auth-form" onSubmit={submit}>
            <label htmlFor="login">Usuário</label>
            <input ref={loginInput} id="login" name="username" autoComplete="username" autoCapitalize="none"
              spellCheck={false} maxLength={80} placeholder="Seu usuário" required value={login}
              disabled={busy} onChange={event => setLogin(event.target.value)} />
            <label htmlFor="senha">Senha</label>
            <div className="auth-password">
              <input id="senha" name="password" type={visible ? 'text' : 'password'}
                autoComplete="current-password" placeholder="Sua senha" required disabled={busy}
                value={password} onChange={event => setPassword(event.target.value)} />
              <button type="button" aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'}
                aria-pressed={visible} disabled={busy} onClick={() => setVisible(value => !value)}>
                {visible ? 'Ocultar' : 'Mostrar'}
              </button>
            </div>
            {message && <div className={'auth-feedback ' + (message === 'Sessão encerrada com segurança.' ? 'success' : 'error')}
              role={message === 'Sessão encerrada com segurança.' ? 'status' : 'alert'}>{message}</div>}
            <button className="auth-submit" type="submit" disabled={busy || !login.trim() || !password}>
              {busy ? 'Entrando...' : 'Entrar no sistema'}
            </button>
          </form>
          <p className="auth-help">Acesso exclusivo a usuários autorizados.</p>
        </>}
      </section>
    </div>
  </main>;
}
