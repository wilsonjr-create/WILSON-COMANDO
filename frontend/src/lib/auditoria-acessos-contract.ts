import { AuditoriaError, idValido, instanteValido, menor } from './auditoria-contract';
export const ACESSOS_ENDPOINT = '/api/v1/auditoria/acessos';
export const TIPOS_ACESSO = {
  LOGIN_SUCESSO: 'Login bem-sucedido',
  LOGIN_FALHA: 'Tentativa malsucedida',
  LOGIN_LIMITADO: 'Bloqueio temporário',
  LOGOUT: 'Saída do sistema',
} as const;
export type TipoAcesso = keyof typeof TIPOS_ACESSO;
export type RegistroAcesso = { id: string; ocorridoEm: string; tipo: TipoAcesso; ator: string | null };
export type PaginaAcessos = { registros: RegistroAcesso[]; proximoAntesDe: string | null };
export type FiltrosAcessos = { tipo?: TipoAcesso; antesDe?: string; tamanho: number };
const tipoValido = (v: unknown): v is TipoAcesso => typeof v === 'string' && Object.prototype.hasOwnProperty.call(TIPOS_ACESSO, v);
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const invalid = (): never => { throw new AuditoriaError(502); };

export function parseFiltrosAcessos(params: URLSearchParams): FiltrosAcessos {
  for (const key of params.keys()) {
    if (!['tipo','antesDe','tamanho'].includes(key) || params.getAll(key).length !== 1) throw new AuditoriaError(400);
  }
  const tipo = params.get('tipo'), antesDe = params.get('antesDe'), tamanho = params.get('tamanho') ?? '30';
  if ((tipo !== null && !tipoValido(tipo)) || (antesDe !== null && !idValido(antesDe))
    || !/^(?:[1-9]\d?|100)$/.test(tamanho)) throw new AuditoriaError(400);
  return { ...(tipo !== null ? { tipo: tipo as TipoAcesso } : {}), ...(antesDe !== null ? { antesDe } : {}), tamanho: Number(tamanho) };
}
export function paramsFiltrosAcessos(filtros: FiltrosAcessos): URLSearchParams {
  const q = new URLSearchParams({ tamanho: String(filtros.tamanho) });
  if (filtros.tipo !== undefined) q.set('tipo', filtros.tipo);
  if (filtros.antesDe !== undefined) q.set('antesDe', filtros.antesDe);
  return q;
}
export function validarPaginaAcessos(raw: unknown, filtros: FiltrosAcessos): PaginaAcessos {
  if (!object(raw) || Object.keys(raw).length !== 2 || !Array.isArray(raw.registros)
    || raw.registros.length > filtros.tamanho || (raw.proximoAntesDe !== null && !idValido(raw.proximoAntesDe))) return invalid();
  let anterior = filtros.antesDe;
  const registros = raw.registros.map((v: unknown): RegistroAcesso => {
    if (!object(v) || Object.keys(v).length !== 4 || !idValido(v.id) || !instanteValido(v.ocorridoEm)
      || !tipoValido(v.tipo) || (anterior !== undefined && !menor(v.id, anterior))
      || (filtros.tipo !== undefined && v.tipo !== filtros.tipo)) return invalid();
    // Nunca aceitar o nome digitado por alguém em uma tentativa malsucedida.
    const identificado = v.tipo === 'LOGIN_SUCESSO' || v.tipo === 'LOGOUT';
    if (identificado ? typeof v.ator !== 'string' || !/^[a-z0-9._-]{3,80}$/.test(v.ator) : v.ator !== null) return invalid();
    anterior = v.id;
    return { id: v.id, ocorridoEm: v.ocorridoEm, tipo: v.tipo, ator: v.ator as string | null };
  });
  if (raw.proximoAntesDe !== null && (registros.length !== filtros.tamanho || raw.proximoAntesDe !== anterior)) return invalid();
  return { registros, proximoAntesDe: raw.proximoAntesDe };
}
