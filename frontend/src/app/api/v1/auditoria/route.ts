import { connection } from 'next/server';
import { forwardAuditoria } from '../../../../lib/auditoria-proxy';

export async function GET(request: Request) {
  await connection();
  return forwardAuditoria(request);
}
