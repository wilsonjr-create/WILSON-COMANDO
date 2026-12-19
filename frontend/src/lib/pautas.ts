export type PautaCampos = {
  pauta: string; participantes: string; ata: string; decisoes: string; encaminhamentos: string;
};
export type PautaResumo = {
  eventoId: string; titulo: string; categoria: string; inicio: string; eventoSituacao: string;
  situacao: 'RASCUNHO' | 'FINALIZADA'; versao: number; atualizadoEm: string;
};
export type Pauta = PautaResumo & {
  fim: string | null; local: string | null; pauta: string; participantes: string | null; ata: string | null;
  decisoes: string | null; encaminhamentos: string | null; criadoEm: string; criadoPor: string;
  atualizadoPor: string; finalizadaEm: string | null; finalizadaPor: string | null;
};
export type PautaPagina = { pautas: PautaResumo[]; pagina: number; tamanho: number; total: number; totalPaginas: number };
export const blankPauta = (): PautaCampos => ({ pauta: '', participantes: '', ata: '', decisoes: '', encaminhamentos: '' });
export function pautaCampos(record: Pauta): PautaCampos {
  return { pauta: record.pauta, participantes: record.participantes || '', ata: record.ata || '',
    decisoes: record.decisoes || '', encaminhamentos: record.encaminhamentos || '' };
}
export function pautaPayload(form: PautaCampos, version?: number) {
  if (!form.pauta.trim()) throw new Error('Informe pelo menos um tópico da pauta.');
  return {
    pauta: form.pauta.trim(), participantes: form.participantes.trim() || null, ata: form.ata.trim() || null,
    decisoes: form.decisoes.trim() || null, encaminhamentos: form.encaminhamentos.trim() || null,
    ...(version !== undefined ? { versao: version } : {}),
  };
}
export function isMeeting(category: string) {
  return ['PEDAGOGICA', 'DISCIPLINAR', 'PROFESSORES'].includes(category);
}
export function finalizationBlock(record: Pauta, dirty: boolean, now = Date.now()): string | null {
  if (record.situacao === 'FINALIZADA') return 'Ata finalizada.';
  if (record.eventoSituacao === 'CANCELADO' || !isMeeting(record.categoria)) return 'A reunião não permite alterações.';
  if (dirty) return 'Salve as alterações antes de finalizar.';
  if (!record.participantes?.trim() || !record.ata?.trim()) return 'Preencha e salve os participantes e o texto da ata.';
  if (Date.parse(record.inicio) > now) return 'A ata pode ser finalizada após o início da reunião.';
  return null;
}
export function greetingAt(hour: number) { return hour < 12 && hour >= 5 ? 'Bom dia' : hour < 18 && hour >= 12 ? 'Boa tarde' : 'Boa noite'; }

export class PautaError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
const endpoint = '/api/v1/pautas';
const baseOptions = { cache: 'no-store' as const, credentials: 'same-origin' as const };
async function request(url: string, init: RequestInit = {}, allow404 = false): Promise<Response | null> {
  let response: Response;
  try { response = await fetch(url, { ...baseOptions, ...init }); }
  catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw e;
    throw new PautaError(503, 'Não foi possível confirmar a operação. Reabra o registro antes de tentar novamente.');
  }
  if (response.ok) return response;
  if (allow404 && response.status === 404) return null;
  let message = response.status === 401 ? 'Sua sessão expirou. Entre novamente.'
    : response.status === 403 ? 'Seu acesso não autoriza esta operação.'
    : response.status === 409 ? 'O registro foi alterado. Reabra para consultar a versão atual.'
    : response.status >= 500 ? 'Não foi possível confirmar a operação. Reabra o registro antes de tentar novamente.'
    : 'Não foi possível concluir a operação.';
  if (response.status === 400 || response.status === 409 || response.status === 404) {
    try {
      const data = await response.json();
      const field = data.campos && Object.values(data.campos).find(v => typeof v === 'string');
      if (typeof field === 'string') message = field;
      else if (typeof data.detail === 'string') message = data.detail;
    } catch { /* use status-based message */ }
  }
  throw new PautaError(response.status, message);
}
function parseRecord(data: unknown): Pauta {
  const d = data as Pauta;
  if (!d || typeof d.eventoId !== 'string' || typeof d.titulo !== 'string' || typeof d.pauta !== 'string'
    || !Number.isSafeInteger(d.versao) || !['RASCUNHO', 'FINALIZADA'].includes(d.situacao)
    || !Number.isFinite(Date.parse(d.inicio))) throw new PautaError(502, 'Resposta inválida do registro.');
  return d;
}
export async function getPauta(id: string, signal?: AbortSignal): Promise<Pauta | null> {
  const r = await request(endpoint + '/' + encodeURIComponent(id), { signal }, true);
  return r ? parseRecord(await r.json()) : null;
}
export async function listPautas(pagina: number, signal?: AbortSignal): Promise<PautaPagina> {
  const r = await request(endpoint + '?' + new URLSearchParams({ pagina: String(pagina), tamanho: '20' }), { signal });
  const d = await r!.json() as PautaPagina;
  if (!Array.isArray(d.pautas) || d.pagina !== pagina || !Number.isSafeInteger(d.totalPaginas)) {
    throw new PautaError(502, 'Resposta inválida do histórico.');
  }
  return d;
}
async function write(path: string, method: 'POST' | 'PUT', body: unknown) {
  const csrf = await (await request('/api/v1/auth/csrf'))!.json();
  if (csrf.headerName !== 'X-CSRF-TOKEN' || typeof csrf.token !== 'string' || !csrf.token) {
    throw new PautaError(502, 'Não foi possível obter o token de segurança.');
  }
  const r = await request(path, { method, headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrf.token },
    body: JSON.stringify(body) });
  return parseRecord(await r!.json());
}
export function savePauta(id: string, form: PautaCampos, existing?: Pauta | null) {
  return write(endpoint + '/' + encodeURIComponent(id), existing ? 'PUT' : 'POST', pautaPayload(form, existing?.versao));
}
export function finalizePauta(record: Pauta) {
  return write(endpoint + '/' + encodeURIComponent(record.eventoId) + '/finalizar', 'POST', { versao: record.versao });
}
