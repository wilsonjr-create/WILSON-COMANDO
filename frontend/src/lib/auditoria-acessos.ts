import { AuditoriaError } from './auditoria-contract';
import { ACESSOS_ENDPOINT, parseFiltrosAcessos, paramsFiltrosAcessos, validarPaginaAcessos, type FiltrosAcessos, type PaginaAcessos } from './auditoria-acessos-contract';
export async function listarAcessos(filtros: FiltrosAcessos, signal?: AbortSignal): Promise<PaginaAcessos> {
  const validos = parseFiltrosAcessos(paramsFiltrosAcessos(filtros));
  const response = await fetch(ACESSOS_ENDPOINT + '?' + paramsFiltrosAcessos(validos), {
    method: 'GET', credentials: 'same-origin', cache: 'no-store', signal,
    headers: { Accept: 'application/json' },
  });
  if (response.status !== 200) throw new AuditoriaError(response.status);
  let json: unknown;
  try { json = await response.json(); } catch { throw new AuditoriaError(502); }
  return validarPaginaAcessos(json, validos);
}
