import { requireCommander, failure } from './auth-core';
import { cloudPort } from './auth-port';
import { config } from './config';

/** An unported route must never fall back to the local Spring Boot server. */
export async function pendingCloudRoute(request: Request) {
  try {
    const auth = await requireCommander(request, cloudPort, config().auth, request.method !== 'GET');
    return auth instanceof Response ? auth : failure(503, 'Módulo em homologação na versão cloud.');
  } catch { return failure(503, 'Servidor indisponível.'); }
}
