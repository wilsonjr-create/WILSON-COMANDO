import { connection } from 'next/server';
import { forwardAuditoriaAcessos } from '../../../../../lib/auditoria-acessos-proxy';
export async function GET(request: Request) {
  await connection();
  return forwardAuditoriaAcessos(request);
}
