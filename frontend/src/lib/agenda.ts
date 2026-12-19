export const TIME_ZONE = 'America/Sao_Paulo';
export const CATEGORIES = { EVENTO: 'Evento', PEDAGOGICA: 'Pedagógica', DISCIPLINAR: 'Disciplinar', PROFESSORES: 'Professores' } as const;
export type Category = keyof typeof CATEGORIES;
export type Status = 'AGENDADO' | 'CONCLUIDO' | 'CANCELADO';
export type EventRecord = {
  id: string; titulo: string; descricao: string | null; categoria: Category;
  inicio: string; fim: string | null; local: string | null; situacao: Status; versao: number;
};
export type EventForm = { title: string; date: string; time: string; endDate: string; endTime: string; category: Category; place: string; description: string };
export type EventItem = EventRecord & { title: string; date: string; time: string; type: string; place: string };

const clock = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
export function localParts(instant: string | Date) {
  const values = Object.fromEntries(clock.formatToParts(new Date(instant)).map(p => [p.type, p.value]));
  return { date: values.year + '-' + values.month + '-' + values.day, time: values.hour + ':' + values.minute, second: values.second };
}
export function localInstant(date: string, time: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) throw new Error('Informe uma data e um horário válidos.');
  const desired = Date.parse(date + 'T' + time + ':00Z');
  if (!Number.isFinite(desired)) throw new Error('Data ou horário inválido.');
  let guess = desired;
  // Convert civil time using the actual configured time-zone rules, not the computer's zone.
  for (let i = 0; i < 4; i++) {
    const parts = localParts(new Date(guess));
    if (parts.date === date && parts.time === time) return new Date(guess).toISOString();
    const represented = Date.parse(parts.date + 'T' + parts.time + ':' + parts.second + 'Z');
    guess += desired - represented;
  }
  throw new Error('Horário inválido no fuso de Brasília.');
}
export function addDays(date: string, days: number) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function monthRange(month: string) {
  const start = month + '-01';
  const end = new Date(start + 'T00:00:00Z');
  end.setUTCMonth(end.getUTCMonth() + 1);
  return { de: localInstant(start, '00:00'), ate: localInstant(end.toISOString().slice(0, 10), '00:00') };
}
export function normalizeEvent(e: EventRecord): EventItem {
  const p = localParts(e.inicio);
  return { ...e, title: e.titulo, date: p.date, time: p.time, type: CATEGORIES[e.categoria], place: e.local || '' };
}
export function makeForm(event: EventItem): EventForm {
  const end = event.fim ? localParts(event.fim) : null;
  return { title: event.title, date: event.date, time: event.time, endDate: end?.date || '', endTime: end?.time || '',
    category: event.categoria, place: event.place, description: event.descricao || '' };
}
export function payload(form: EventForm, version?: number) {
  if (!form.title.trim()) throw new Error('Informe o título.');
  if (!!form.endDate !== !!form.endTime) throw new Error('Preencha a data e o horário de término, ou deixe ambos vazios.');
  const inicio = localInstant(form.date, form.time);
  const fim = form.endDate ? localInstant(form.endDate, form.endTime) : null;
  if (fim && Date.parse(fim) <= Date.parse(inicio)) throw new Error('O término deve ser posterior ao início.');
  return { titulo: form.title.trim(), descricao: form.description.trim() || null, categoria: form.category,
    inicio, fim, local: form.place.trim() || null, ...(version !== undefined ? { versao: version } : {}) };
}

export class AgendaError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
const endpoint = '/api/v1/eventos';
const options = { cache: 'no-store' as const, credentials: 'same-origin' as const };
async function checked(response: Response) {
  if (response.ok) return response;
  let message = response.status === 401 ? 'Sua sessão expirou. Entre novamente.'
    : response.status === 403 ? 'A operação não foi autorizada. Confira sua sessão.'
    : response.status === 409 ? 'Outro acesso alterou este evento. Feche e abra novamente antes de editar.'
    : response.status >= 500 ? 'Não foi possível confirmar a operação. Atualize a agenda antes de repetir.' : 'Não foi possível concluir a operação. Tente atualizar a agenda.';
  if (response.status === 400 || response.status === 409) {
    try {
      const data = await response.json();
      const field = data.campos && Object.values(data.campos).find(v => typeof v === 'string');
      if (typeof field === 'string') message = field;
      else if (typeof data.detail === 'string') message = data.detail;
    } catch { /* status fallback */ }
  }
  throw new AgendaError(response.status, message);
}
async function request(url: string, init: RequestInit = {}) {
  try { return await checked(await fetch(url, { ...options, ...init })); }
  catch (e) {
    if (e instanceof AgendaError || (e instanceof Error && e.name === 'AbortError')) throw e;
    throw new AgendaError(503, 'Não foi possível confirmar a resposta do servidor. Atualize a agenda antes de repetir a operação.');
  }
}
type EventPage = { eventos: EventRecord[]; pagina: number; totalPaginas: number };
async function pages(path: string, query: Record<string, string>, signal?: AbortSignal): Promise<EventItem[]> {
  const results = new Map<string, EventItem>();
  // Retrieve every page. Never silently truncate the calendar or the alert count.
  for (let page = 0; page < 100; page++) {
    const params = new URLSearchParams({ ...query, pagina: String(page), tamanho: '100' });
    const response = await request(path + '?' + params, { signal });
    const data = await response.json() as EventPage;
    if (!Array.isArray(data.eventos) || data.pagina !== page || !Number.isInteger(data.totalPaginas)) throw new AgendaError(502, 'Resposta inválida da agenda.');
    for (const event of data.eventos) results.set(event.id, normalizeEvent(event));
    if (page + 1 >= data.totalPaginas) return [...results.values()].sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));
  }
  throw new AgendaError(502, 'Há muitos compromissos para o período. Escolha outro mês.');
}
export function listEvents(de: string, ate: string, signal?: AbortSignal) {
  return pages(endpoint, { de, ate }, signal);
}
export function listAlerts(signal?: AbortSignal) {
  return pages(endpoint + '/alertas', {}, signal);
}
async function write(path: string, method: 'POST' | 'PUT', data?: unknown): Promise<EventItem> {
  const csrf = await (await request('/api/v1/auth/csrf')).json();
  if (csrf.headerName !== 'X-CSRF-TOKEN' || typeof csrf.token !== 'string' || !csrf.token) throw new AgendaError(502, 'Não foi possível confirmar o token de segurança.');
  const response = await request(path, {
    method, headers: { 'X-CSRF-TOKEN': csrf.token, ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
  });
  return normalizeEvent(await response.json() as EventRecord);
}
export function saveEvent(form: EventForm, existing?: EventItem) {
  return write(existing ? endpoint + '/' + existing.id : endpoint, existing ? 'PUT' : 'POST', payload(form, existing?.versao));
}
export function cancelEvent(event: EventItem) {
  return write(endpoint + '/' + event.id + '/cancelar?versao=' + event.versao, 'POST');
}
