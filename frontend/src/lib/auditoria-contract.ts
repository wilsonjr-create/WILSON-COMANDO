export const AUDITORIA_ENDPOINT = '/api/v1/auditoria';
export const MODULOS = {
  AGENDA: 'Agenda de eventos', PAUTAS: 'Pautas e atas', MILITARES: 'Militares',
  ESCALAS: 'Escala de serviço', PEDAGOGICO: 'Planejamento pedagógico', DOCUMENTOS: 'Documentos',
} as const;
export const ACOES = {
  CADASTRAR: 'Cadastro', ATUALIZAR: 'Alteração', CANCELAR: 'Cancelamento',
  CONCLUIR: 'Conclusão', FINALIZAR: 'Finalização', ATIVAR: 'Ativação',
  INATIVAR: 'Inativação', EXCLUIR: 'Exclusão',
} as const;
export type Modulo = keyof typeof MODULOS;
export type Acao = keyof typeof ACOES;
export type Registro = {
  id: string; ocorridoEm: string; ator: string; modulo: Modulo; acao: Acao;
  registroId: string; versao: number;
};
export type Pagina = { registros: Registro[]; proximoAntesDe: string | null };
export type Filtros = { modulo?: Modulo; registroId?: string; antesDe?: string; tamanho: number };

export class AuditoriaError extends Error {
  constructor(public readonly status: number, message = mensagemErro(status)) { super(message); }
}
export function mensagemErro(status: number) {
  switch (status) {
    case 400: return 'Filtros de auditoria inválidos.';
    case 401: return 'Sua sessão expirou. Entre novamente.';
    case 403: return 'Você não tem permissão para consultar o histórico.';
    case 405: return 'O histórico está disponível somente para consulta.';
    case 504: return 'O servidor demorou para responder. Tente novamente.';
    case 503: return 'Não foi possível conectar ao histórico. Confira se o backend está iniciado.';
    default: return 'Não foi possível consultar o histórico. Tente novamente.';
  }
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/;
const maxId = '9223372036854775807';
export function menor(a: string, b: string) { return a.length !== b.length ? a.length < b.length : a < b; }
export function idValido(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && (value === maxId || menor(value, maxId));
}
function has<T extends object>(table: T, key: unknown): key is keyof T {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(table, key);
}
function object(v: unknown): v is Record<string, unknown> { return !!v && typeof v === 'object' && !Array.isArray(v); }
function invalid(): never { throw new AuditoriaError(502); }
export function parseFiltros(params: URLSearchParams): Filtros {
  const allowed = ['modulo', 'registroId', 'antesDe', 'tamanho'];
  for (const key of params.keys()) if (!allowed.includes(key) || params.getAll(key).length !== 1) throw new AuditoriaError(400);
  const modulo = params.get('modulo'), registroId = params.get('registroId'), antesDe = params.get('antesDe');
  const tamanho = params.get('tamanho') ?? '30';
  if ((modulo !== null && !has(MODULOS, modulo)) || (registroId !== null && !uuid.test(registroId))
    || (antesDe !== null && !idValido(antesDe)) || !/^(?:[1-9]\d?|100)$/.test(tamanho)) throw new AuditoriaError(400);
  return { ...(modulo !== null ? { modulo: modulo as Modulo } : {}),
    ...(registroId !== null ? { registroId: registroId.toLowerCase() } : {}),
    ...(antesDe !== null ? { antesDe } : {}), tamanho: Number(tamanho) };
}
export function paramsFiltros(filtros: Filtros): URLSearchParams {
  const q = new URLSearchParams({ tamanho: String(filtros.tamanho) });
  if (filtros.modulo !== undefined) q.set('modulo', filtros.modulo);
  if (filtros.registroId !== undefined) q.set('registroId', filtros.registroId);
  if (filtros.antesDe !== undefined) q.set('antesDe', filtros.antesDe);
  return q;
}
export function instanteValido(v: unknown): v is string {
  if (typeof v !== 'string' || !iso.test(v)) return false;
  const t = new Date(v);
  return Number.isFinite(t.valueOf()) && t.toISOString().slice(0, 19) === v.slice(0, 19);
}
export function validarPagina(raw: unknown, filtros: Filtros): Pagina {
  if (!object(raw) || Object.keys(raw).length !== 2 || !Array.isArray(raw.registros) || raw.registros.length > filtros.tamanho
    || (raw.proximoAntesDe !== null && !idValido(raw.proximoAntesDe))) return invalid();
  let anterior = filtros.antesDe;
  const registros = raw.registros.map((v: unknown): Registro => {
    if (!object(v) || Object.keys(v).length !== 7 || !idValido(v.id) || !instanteValido(v.ocorridoEm)
      || typeof v.ator !== 'string' || !(v.ator === 'SEM_SESSAO' || /^[a-z0-9._-]{3,80}$/.test(v.ator))
      || !has(MODULOS, v.modulo) || !has(ACOES, v.acao) || typeof v.registroId !== 'string' || !uuid.test(v.registroId)
      || typeof v.versao !== 'number' || !Number.isSafeInteger(v.versao) || v.versao < 0
      || (anterior !== undefined && !menor(v.id, anterior))
      || (filtros.modulo !== undefined && v.modulo !== filtros.modulo)
      || (filtros.registroId !== undefined && v.registroId.toLowerCase() !== filtros.registroId.toLowerCase())) return invalid();
    anterior = v.id;
    return { id: v.id, ocorridoEm: v.ocorridoEm, ator: v.ator, modulo: v.modulo, acao: v.acao, registroId: v.registroId, versao: v.versao };
  });
  if (raw.proximoAntesDe !== null && (registros.length !== filtros.tamanho || raw.proximoAntesDe !== anterior)) return invalid();
  return { registros, proximoAntesDe: raw.proximoAntesDe };
}
const formatter = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'medium' });
export function dataBrasilia(instant: string) { return formatter.format(new Date(instant)); }
