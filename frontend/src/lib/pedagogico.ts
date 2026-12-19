export const PEDAGOGICO_CATEGORIAS = {
  PERIODO_LETIVO: 'Período letivo / bimestre', AVALIACAO: 'Avaliação', CONSELHO_DE_CLASSE: 'Conselho de classe',
  FORMACAO: 'Formação pedagógica', PROJETO: 'Projeto escolar', RECESSO: 'Recesso', FERIADO: 'Feriado', OUTRA: 'Outra atividade',
} as const;
export const PEDAGOGICO_SITUACOES = { PLANEJADA: 'Planejada', CONCLUIDA: 'Concluída', CANCELADA: 'Cancelada' } as const;
export const PEDAGOGICO_MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export type CategoriaPedagogica = keyof typeof PEDAGOGICO_CATEGORIAS;
export type SituacaoPedagogica = keyof typeof PEDAGOGICO_SITUACOES;
export type Atividade = {
  id: string; titulo: string; categoria: CategoriaPedagogica; dataInicio: string; dataFim: string;
  responsavel: string | null; turma: string | null; local: string | null; descricao: string | null;
  situacao: SituacaoPedagogica; versao: number; criadoEm: string; atualizadoEm: string; encerradoEm: string | null;
};
export type AtividadeForm = { titulo: string; categoria: CategoriaPedagogica; dataInicio: string; dataFim: string; responsavel: string; turma: string; local: string; descricao: string };
export type ResumoPedagogico = { ano: number; total: number; planejadas: number; concluidas: number; canceladas: number };
export type ContagemDia = Record<SituacaoPedagogica, number>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = 86400000;
const pad = (n: number) => String(n).padStart(2, '0');
export const validYear = (year: number) => Number.isInteger(year) && year >= 1900 && year <= 2199;
export function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !validYear(Number(value.slice(0, 4)))) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
export function monthBounds(year: number, month: number) {
  if (!validYear(year) || !Number.isInteger(month) || month < 1 || month > 12) throw new Error('Ano ou mês inválido.');
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const prefix = year + '-' + pad(month) + '-';
  return { start: prefix + '01', end: prefix + pad(count), count, weekday: new Date(Date.UTC(year, month - 1, 1)).getUTCDay() };
}
export const intersects = (a: Pick<Atividade, 'dataInicio' | 'dataFim'>, start: string, end: string) => a.dataInicio <= end && a.dataFim >= start;
export const formatCivil = (value: string) => value.split('-').reverse().join('/');
export const formatPeriod = (a: Pick<Atividade, 'dataInicio' | 'dataFim'>) => a.dataInicio === a.dataFim ? formatCivil(a.dataInicio) : formatCivil(a.dataInicio) + ' a ' + formatCivil(a.dataFim);
export function defaultActivity(date: string): AtividadeForm { return { titulo: '', categoria: 'PROJETO', dataInicio: date, dataFim: date, responsavel: '', turma: '', local: '', descricao: '' }; }
export function activityFields(a: Atividade): AtividadeForm {
  return { titulo: a.titulo, categoria: a.categoria, dataInicio: a.dataInicio, dataFim: a.dataFim,
    responsavel: a.responsavel || '', turma: a.turma || '', local: a.local || '', descricao: a.descricao || '' };
}
const isCategory = (v: unknown): v is CategoriaPedagogica => typeof v === 'string' && Object.hasOwn(PEDAGOGICO_CATEGORIAS, v);
const isStatus = (v: unknown): v is SituacaoPedagogica => typeof v === 'string' && Object.hasOwn(PEDAGOGICO_SITUACOES, v);
export function activityPayload(form: AtividadeForm, existing?: Atividade | null) {
  if (!form.titulo.trim()) throw new Error('Informe o título da atividade.');
  if (!isCategory(form.categoria)) throw new Error('Selecione uma categoria válida.');
  if (!validDate(form.dataInicio) || !validDate(form.dataFim)) throw new Error('Informe datas válidas entre 1900 e 2199.');
  const duration = (Date.parse(form.dataFim) - Date.parse(form.dataInicio)) / DAY;
  if (duration < 0 || duration > 365) throw new Error('O término deve ser igual ou posterior ao início. O período pode ter até 366 dias.');
  for (const [value, limit] of [[form.titulo, 160], [form.responsavel, 160], [form.turma, 120], [form.local, 160], [form.descricao, 5000]] as const) {
    if (value.length > limit || value.includes('\0')) throw new Error('Confira o tamanho e os caracteres dos campos de texto.');
  }
  if (existing && existing.situacao !== 'PLANEJADA') throw new Error('Uma atividade encerrada não pode ser alterada.');
  const optional = (value: string) => value.trim() || null;
  return { titulo: form.titulo.trim(), categoria: form.categoria, dataInicio: form.dataInicio, dataFim: form.dataFim,
    responsavel: optional(form.responsavel), turma: optional(form.turma), local: optional(form.local), descricao: optional(form.descricao),
    ...(existing ? { versao: existing.versao } : {}) };
}
export function sortActivities(items: Atividade[]) {
  return [...items].sort((a, b) => a.dataInicio.localeCompare(b.dataInicio) || a.dataFim.localeCompare(b.dataFim) || a.id.localeCompare(b.id));
}
export function searchActivities(items: Atividade[], query: string, category: CategoriaPedagogica | '', status: SituacaoPedagogica | '') {
  const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
  const needle = normalize(query);
  return items.filter(a => (!category || a.categoria === category) && (!status || a.situacao === status) &&
    normalize([a.titulo, a.responsavel, a.turma, a.local, a.descricao, PEDAGOGICO_CATEGORIAS[a.categoria]].join(' ')).includes(needle));
}
export function activityCounts(items: Atividade[], year: number): ResumoPedagogico {
  const result = { ano: year, total: 0, planejadas: 0, concluidas: 0, canceladas: 0 };
  for (const a of items) {
    if (!intersects(a, year + '-01-01', year + '-12-31')) continue;
    result.total++;
    if (a.situacao === 'PLANEJADA') result.planejadas++;
    else if (a.situacao === 'CONCLUIDA') result.concluidas++;
    else result.canceladas++;
  }
  return result;
}
export function completionRate(summary: ResumoPedagogico) {
  const active = summary.planejadas + summary.concluidas;
  return active ? Math.round(summary.concluidas / active * 100) : null;
}
// Difference arrays count the inclusive range without storing one activity per day.
export function calendarCounts(items: Atividade[], year: number): Record<string, ContagemDia> {
  if (!validYear(year)) throw new Error('Ano inválido.');
  const start = Date.UTC(year, 0, 1), end = Date.UTC(year + 1, 0, 1);
  const days = (end - start) / DAY;
  const changes = { PLANEJADA: new Int32Array(days + 1), CONCLUIDA: new Int32Array(days + 1), CANCELADA: new Int32Array(days + 1) };
  for (const a of items) {
    if (!intersects(a, year + '-01-01', year + '-12-31')) continue;
    const from = Math.max(0, (Date.parse(a.dataInicio) - start) / DAY);
    const to = Math.min(days, (Date.parse(a.dataFim) - start) / DAY + 1);
    changes[a.situacao][from]++;
    changes[a.situacao][to]--;
  }
  const result: Record<string, ContagemDia> = {};
  const count = { PLANEJADA: 0, CONCLUIDA: 0, CANCELADA: 0 };
  for (let i = 0; i < days; i++) {
    for (const status of Object.keys(changes) as SituacaoPedagogica[]) count[status] += changes[status][i];
    result[new Date(start + i * DAY).toISOString().slice(0, 10)] = { ...count };
  }
  return result;
}

