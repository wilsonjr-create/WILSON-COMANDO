export type Perfil = { login: string; nome: string; perfil: string };
type Csrf = { headerName: string; token: string };

export class AuthError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

const endpoint = '/api/v1/auth';
const noCache = { cache: 'no-store' as const, credentials: 'same-origin' as const };

async function csrfToken(): Promise<Csrf> {
  const response = await fetch(endpoint + '/csrf', noCache);
  if (!response.ok) throw new AuthError(response.status, 'Não foi possível iniciar a sessão.');
  const data: unknown = await response.json();
  if (!data || typeof data !== 'object' || !('headerName' in data) || !('token' in data)
    || data.headerName !== 'X-CSRF-TOKEN' || typeof data.token !== 'string' || !data.token) {
    throw new AuthError(502, 'Resposta de autenticação inválida.');
  }
  return { headerName: data.headerName, token: data.token };
}

export async function perfilAtual(signal?: AbortSignal): Promise<Perfil | null> {
  const response = await fetch(endpoint + '/me', { ...noCache, signal });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new AuthError(response.status, 'Não foi possível conectar ao sistema.');
  const data: unknown = await response.json();
  if (!data || typeof data !== 'object' || !('login' in data) || !('nome' in data)
    || !('perfil' in data) || typeof data.login !== 'string'
    || typeof data.nome !== 'string' || typeof data.perfil !== 'string') {
    throw new AuthError(502, 'Não foi possível identificar a conta.');
  }
  return { login: data.login, nome: data.nome, perfil: data.perfil };
}

export async function entrar(login: string, senha: string): Promise<Perfil> {
  const csrf = await csrfToken();
  const response = await fetch(endpoint + '/login', {
    ...noCache,
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', [csrf.headerName]: csrf.token },
    body: new URLSearchParams({ username: login.trim(), password: senha }),
  });
  if (response.status === 401) throw new AuthError(401, 'Usuário ou senha incorretos.');
  if (response.status === 429) {
    const retry = response.headers.get('Retry-After') || '';
    const seconds = /^(?:[1-9]|[1-5][0-9]|60)$/.test(retry) ? Number(retry) : 60;
    throw new AuthError(429, `Muitas tentativas de acesso. Aguarde ${seconds} segundo(s) e tente novamente.`);
  }
  if (response.status === 403) throw new AuthError(403, 'A sessão expirou. Tente entrar novamente.');
  if (!response.ok) throw new AuthError(response.status, 'O sistema está indisponível. Tente novamente.');
  // Spring rotates/clears CSRF on authentication. Do not reuse the login token.
  const perfil = await perfilAtual();
  if (!perfil) throw new AuthError(401, 'Não foi possível confirmar a sessão.');
  return perfil;
}

export async function sair(): Promise<void> {
  const csrf = await csrfToken();
  const response = await fetch(endpoint + '/logout', {
    ...noCache,
    method: 'POST',
    headers: { [csrf.headerName]: csrf.token },
  });
  if (response.status !== 401 && !response.ok) {
    throw new AuthError(response.status, 'Não foi possível encerrar a sessão.');
  }
}
