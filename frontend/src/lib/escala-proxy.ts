type Method = 'GET' | 'POST' | 'PUT';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function error(status: number, message: string) {
  return Response.json({ message }, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function forwardEscala(request: Request, resource: 'militares' | 'escalas', method: Method, path: string[]) {
  const root = path.length === 0;
  const item = path.length === 1 && uuid.test(path[0]);
  const today = resource === 'escalas' && path.length === 1 && path[0] === 'hoje';
  const cancel = resource === 'escalas' && path.length === 2 && uuid.test(path[0]) && path[1] === 'cancelar';
  if (!(root || item || today || cancel)) return error(404, 'Operação não encontrada.');
  if (!((root && (method === 'GET' || method === 'POST')) || (item && (method === 'GET' || method === 'PUT'))
    || (today && method === 'GET') || (cancel && method === 'POST'))) {
    return error(405, 'Método não permitido.');
  }
  const url = new URL(request.url);
  if (method !== 'GET') {
    const origin = request.headers.get('origin');
    if ((origin && origin !== url.origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
      return error(403, 'Origem não autorizada.');
    }
  }

  const headers = new Headers({ Accept: 'application/json' });
  const session = request.headers.get('cookie')?.split(';').map(v => v.trim()).find(v => v.startsWith('WCSESSION='));
  if (!session) return error(401, 'Sua sessão expirou. Entre novamente.');
  headers.set('Cookie', session);
  const csrf = request.headers.get('x-csrf-token');
  if (method !== 'GET') {
    if (!csrf) return error(403, 'Token de segurança obrigatório.');
    headers.set('X-CSRF-TOKEN', csrf);
  }
  let body: string | undefined;
  if (method !== 'GET') {
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) {
      return error(415, 'Formato de dados inválido.');
    }
    if (Number(request.headers.get('content-length') || '0') > 32768) return error(413, 'Dados muito grandes.');
    // Cap bytes while consuming the stream, not only after allocating the entire body.
    if (!request.body) return error(400, 'Informe os dados do documento.');
    const reader = request.body.getReader();
    const decoder = new TextDecoder();
    let length = 0;
    body = '';
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > 32768) {
          await reader.cancel();
          return error(413, 'Dados muito grandes.');
        }
        body += decoder.decode(value, { stream: true });
      }
      body += decoder.decode();
    } catch {
      return error(400, 'Não foi possível ler os dados enviados.');
    } finally {
      reader.releaseLock();
    }
    headers.set('Content-Type', 'application/json');
  }

  try {
    const backend = process.env.WC_BACKEND_URL || 'http://127.0.0.1:8085';
    const target = new URL('/api/v1/' + resource + (path.length ? '/' + path.join('/') : ''), backend);
    const allowed = root && method === 'GET' ? (resource === 'militares' ? ['pagina', 'tamanho', 'somenteAtivos'] : ['de', 'ate', 'pagina', 'tamanho']) : [];
    for (const key of allowed) {
      const value = url.searchParams.get(key);
      if (value !== null) {
        if (value.length > 100 || url.searchParams.getAll(key).length !== 1) return error(400, 'Parâmetro inválido.');
        target.searchParams.set(key, value);
      }
    }
    const upstream = await fetch(target, { method, headers, body, cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(12000) });
    if (upstream.status >= 300 && upstream.status < 400) return error(502, 'Resposta inesperada do servidor.');
    const output = new Headers({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    const contentType = upstream.headers.get('content-type');
    if (contentType) output.set('Content-Type', contentType);
    for (const cookie of upstream.headers.getSetCookie()) {
      if (cookie.startsWith('WCSESSION=')) output.append('Set-Cookie', cookie);
    }
    return new Response(upstream.status === 204 ? null : upstream.body, { status: upstream.status, headers: output });
  } catch {
    return error(503, 'Servidor de escalas indisponível. Confira a conexão antes de repetir a operação.');
  }
}
