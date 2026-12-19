import { addDays, localInstant, localParts, monthRange } from './agenda';

export type Militar = { id: string; nome: string; postoGraduacao: string; ativo: boolean; versao: number; criadoEm: string; atualizadoEm: string };
export type MilitarForm = { nome: string; postoGraduacao: string; ativo: boolean };
export type Escala = { id: string; militarId: string; nome: string; postoGraduacao: string; militarAtivo: boolean; funcao: string;
  inicio: string; fim: string; observacao: string | null; situacao: 'AGENDADA' | 'CANCELADA'; versao: number;
  criadoEm: string; atualizadoEm: string; canceladoEm: string | null };
export type EscalaForm = { militarId: string; funcao: string; startDate: string; startTime: string; endDate: string; endTime: string; observacao: string };
export type ResumoHoje = { data: string; agora: string; militaresEmServico: number; turnosHoje: number };

export const blankMilitar = (): MilitarForm => ({ nome: '', postoGraduacao: '', ativo: true });
export const blankEscala = (date: string): EscalaForm => ({ militarId: '', funcao: '', startDate: date, startTime: '07:00', endDate: date, endTime: '13:00', observacao: '' });
export function escalaCampos(e: Escala): EscalaForm {
  const start = localParts(e.inicio), end = localParts(e.fim);
  return { militarId: e.militarId, funcao: e.funcao, startDate: start.date, startTime: start.time, endDate: end.date, endTime: end.time, observacao: e.observacao || '' };
}
export function militarCampos(m: Militar): MilitarForm { return { nome: m.nome, postoGraduacao: m.postoGraduacao, ativo: m.ativo }; }
export function militarPayload(form: MilitarForm, current?: Militar | null) {
  if (!form.nome.trim() || !form.postoGraduacao.trim()) throw new Error('Informe o nome e o posto ou graduação.');
  return { nome: form.nome.trim(), postoGraduacao: form.postoGraduacao.trim(), ativo: form.ativo, ...(current ? { versao: current.versao } : {}) };
}
export function escalaPayload(form: EscalaForm, current?: Escala | null) {
  if (!form.militarId || !form.funcao.trim()) throw new Error('Selecione o militar e informe a função.');
  if (current && current.militarId !== form.militarId) throw new Error('Para trocar o militar, cancele a escala e cadastre outra.');
  const inicio = localInstant(form.startDate, form.startTime), fim = localInstant(form.endDate, form.endTime);
  const ms = Date.parse(fim) - Date.parse(inicio);
  if (ms <= 0 || ms > 48 * 3600000) throw new Error('O término deve ser posterior ao início e o turno deve ter até 48 horas.');
  return { militarId: form.militarId, funcao: form.funcao.trim(), inicio, fim, observacao: form.observacao.trim() || null,
    ...(current ? { versao: current.versao } : {}) };
}
export function dayRange(date: string) {
  return { de: localInstant(date, '00:00'), ate: localInstant(addDays(date, 1), '00:00') };
}
export function periodRange(date: string, mode: 'day' | 'month') {
  return mode === 'day' ? dayRange(date) : monthRange(date.slice(0, 7));
}
export function escalaLabel(e: Escala, now = Date.now()) {
  if (e.situacao === 'CANCELADA') return 'Cancelada';
  if (Date.parse(e.fim) <= now) return 'Horário encerrado';
  if (Date.parse(e.inicio) <= now) return 'Em turno previsto';
  return 'Agendada';
}
export class EscalaError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
const base = { cache: 'no-store' as const, credentials: 'same-origin' as const };
async function request(path: string, init: RequestInit = {}) {
  let response: Response;
  try { response = await fetch(path, { ...base, ...init }); }
  catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw e;
    throw new EscalaError(503, 'Não foi possível confirmar a operação. Atualize a lista antes de repetir.');
  }
  if (response.ok) return response;
  let message = response.status === 401 ? 'Sua sessão expirou. Entre novamente.'
    : response.status === 403 ? 'Operação não autorizada. Verifique sua sessão.'
    : response.status === 409 ? 'O registro foi alterado ou existe conflito de horário.'
    : response.status >= 500 ? 'Não foi possível confirmar a operação. Atualize a lista antes de repetir.'
    : 'Não foi possível concluir a operação.';
  if ([400, 404, 409].includes(response.status)) {
    try {
      const data = await response.json();
      const field = data.campos && Object.values(data.campos).find(v => typeof v === 'string');
      if (typeof field === 'string') message = field;
      else if (typeof data.detail === 'string') message = data.detail;
    } catch { /* status-based fallback */ }
  }
  throw new EscalaError(response.status, message);
}
async function pages<T extends { id: string }>(endpoint: string, key: 'militares' | 'escalas', params: Record<string, string>, signal?: AbortSignal) {
  const all = new Map<string, T>();
  for (let page = 0; page < 100; page++) {
    const query = new URLSearchParams({ ...params, pagina: String(page), tamanho: '100' });
    const data = await (await request(endpoint + '?' + query, { signal })).json();
    if (!Array.isArray(data[key]) || data.pagina !== page || !Number.isSafeInteger(data.totalPaginas)) throw new EscalaError(502, 'Resposta inválida do servidor.');
    for (const entry of data[key] as T[]) all.set(entry.id, entry);
    if (page + 1 >= data.totalPaginas) return [...all.values()];
  }
  throw new EscalaError(502, 'Há muitos registros para listar. Escolha um período menor.');
}
export function listMilitares(signal?: AbortSignal) { return pages<Militar>('/api/v1/militares', 'militares', {}, signal); }
export function listEscalas(date: string, mode: 'day' | 'month', signal?: AbortSignal) {
  return pages<Escala>('/api/v1/escalas', 'escalas', periodRange(date, mode), signal);
}
export async function resumoHoje(signal?: AbortSignal): Promise<ResumoHoje> {
  const data = await (await request('/api/v1/escalas/hoje', { signal })).json() as ResumoHoje;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.data) || !Number.isSafeInteger(data.militaresEmServico) || !Number.isSafeInteger(data.turnosHoje))
    throw new EscalaError(502, 'Resumo da escala inválido.');
  return data;
}
async function write<T>(path: string, method: 'POST' | 'PUT', body: unknown): Promise<T> {
  const csrf = await (await request('/api/v1/auth/csrf')).json();
  if (csrf.headerName !== 'X-CSRF-TOKEN' || typeof csrf.token !== 'string' || !csrf.token) throw new EscalaError(502, 'Não foi possível obter o token de segurança.');
  return (await (await request(path, { method, headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrf.token },
    body: JSON.stringify(body) })).json()) as T;
}
export function saveMilitar(form: MilitarForm, current?: Militar | null) {
  return write<Militar>('/api/v1/militares' + (current ? '/' + encodeURIComponent(current.id) : ''), current ? 'PUT' : 'POST', militarPayload(form, current));
}
export function saveEscala(form: EscalaForm, current?: Escala | null) {
  return write<Escala>('/api/v1/escalas' + (current ? '/' + encodeURIComponent(current.id) : ''), current ? 'PUT' : 'POST', escalaPayload(form, current));
}
export function cancelEscala(e: Escala) {
  return write<Escala>('/api/v1/escalas/' + encodeURIComponent(e.id) + '/cancelar', 'POST', { versao: e.versao });
}
