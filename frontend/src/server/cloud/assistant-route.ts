import { failure, requireCommander, type AuthConfig, type AuthPort } from './auth-core';
import { interpretCommand } from './assistant';
import { LIMITE_PEDIDO, validarResposta } from '../../lib/assistente-contract';

class Invalid extends Error { constructor(readonly status: number) { super('Pedido inválido.'); } }
async function readCommand(request: Request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) throw new Invalid(415);
  if (Number(request.headers.get('content-length') || 0) > 4096) throw new Invalid(413);
  if (!request.body) throw new Invalid(400);
  const reader = request.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4096) { await reader.cancel(); throw new Invalid(413); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  let data: unknown;
  try { data = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(Buffer.concat(chunks))); }
  catch { throw new Invalid(400); }
  if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).length !== 1 ||
      !('mensagem' in data) || typeof data.mensagem !== 'string' || !data.mensagem.trim() || data.mensagem.length > LIMITE_PEDIDO) throw new Invalid(400);
  return data.mensagem;
}
export function assistantHandler(port: AuthPort, config: AuthConfig, clock = () => new Date()) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') return failure(405,'Método não permitido.');
    try {
      const profile = await requireCommander(request,port,config,true);
      if (profile instanceof Response) return profile;
      const command = await readCommand(request);
      const proposal = validarResposta(interpretCommand(command,clock()));
      return Response.json(proposal,{headers:{'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'}});
    } catch (e) {
      return e instanceof Invalid ? failure(e.status,'Pedido inválido.') : failure(503,'Assistente indisponível. Use o cadastro manual.');
    }
  };
}
