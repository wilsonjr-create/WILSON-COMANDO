const endpointMethods: Record<string, 'GET' | 'POST'> = {
  csrf: 'GET',
  me: 'GET',
  login: 'POST',
  logout: 'POST',
};

function errorResponse(status: number, message: string) {
  return Response.json({ message }, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

async function forward(request: Request, action: string, method: 'GET' | 'POST') {
  if (!Object.prototype.hasOwnProperty.call(endpointMethods, action)) {
    return errorResponse(404, 'Operação não encontrada.');
  }
  if (endpointMethods[action] !== method) {
    return errorResponse(405, 'Método não permitido.');
  }
  if (method === 'POST') {
    const origin = request.headers.get('origin');
    if (origin && origin !== new URL(request.url).origin) {
      return errorResponse(403, 'Origem da solicitação não autorizada.');
    }
    if (request.headers.get('sec-fetch-site') === 'cross-site') {
      return errorResponse(403, 'Origem da solicitação não autorizada.');
    }
  }

  const headers = new Headers({ Accept: 'application/json' });
  const sessionCookie = request.headers.get('cookie')?.split(';')
    .map(value => value.trim()).find(value => value.startsWith('WCSESSION='));
  if (sessionCookie) headers.set('Cookie', sessionCookie);

  const csrf = request.headers.get('x-csrf-token');
  if (csrf) headers.set('X-CSRF-TOKEN', csrf);

  let body: string | undefined;
  if (method === 'POST') {
    if (Number(request.headers.get('content-length') || '0') > 4096) {
      return errorResponse(413, 'Solicitação muito grande.');
    }
    body = await request.text();
    if (body.length > 4096) return errorResponse(413, 'Solicitação muito grande.');
    if (action === 'login') {
      const contentType = request.headers.get('content-type') || '';
      if (!contentType.toLowerCase().startsWith('application/x-www-form-urlencoded')) {
        return errorResponse(415, 'Formato de solicitação inválido.');
      }
      headers.set('Content-Type', 'application/x-www-form-urlencoded;charset=UTF-8');
    }
  }

  try {
    const backend = process.env.WC_BACKEND_URL || 'http://127.0.0.1:8085';
    const destination = new URL('/api/v1/auth/' + action, backend);
    const upstream = await fetch(destination, {
      method, headers, body,
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
    });

    if (upstream.status >= 300 && upstream.status < 400) {
      return errorResponse(502, 'Resposta inesperada do servidor de autenticação.');
    }

    const responseHeaders = new Headers({
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    if (upstream.status === 429) {
      const retry = upstream.headers.get('Retry-After') || '';
      if (/^(?:[1-9]|[1-5][0-9]|60)$/.test(retry)) responseHeaders.set('Retry-After', retry);
    }
    const contentType = upstream.headers.get('content-type');
    if (contentType) responseHeaders.set('Content-Type', contentType);
    // The server session remains HttpOnly; its credential is never exposed as JSON.
    for (const cookie of upstream.headers.getSetCookie()) {
      if (cookie.startsWith('WCSESSION=')) responseHeaders.append('Set-Cookie', cookie);
    }

    return new Response(upstream.status === 204 ? null : upstream.body, {
      status: upstream.status, headers: responseHeaders,
    });
  } catch {
    return errorResponse(503, 'Servidor de autenticação indisponível.');
  }
}

type Context = { params: Promise<{ action: string }> };

export async function GET(request: Request, { params }: Context) {
  return forward(request, (await params).action, 'GET');
}

export async function POST(request: Request, { params }: Context) {
  return forward(request, (await params).action, 'POST');
}
