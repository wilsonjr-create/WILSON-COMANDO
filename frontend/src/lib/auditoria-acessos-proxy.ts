import { forwardConsultaAuditoria } from './auditoria-proxy';
import { ACESSOS_ENDPOINT, parseFiltrosAcessos, paramsFiltrosAcessos, validarPaginaAcessos } from './auditoria-acessos-contract';
export function forwardAuditoriaAcessos(request: Request): Promise<Response> {
  return forwardConsultaAuditoria(request, {
    endpoint: ACESSOS_ENDPOINT, parse: parseFiltrosAcessos, params: paramsFiltrosAcessos, validar: validarPaginaAcessos,
  });
}
