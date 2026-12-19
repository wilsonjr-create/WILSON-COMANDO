import { authHandler, failure } from '@/server/cloud/auth-core';
import { cloudPort } from '@/server/cloud/auth-port';
import { config } from '@/server/cloud/config';

type Context = { params: Promise<{ action: string }> };
async function handle(request: Request, context: Context) {
  try { return await authHandler(cloudPort, config().auth)(request, (await context.params).action); }
  catch { return failure(503, 'Servidor de autenticação indisponível.'); }
}
export const GET = handle;
export const POST = handle;
