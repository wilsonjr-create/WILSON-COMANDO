import { CATEGORIES, localParts, type Category, type EventForm } from './agenda';

export const LIMITE_PEDIDO = 600;
export const ASSISTENTE_ENDPOINT = '/api/v1/assistente/proposta-evento';
export type PropostaEvento = { titulo: string; categoria: Category; inicio: string; fim: string | null; local: string | null };
export type PropostaMilitar = { nome: string; postoGraduacao: string; ativo: true };
export type RespostaAssistente =
  | { situacao: 'PROPOSTA_MILITAR'; mensagem: string; proposta: PropostaMilitar }
  | { situacao: 'PROPOSTA'; mensagem: string; proposta: PropostaEvento }
  | { situacao: 'PRECISA_ESCLARECER' | 'FORA_ESCOPO'; mensagem: string; proposta: null };

export class AssistenteError extends Error {
  constructor(public readonly status: number, mensagem: string) { super(mensagem); }
}
export function mensagemErro(status: number) {
  switch (status) {
    case 400: return 'Digite um pedido com até 600 caracteres.';
    case 401: return 'Sua sessão expirou. Entre novamente.';
    case 403: return 'A operação não foi autorizada. Entre novamente se necessário.';
    case 405: return 'Operação não permitida.';
    case 413: return 'O pedido é muito longo.';
    case 415: return 'O formato do pedido não é válido.';
    case 429: return 'A assistente está ocupada. Aguarde alguns instantes e tente novamente.';
    case 502: return 'A resposta da assistente não pôde ser validada. Reformule o pedido.';
    case 504: return 'A assistente demorou para responder. Tente novamente ou use a agenda manual.';
    default: return 'A assistente está desativada ou indisponível. O cadastro manual continua disponível.';
  }
}
function invalida(): never { throw new AssistenteError(502, mensagemErro(502)); }
function objeto(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function textoEvento(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 160 && !/\p{Cc}/u.test(value);
}
function minutoUtc(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00(?:\.0{1,9})?Z$/.test(value)) return false;
  const millis = Date.parse(value);
  return Number.isFinite(millis) && new Date(millis).toISOString().slice(0, 19) === value.slice(0, 19);
}
export function validarResposta(data: unknown): RespostaAssistente {
  if (!objeto(data) || !['PROPOSTA', 'PROPOSTA_MILITAR', 'PRECISA_ESCLARECER', 'FORA_ESCOPO'].includes(String(data.situacao))
    || typeof data.mensagem !== 'string' || !data.mensagem.trim() || data.mensagem.length > 500) return invalida();
  if (data.situacao === 'PRECISA_ESCLARECER' || data.situacao === 'FORA_ESCOPO') {
    if (data.proposta !== null) return invalida();
    return { situacao: data.situacao, mensagem: data.mensagem, proposta: null };
  }
  if (data.situacao === 'PROPOSTA_MILITAR') {
    const p = data.proposta;
    if (!objeto(p) || Object.keys(p).length !== 3 || !textoEvento(p.nome) || p.nome.length > 120 ||
      !textoEvento(p.postoGraduacao) || p.postoGraduacao.length > 60 || p.ativo !== true) return invalida();
    return { situacao: 'PROPOSTA_MILITAR', mensagem: data.mensagem,
      proposta: { nome: p.nome.trim(), postoGraduacao: p.postoGraduacao.trim(), ativo: true } };
  }
  if (data.situacao !== 'PROPOSTA') return invalida();
  const p = data.proposta;
  if (!objeto(p) || !textoEvento(p.titulo) || typeof p.categoria !== 'string'
    || !Object.hasOwn(CATEGORIES, p.categoria) || !minutoUtc(p.inicio)
    || (p.fim !== null && (!minutoUtc(p.fim) || Date.parse(p.fim) <= Date.parse(p.inicio)))
    || (p.local !== null && !textoEvento(p.local))) return invalida();
  return { situacao: 'PROPOSTA', mensagem: data.mensagem,
    proposta: { titulo: p.titulo.trim(), categoria: p.categoria as Category, inicio: p.inicio,
      fim: p.fim, local: p.local === null ? null : p.local.trim() } };
}
export function propostaParaFormulario(proposta: PropostaEvento): EventForm {
  const inicio = localParts(proposta.inicio);
  const fim = proposta.fim ? localParts(proposta.fim) : null;
  return { title: proposta.titulo, category: proposta.categoria, date: inicio.date, time: inicio.time,
    endDate: fim?.date || '', endTime: fim?.time || '', place: proposta.local || '', description: '' };
}
