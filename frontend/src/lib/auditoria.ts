import { AUDITORIA_ENDPOINT, AuditoriaError, parseFiltros, paramsFiltros, validarPagina, type Filtros, type Pagina } from './auditoria-contract';

export async function listarAuditoria(filtros: Filtros, signal?: AbortSignal): Promise<Pagina> {
  const validos = parseFiltros(paramsFiltros(filtros));
  const response = await fetch(AUDITORIA_ENDPOINT + '?' + paramsFiltros(validos), {
    method: 'GET', credentials: 'same-origin', cache: 'no-store', signal,
    headers: { Accept: 'application/json' },
  });
  if (response.status !== 200) throw new AuditoriaError(response.status);
  let json: unknown;
  try { json = await response.json(); } catch { throw new AuditoriaError(502); }
  return validarPagina(json, validos);
}
