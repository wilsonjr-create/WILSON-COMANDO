import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export type Profile = { id: string; login: string; nome: string; perfil: string; email: string; ativo: boolean };
export type Verification = { kind: 'ok'; id: string } | { kind: 'invalid' | 'limited' | 'unavailable' };
export interface AuthPort {
  reserveAttempt(): Promise<number>;
  profileByLogin(login: string): Promise<Profile | null>;
  verify(email: string, password: string): Promise<Verification>;
  openSession(id: string, hash: string, previous: string | null): Promise<Profile | null>;
  session(hash: string): Promise<Profile | null>;
  closeSession(hash: string): Promise<boolean>;
  audit(type: 'LOGIN_FALHA' | 'LOGIN_LIMITADO'): Promise<void>;
}
export type AuthConfig = { origin: string; secure: boolean };
const SESSION = 'WCSESSION', CSRF = 'WCCSRF', TTL = 1800;
const TOKEN = /^[a-f0-9]{64}$/;
const LOGIN = /^[a-z0-9._-]{3,80}$/;
const methods: Record<string, string> = { csrf: 'GET', me: 'GET', login: 'POST', logout: 'POST' };
const privateHeaders = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Cookie' };
const random = () => randomBytes(32).toString('hex');
const hash = (token: string) => createHash('sha256').update(token).digest('hex');
function cookie(request: Request, name: string) {
  const cookies = (request.headers.get('cookie') || '').split(';').map(s => s.trim()).filter(s => s.startsWith(name + '='));
  if (cookies.length !== 1) return null;
  const value = cookies[0].slice(name.length + 1);
  return TOKEN.test(value) ? value : null;
}
function cookieValue(config: AuthConfig, name: string, value: string, age: number) {
  return name + '=' + value + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + age + (config.secure ? '; Secure' : '');
}
function json(status: number, data: unknown, cookies: string[] = [], retry = false) {
  const headers = new Headers(privateHeaders);
  for (const value of cookies) headers.append('Set-Cookie', value);
  if (retry) headers.set('Retry-After', '60');
  return Response.json(data, { status, headers });
}
export const failure = (status: number, message: string) => json(status, { message });
function empty(cookies: string[]) {
  const headers = new Headers(privateHeaders);
  for (const value of cookies) headers.append('Set-Cookie', value);
  return new Response(null, { status: 204, headers });
}
export function allowedOrigin(request: Request, config: AuthConfig, write: boolean) {
  const site = request.headers.get('sec-fetch-site');
  if (site === 'cross-site' || site === 'same-site') return false;
  const origin = request.headers.get('origin');
  return write ? origin === config.origin : !origin || origin === config.origin;
}
export function csrfMatches(request: Request) {
  const stored = cookie(request, CSRF), supplied = request.headers.get('x-csrf-token');
  return !!stored && !!supplied && TOKEN.test(supplied)
    && timingSafeEqual(Buffer.from(stored, 'hex'), Buffer.from(supplied, 'hex'));
}
export function sessionHash(request: Request) {
  const token = cookie(request, SESSION);
  return token ? hash(token) : null;
}
function commander(profile: Profile | null): profile is Profile {
  return !!profile && profile.ativo && profile.perfil === 'COMANDANTE';
}
const outputProfile = (p: Profile) => ({ login: p.login, nome: p.nome, perfil: p.perfil });
class RequestFailure extends Error { constructor(readonly status: number) { super('Invalid request'); } }
async function form(request: Request) {
  if (!/^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) throw new RequestFailure(415);
  if (Number(request.headers.get('content-length') || '0') > 4096 || !request.body) throw new RequestFailure(413);
  const reader = request.body.getReader();
  let length = 0; const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 4096) { await reader.cancel(); throw new RequestFailure(413); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const raw = new URLSearchParams(new TextDecoder().decode(Buffer.concat(chunks)));
  if (Array.from(raw.keys()).some(k => !['username', 'password'].includes(k))
    || raw.getAll('username').length !== 1 || raw.getAll('password').length !== 1) throw new RequestFailure(400);
  const login = (raw.get('username') || '').trim().toLowerCase();
  const password = raw.get('password') || '';
  if (!LOGIN.test(login) || !password || password.length > 1024) throw new RequestFailure(400);
  return { login, password };
}
export async function requireCommander(request: Request, port: AuthPort, config: AuthConfig, write = false) {
  if (!allowedOrigin(request, config, write)) return failure(403, 'Origem da solicitação não autorizada.');
  const token = sessionHash(request);
  if (!token) return failure(401, 'Sua sessão expirou. Entre novamente.');
  if (write && !csrfMatches(request)) return failure(403, 'Token de segurança inválido.');
  const profile = await port.session(token);
  return commander(profile) ? profile : failure(401, 'Sua sessão expirou. Entre novamente.');
}
export function authHandler(port: AuthPort, config: AuthConfig) {
  return async function handle(request: Request, action: string): Promise<Response> {
    if (!Object.prototype.hasOwnProperty.call(methods, action)) return failure(404, 'Operação não encontrada.');
    if (methods[action] !== request.method) return failure(405, 'Método não permitido.');
    const write = request.method === 'POST';
    if (!allowedOrigin(request, config, write)) return failure(403, 'Origem da solicitação não autorizada.');
    try {
      if (action === 'csrf') {
        const existing = cookie(request, CSRF);
        const token = existing || random();
        return json(200, { headerName: 'X-CSRF-TOKEN', token }, [cookieValue(config, CSRF, token, TTL)]);
      }
      if (action === 'me') {
        const auth = await requireCommander(request, port, config);
        return auth instanceof Response ? auth : json(200, outputProfile(auth));
      }
      if (!csrfMatches(request)) return failure(403, 'Token de segurança inválido.');
      const previous = sessionHash(request);
      if (action === 'logout') {
        const cookies = [cookieValue(config, SESSION, '', 0), cookieValue(config, CSRF, '', 0)];
        if (!previous || !await port.closeSession(previous)) return json(401, { message: 'Sessão encerrada.' }, cookies);
        return empty(cookies);
      }
      const { login, password } = await form(request);
      const attempt = await port.reserveAttempt();
      if (attempt > 5) {
        if (attempt === 6) await port.audit('LOGIN_LIMITADO');
        return json(429, { message: 'Muitas tentativas. Aguarde um minuto.' }, [], true);
      }
      const user = await port.profileByLogin(login);
      if (!commander(user)) {
        await port.audit('LOGIN_FALHA');
        return failure(401, 'Usuário ou senha incorretos.');
      }
      const result = await port.verify(user.email, password);
      if (result.kind === 'limited') {
        await port.audit('LOGIN_LIMITADO');
        return json(429, { message: 'Muitas tentativas. Aguarde um minuto.' }, [], true);
      }
      if (result.kind === 'unavailable') return failure(503, 'Servidor de autenticação indisponível.');
      if (result.kind !== 'ok' || result.id !== user.id) {
        await port.audit('LOGIN_FALHA');
        return failure(401, 'Usuário ou senha incorretos.');
      }
      const fresh = random();
      const created = await port.openSession(user.id, hash(fresh), previous);
      if (!commander(created)) return failure(401, 'Usuário ou senha incorretos.');
      return empty([cookieValue(config, SESSION, fresh, TTL), cookieValue(config, CSRF, random(), TTL)]);
    } catch (error) {
      if (error instanceof RequestFailure) return failure(error.status, 'Formato de solicitação inválido.');
      // Never include upstream errors, credentials, SQL, request bodies or tokens.
      return failure(503, 'Servidor de autenticação indisponível.');
    }
  };
}
