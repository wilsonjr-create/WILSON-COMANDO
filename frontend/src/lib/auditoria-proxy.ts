import { AUDITORIA_ENDPOINT, AuditoriaError, mensagemErro, paramsFiltros, parseFiltros, validarPagina } from './auditoria-contract';

const headersPrivados = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Cookie' };
const MAX_RESPONSE = 96 * 1024;
function error(status: number) {
  return Response.json({ message: mensagemErro(status) }, { status, headers: headersPrivados });
}
async function lerJson(response: Response): Promise<unknown> {
  if (!response.body || Number(response.headers.get('content-length') || '0') > MAX_RESPONSE) {
    await response.body?.cancel().catch(() => {});
    throw new AuditoriaError(502);
  }
  const reader = response.body.getReader();
  let length = 0, result = '';
  const decoder = new TextDecoder('utf-8', { fatal: true });
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_RESPONSE) { await reader.cancel(); throw new AuditoriaError(502); }
      result += decoder.decode(value, { stream: true });
    }
    return JSON.parse(result + decoder.decode());
  } finally { reader.releaseLock(); }
}
type Contrato<F, P> = {
  endpoint: string;
  parse: (params: URLSearchParams) => F;
  params: (filtros: F) => URLSearchParams;
  validar: (raw: unknown, filtros: F) => P;
};
/** Transporte GET comum às duas trilhas. O chamador define endpoint e contrato fixos. */
export async function forwardConsultaAuditoria<F, P>(request: Request, contrato: Contrato<F,P>): Promise<Response> {
  if (request.method !== 'GET') return error(405);
  const url = new URL(request.url);
  if (url.pathname !== contrato.endpoint || url.search.length > 512) return error(400);
  if (['cross-site','same-site'].includes(request.headers.get('sec-fetch-site') || '')) return error(403);
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  let expectedOrigin = url.origin;
  if (host) {
    if (!/^(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::[0-9]+)?$/i.test(host)) return error(403);
    try { expectedOrigin = new URL(url.protocol + '//' + host).origin; } catch { return error(403); }
  }
  if (origin && origin !== expectedOrigin) return error(403);
  const sessions = (request.headers.get('cookie') || '').split(';').map(v => v.trim()).filter(v => v.startsWith('WCSESSION='));
  if (sessions.length !== 1 || sessions[0] === 'WCSESSION=' || sessions[0].length > 1024) return error(401);
  let filtros;
  try { filtros = contrato.parse(url.searchParams); } catch { return error(400); }
  try {
    const target = new URL(contrato.endpoint, process.env.WC_BACKEND_URL || 'http://127.0.0.1:8085');
    target.search = contrato.params(filtros).toString();
    const upstream = await fetch(target, {
      method: 'GET', headers: new Headers({ Accept: 'application/json', Cookie: sessions[0] }),
      cache: 'no-store', redirect: 'manual', signal: AbortSignal.any([request.signal, AbortSignal.timeout(12000)]),
    });
    if (upstream.status !== 200) {
      await upstream.body?.cancel().catch(() => {});
      return error([400,401,403,503,504].includes(upstream.status) ? upstream.status : 502);
    }
    if (!/^application\/json(?:\s*;|$)/i.test(upstream.headers.get('content-type') || '')) {
      await upstream.body?.cancel().catch(() => {}); return error(502);
    }
    try {
      return Response.json(contrato.validar(await lerJson(upstream), filtros), { headers: headersPrivados });
    } catch (e) { return error(e instanceof Error && e.name === 'TimeoutError' ? 504 : 502); }
  } catch (e) { return error(e instanceof Error && e.name === 'TimeoutError' ? 504 : 503); }
}

export function forwardAuditoria(request: Request): Promise<Response> {
  return forwardConsultaAuditoria(request, { endpoint: AUDITORIA_ENDPOINT,
    parse: parseFiltros, params: paramsFiltros, validar: validarPagina });
}