export class PedagogicoError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
const endpoint = '/api/v1/pedagogico';
const invalid = () => new PedagogicoError(502, 'Resposta inválida do servidor. Atualize os registros antes de repetir uma operação.');
const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
function activity(value: unknown): Atividade {
  if (!value || typeof value !== 'object') throw invalid();
  const a = value as Atividade;
  if (typeof a.id !== 'string' || !uuid.test(a.id) || typeof a.titulo !== 'string' || !a.titulo.trim() ||
      !isCategory(a.categoria) || !isStatus(a.situacao) || !isCount(a.versao) ||
      typeof a.dataInicio !== 'string' || typeof a.dataFim !== 'string' || !validDate(a.dataInicio) || !validDate(a.dataFim) ||
      a.dataFim < a.dataInicio || (Date.parse(a.dataFim) - Date.parse(a.dataInicio)) / DAY > 365 ||
      [a.responsavel, a.turma, a.local, a.descricao].some(v => v !== null && typeof v !== 'string') ||
      typeof a.criadoEm !== 'string' || !Number.isFinite(Date.parse(a.criadoEm)) ||
      typeof a.atualizadoEm !== 'string' || !Number.isFinite(Date.parse(a.atualizadoEm)) ||
      (a.situacao === 'PLANEJADA' ? a.encerradoEm !== null : typeof a.encerradoEm !== 'string' || !Number.isFinite(Date.parse(a.encerradoEm)))) throw invalid();
  return a;
}
async function request(path: string, init: RequestInit = {}) {
  let response: Response;
  try { response = await fetch(path, { cache: 'no-store', credentials: 'same-origin', ...init }); }
  catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw e;
    throw new PedagogicoError(503, 'Não foi possível confirmar a operação. Recarregue os registros antes de tentar novamente.');
  }
  if (response.ok) return response;
  let message = response.status === 401 ? 'Sua sessão expirou. Entre novamente.'
    : response.status === 403 ? 'Operação não autorizada. Verifique sua sessão.'
    : response.status === 409 ? 'O registro foi alterado. Recarregue antes de continuar.'
    : response.status >= 500 ? 'Não foi possível confirmar a operação. Recarregue os registros antes de tentar novamente.'
    : 'Não foi possível concluir a operação.';
  if ([400, 404, 409].includes(response.status)) {
    try {
      const data = await response.json();
      const field = data.campos && Object.values(data.campos).find(v => typeof v === 'string');
      if (typeof field === 'string') message = field;
      else if (typeof data.detail === 'string') message = data.detail;
    } catch { /* status fallback */ }
  }
  throw new PedagogicoError(response.status, message);
}
async function json(path: string, init?: RequestInit) {
  const response = await request(path, init);
  try { return await response.json(); } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw e;
    throw invalid();
  }
}
export async function listActivities(year: number, signal?: AbortSignal) {
  if (!validYear(year)) throw new Error('Ano inválido.');
  const result = new Map<string, Atividade>();
  let expected: number | null = null;
  for (let page = 0; page < 100; page++) {
    const data = await json(endpoint + '?' + new URLSearchParams({ ano: String(year), pagina: String(page), tamanho: '100' }), { signal });
    if (!data || !Array.isArray(data.atividades) || data.pagina !== page || data.tamanho !== 100 || !isCount(data.total) ||
      !isCount(data.totalPaginas) || data.totalPaginas !== Math.ceil(data.total / 100) ||
      (expected !== null && expected !== data.total) || data.atividades.length !== Math.max(0, Math.min(100, data.total - page * 100))) throw invalid();
    expected = data.total;
    for (const value of data.atividades) {
      const a = activity(value);
      if (result.has(a.id) || !intersects(a, year + '-01-01', year + '-12-31')) throw invalid();
      result.set(a.id, a);
    }
    if (page + 1 >= data.totalPaginas) {
      if (result.size !== expected) throw invalid();
      return sortActivities([...result.values()]);
    }
  }
  throw new PedagogicoError(502, 'O ano possui mais registros do que o calendário consegue carregar. Contate o suporte.');
}
export async function pedagogicoResumo(year: number, signal?: AbortSignal): Promise<ResumoPedagogico> {
  if (!validYear(year)) throw new Error('Ano inválido.');
  const data = await json(endpoint + '/resumo?ano=' + year, { signal });
  if (!data || data.ano !== year || ![data.total, data.planejadas, data.concluidas, data.canceladas].every(isCount) ||
    data.total !== data.planejadas + data.concluidas + data.canceladas) throw invalid();
  return data as ResumoPedagogico;
}
export async function getActivity(id: string, signal?: AbortSignal) {
  if (!uuid.test(id)) throw new Error('Atividade inválida.');
  const a = activity(await json(endpoint + '/' + id, { signal }));
  if (a.id !== id) throw invalid();
  return a;
}
async function write(path: string, method: 'POST' | 'PUT', body: unknown) {
  const csrf = await json('/api/v1/auth/csrf');
  if (!csrf || csrf.headerName !== 'X-CSRF-TOKEN' || typeof csrf.token !== 'string' || !csrf.token) throw invalid();
  return activity(await json(path, { method, headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrf.token }, body: JSON.stringify(body) }));
}
export async function saveActivity(form: AtividadeForm, existing?: Atividade | null) {
  if (existing && !uuid.test(existing.id)) throw new Error('Atividade inválida.');
  const result = await write(endpoint + (existing ? '/' + existing.id : ''), existing ? 'PUT' : 'POST', activityPayload(form, existing));
  if (existing ? result.id !== existing.id || result.versao !== existing.versao + 1 : result.versao !== 0) throw invalid();
  if (result.situacao !== 'PLANEJADA') throw invalid();
  return result;
}
export async function closeActivity(a: Atividade, action: 'concluir' | 'cancelar') {
  if (!uuid.test(a.id) || a.situacao !== 'PLANEJADA' || !isCount(a.versao) || !['concluir', 'cancelar'].includes(action)) throw new Error('Atividade não pode ser encerrada.');
  const result = await write(endpoint + '/' + a.id + '/' + action, 'POST', { versao: a.versao });
  if (result.id !== a.id || result.versao !== a.versao + 1 || result.situacao !== (action === 'concluir' ? 'CONCLUIDA' : 'CANCELADA')) throw invalid();
  return result;
}
