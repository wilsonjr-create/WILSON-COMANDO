import { ASSISTENTE_ENDPOINT, AssistenteError, LIMITE_PEDIDO, mensagemErro, validarResposta } from './assistente-contract';

const MAX_PEDIDO = 4096;
const MAX_RESPOSTA = 16384;
const semCache = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
function error(status: number) {
  return Response.json({ message: mensagemErro(status) }, { status, headers: semCache });
}
async function lerJson(request: Request | Response, limite: number): Promise<unknown> {
  if (Number(request.headers.get('content-length') || 0) > limite) throw new AssistenteError(413, '');
  if (!request.body) throw new AssistenteError(400, '');
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let length = 0, text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limite) { await reader.cancel(); throw new AssistenteError(413, ''); }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally { reader.releaseLock(); }
}

export async function forwardAssistente(request: Request): Promise<Response> {
  if (request.method !== 'POST') return error(405);
  const url = new URL(request.url);
  if (url.pathname !== ASSISTENTE_ENDPOINT || url.search) return error(400);
  let expectedOrigin = url.origin;
  const host = request.headers.get('host');
  if (host) {
    if (!/^(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::[0-9]+)?$/i.test(host)) return error(403);
    try { expectedOrigin = new URL(url.protocol + '//' + host).origin; }
    catch { return error(403); }
  }
  const origin = request.headers.get('origin');
  if ((origin && origin !== expectedOrigin) || request.headers.get('sec-fetch-site') === 'cross-site') return error(403);
  const sessions = (request.headers.get('cookie') || '').split(';').map(v => v.trim()).filter(v => v.startsWith('WCSESSION='));
  if (sessions.length !== 1 || sessions[0] === 'WCSESSION=') return error(401);
  const csrf = request.headers.get('x-csrf-token');
  if (!csrf || csrf.length > 1024) return error(403);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) return error(415);
  let pedido: string;
  try {
    const v = await lerJson(request, MAX_PEDIDO);
    if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length !== 1
      || !('mensagem' in v) || typeof v.mensagem !== 'string' || !v.mensagem.trim()
      || v.mensagem.length > LIMITE_PEDIDO) return error(400);
    pedido = v.mensagem.trim();
  } catch (e) { return error(e instanceof AssistenteError && e.status === 413 ? 413 : 400); }
  try {
    const target = new URL(ASSISTENTE_ENDPOINT, process.env.WC_BACKEND_URL || 'http://127.0.0.1:8085');
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(100000)]);
    const upstream = await fetch(target, {
      method: 'POST', headers: new Headers({ Accept: 'application/json', 'Content-Type': 'application/json',
        Cookie: sessions[0], 'X-CSRF-TOKEN': csrf }),
      body: JSON.stringify({ mensagem: pedido }), cache: 'no-store', redirect: 'manual', signal,
    });
    if (upstream.status !== 200) {
      const status = [400, 401, 403, 429, 502, 503, 504].includes(upstream.status) ? upstream.status : 502;
      await upstream.body?.cancel().catch(() => {});
      return error(status);
    }
    if (!/^application\/json(?:\s*;|$)/i.test(upstream.headers.get('content-type') || '')) {
      await upstream.body?.cancel().catch(() => {});
      return error(502);
    }
    try {
      const result = validarResposta(await lerJson(upstream, MAX_RESPOSTA));
      return Response.json(result, { headers: semCache });
    } catch (e) {
      return error(e instanceof Error && e.name === 'TimeoutError' ? 504 : 502);
    }
  } catch (e) {
    return error(e instanceof Error && e.name === 'TimeoutError' ? 504 : 503);
  }
}
