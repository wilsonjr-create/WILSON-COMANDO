import { assistantHandler } from '@/server/cloud/assistant-route';
import { cloudPort } from '@/server/cloud/auth-port';
import { config } from '@/server/cloud/config';
import { failure } from '@/server/cloud/auth-core';

export async function POST(request: Request) {
  try { return await assistantHandler(cloudPort, config().auth)(request); }
  catch { return failure(503,'Assistente indisponível. Use o cadastro manual.'); }
}
