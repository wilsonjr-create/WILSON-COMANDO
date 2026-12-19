type Method = 'GET' | 'POST' | 'PUT';
type Context = { params: Promise<{ path?: string[] }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function error(status: number, message: string) {
  return Response.json({ message }, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

async function forward(request: Request, method: Method, path: string[]) {
  const root = path.length === 0;
  const alerts = path.length === 1 && path[0] === 'alertas';
  const item = path.length === 1 && uuid.test(path[0]);
  const cancel = path.length === 2 && uuid.test(path[0]) && path[1] === 'cancelar';
  if (!(root || alerts || item || cancel)) return error(404, 'Operação não encontrada.');
  if (!((root && (method === 'GET' || method === 'POST')) || (alerts && method === 'GET')
    || (item && (method === 'GET' || method === 'PUT')) || (cancel && method === 'POST'))) {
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
  if ((root && method === 'POST') || (item && method === 'PUT')) {
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) {
      return error(415, 'Formato de dados inválido.');
    }
    if (Number(request.headers.get('content-length') || '0') > 65536) return error(413, 'Dados muito grandes.');
    body = await request.text();
    if (new TextEncoder().encode(body).length > 65536) return error(413, 'Dados muito grandes.');
    headers.set('Content-Type', 'application/json');
  }

  try {
    const backend = process.env.WC_BACKEND_URL || 'http://127.0.0.1:8085';
    const target = new URL('/api/v1/eventos' + (path.length ? '/' + path.join('/') : ''), backend);
    const allowed = root && method === 'GET' ? ['de', 'ate', 'pagina', 'tamanho']
      : alerts ? ['pagina', 'tamanho'] : cancel ? ['versao'] : [];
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
    return error(503, 'Servidor da agenda indisponível. Confira a conexão antes de repetir a operação.');
  }
}
export async function GET(request: Request, { params }: Context) {
  return forward(request, 'GET', (await params).path || []);
}
export async function POST(request: Request, { params }: Context) {
  return forward(request, 'POST', (await params).path || []);
}
export async function PUT(request: Request, { params }: Context) {
  return forward(request, 'PUT', (await params).path || []);
}
