import { addDays, localInstant, localParts, type Category } from '../../lib/agenda';
import { LIMITE_PEDIDO, type RespostaAssistente } from '../../lib/assistente-contract';

// Deterministic Portuguese command interpreter. No LLM, external APIs, DB or execution.
const clarify = (mensagem: string): RespostaAssistente => ({ situacao: 'PRECISA_ESCLARECER', mensagem, proposta: null });
const outside = (): RespostaAssistente => ({ situacao: 'FORA_ESCOPO', mensagem: 'Posso preparar um novo evento ou um cadastro de militar, um por vez. Não altero nem excluo registros.', proposta: null });
// Fold Portuguese accents without changing source offsets; preserve the original spelling in proposals.
const fold = (s: string) => s.replace(/[A-ZÀ-ÖØ-öø-ÿ]/g, c => c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase());
const clean = (s: string) => s.replace(/^[\s,.:;!?-]+|[\s,.:;!?-]+$/g, '').replace(/\s+/g, ' ');
const titleCase = (s: string) => s.charAt(0).toLocaleUpperCase('pt-BR') + s.slice(1);
const blank = (s: string, at: number, len: number) => s.slice(0, at) + ' '.repeat(len) + s.slice(at + len);
const intent = /^(?:por favor,?\s+)?(?:(?:quero|preciso|gostaria de|pode|poderia)\s+)?(agende|agendar|marque|marcar|crie|criar|cadastre|cadastrar|registre|registrar|adicione|adicionar|inclua|incluir)\s+/;
const otherAction = /\b(?:exclu\w*|apag\w*|cancel\w*|alter\w*|edit\w*|desativ\w*|inativ\w*|remov\w*|ignore|ignorar|execute|executar|consulte|consultar|liste|listar|escale|escalar|transfira|transcrever)\b/;
const moreAction = /\b(?:agende|agendar|marque|marcar|crie|criar|cadastre|cadastrar|registre|registrar|adicione|adicionar|inclua|incluir)\b/;

const ranks: Array<[string, string]> = [
  ['(?:terceir[oa]|3[º°o]?)[ -]*(?:sargento|sgt)', '3º Sargento'],
  ['(?:segund[oa]|2[º°o]?)[ -]*(?:sargento|sgt)', '2º Sargento'],
  ['(?:primeir[oa]|1[º°o]?)[ -]*(?:sargento|sgt)', '1º Sargento'],
  ['(?:segund[oa]|2[º°o]?)[ -]*(?:tenente|ten)', '2º Tenente'],
  ['(?:primeir[oa]|1[º°o]?)[ -]*(?:tenente|ten)', '1º Tenente'],
  ['tenente[ -]coronel|ten[ -]cel', 'Tenente-Coronel'],
  ['subtenente|sub[ -]?ten|st', 'Subtenente'],
  ['aspirante(?:[ -]a[ -]oficial)?', 'Aspirante a Oficial'],
  ['soldad[oa]|sd', 'Soldado'], ['cabo|cb', 'Cabo'],
  ['sargento|sgt', 'Sargento'], ['tenente|ten', 'Tenente'],
  ['capitao|capita|cap', 'Capitão'], ['major|maj', 'Major'], ['coronel|cel', 'Coronel'],
];
const rankPattern = new RegExp('(?<![a-z0-9])(?:' + ranks.map(([r]) => '(?:'+r+')').join('|') + ')(?![a-z0-9])', 'g');
function military(body: string): RespostaAssistente {
  let s = clean(body.replace(/^(?:o|a|um|uma)\s+/i, '').replace(/^militar\s*/i, ''));
  const f = fold(s);
  if (/\b(?:cpf|rg|matricula|telefone|email|senha|inativo|inativa|turno|escala|amanha|hoje)\b/.test(f))
    return clarify('Informe apenas nome e posto ou graduação do novo militar.');
  const matches = [...f.matchAll(rankPattern)];
  if (matches.length !== 1) return clarify('Informe um único posto ou graduação. Ex.: cadastre o militar João da Silva, posto 3º Sargento.');
  const m = matches[0], at = m.index!;
  const rank = ranks.find(([r]) => new RegExp('^(?:'+r+')$').test(m[0]))?.[1];
  if (!rank) return clarify('Informe o posto ou graduação.');
  // Accept rank before or after the name (optionally with explicit field labels).
  const before = clean(s.slice(0, at).replace(/(?:[,\s]+(?:com\s+)?(?:posto(?:\/graduação)?|graduação|patente)\s*:?\s*)$/iu, ''));
  const after = clean(s.slice(at + m[0].length));
  if (before && after && !/^(?:posto|graduação|patente)\s*:?$/iu.test(before)) return clarify('Separe nome e posto. Ex.: cadastre militar João da Silva, posto Cabo.');
  s = clean((after || before).replace(/^(?:nome\s*:?\s+|chamad[oa]\s+|militar\s+|o\s+|a\s+)/i, ''));
  if (s.length > 120 || !/^[\p{L}]+(?:[ '-][\p{L}]+)+$/u.test(s) || /\b(?:e|mais um|dois|duas|nome|posto|graduacao|militares|militar|ou|tambem)\b/.test(fold(s)))
    return clarify('Informe o nome completo de um militar e seu posto ou graduação.');
  return { situacao: 'PROPOSTA_MILITAR', mensagem: 'Confira o nome e a graduação. O cadastro será feito somente após sua confirmação.', proposta: { nome: s, postoGraduacao: rank, ativo: true } };
}

const months = ['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const days = ['domingo','segunda','terca','quarta','quinta','sexta','sabado'];
const datePattern = new RegExp('(?<![a-z0-9/])(?:(?:para|no|na|em|de)\\s+)?(?:dia\\s+)?(depois de amanha|amanha|hoje|\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?|\\d{1,2} de (?:'+months.join('|')+')(?: de \\d{4})?|(?:proxim[oa]\\s+)?(?:'+days.join('|')+')(?:-feira)?)(?![a-z0-9/])','g');
const two = (n: number) => String(n).padStart(2,'0');
function checkedDate(y: number,m: number,d: number) {
  if (y < 2000 || y > 2100) return null;
  const value = y+'-'+two(m)+'-'+two(d);
  const parsed = new Date(value+'T00:00:00Z');
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0,10) === value ? value : null;
}
function civilDate(raw: string, today: string) {
  if (raw === 'hoje') return today;
  if (raw === 'amanha') return addDays(today,1);
  if (raw === 'depois de amanha') return addDays(today,2);
  const weekday = days.indexOf(raw.replace(/^proxim[oa]\s+/, '').replace(/-feira$/, ''));
  if (weekday >= 0) {
    const current = new Date(today+'T00:00:00Z').getUTCDay();
    return addDays(today, (weekday-current+7)%7 || 7);
  }
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
  if (iso) return checkedDate(+iso[1],+iso[2],+iso[3]);
  const numeric = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(raw);
  const long = /^(\d{1,2}) de ([a-z]+)(?: de (\d{4}))?$/.exec(raw);
  if (!numeric && !long) return null;
  const m = numeric ? +numeric[2] : months.indexOf(long![2])+1;
  const d = +(numeric || long)![1], year = (numeric || long)![3];
  if (year && year.length !== 4) return null;
  // Dates without year use the current year. Never silently roll a past date forward.
  return checkedDate(year ? +year : +today.slice(0,4),m,d);
}
const timePattern = /(?<![a-z0-9:])(?:(as|das|ate|de|a)\s+)?(\d{1,2})(?:(?::(\d{1,2})|h\s*(\d{1,2})?|\s+horas?)(?![a-z0-9:])|(?![a-z0-9:]))(?:\s+da\s+(manha|tarde|noite))?(?![a-z0-9:])/g;
function event(body: string, now: Date): RespostaAssistente {
  let rest = body;
  const dateMatches = [...fold(rest).matchAll(datePattern)];
  if (dateMatches.length !== 1) return clarify('Informe uma única data: amanhã, próxima segunda ou DD/MM/AAAA.');
  const today = localParts(now).date, dm = dateMatches[0], date = civilDate(dm[1], today);
  if (!date || date < today) return clarify('Confira a data: ela deve existir e não pode estar no passado. Use DD/MM/AAAA.');
  rest = blank(rest, dm.index!, dm[0].length);
  const times = [...fold(rest).matchAll(timePattern)].filter(m => m[1] || /[:h]|horas?|da (?:manha|tarde|noite)/.test(m[0]));
  if (times.length < 1 || times.length > 2) return clarify('Informe o horário em formato de 24 horas. Ex.: às 09:00 ou das 08:00 às 10:00.');
  if (times.length === 2) {
    const between = fold(rest.slice(times[0].index! + times[0][0].length, times[1].index!)).trim();
    if (between || !['das','de','as'].includes(times[0][1]) || !['as','ate','a'].includes(times[1][1]) ||
      (times[0][5] || times[1][5])) return clarify('Para um intervalo, use das 08:00 às 10:00 (mesmo dia, formato de 24 horas).');
  }
  const values: string[] = [];
  for (const m of times) {
    let h = +m[2]; const min = +(m[3] || m[4] || '0');
    if (m[5]) {
      if (h < 1 || h > 12 || (m[5] === 'manha' && h === 12) || (m[5] === 'noite' && (h < 6 || h === 12)) || (m[5] === 'tarde' && h > 6 && h !== 12)) return clarify('Informe o horário no formato de 24 horas.');
      if (m[5] !== 'manha' && h < 12) h += 12;
    }
    if (h > 23 || min > 59 || (m[3] && m[3].length !== 2)) return clarify('Horário inválido. Use HH:MM, de 00:00 a 23:59.');
    values.push(two(h)+':'+two(min));
    rest = blank(rest, m.index!, m[0].length);
  }
  if (values.length === 1 && ['das','de','ate','a'].includes(times[0][1])) return clarify('Informe o horário completo de início e, se desejar, término.');
  if (/\d|\b(?:ou|ate|meia|meio-dia|manha|tarde|noite|horas?|dia|semana|mes|dias|semanas|meses)\b/.test(fold(rest)))
    return clarify('Há informações de data ou horário que não consegui interpretar. Escreva a data e os horários completos.');
  const inicio = localInstant(date,values[0]), fim = values[1] ? localInstant(date,values[1]) : null;
  if (Date.parse(inicio) <= +now || (fim && Date.parse(fim) <= Date.parse(inicio))) return clarify('O início deve ser futuro e o término posterior ao início. Confira os horários.');
  rest = clean(rest.replace(/^(?:um|uma|o|a)\s+/i,''));
  // Explicit local label or ordinary preposition after the event title.
  const location = /\s+(?:local\s*:\s*|no\s+|na\s+|em\s+)(.+)$/i.exec(rest);
  let local: string | null = null;
  if (location) {
    local = clean(location[1]);
    rest = clean(rest.slice(0,location.index));
    if (!local || local.length > 160 || /\b(?:ou|tambem)\b/.test(fold(local))) return clarify('Informe um único local, ou deixe o local em branco.');
  }
  if (rest.length < 3 || rest.length > 160 || /^(?:evento|reuniao|compromisso)$/.test(fold(rest)) ||
      !/\p{L}/u.test(rest) || /\b(?:ou|tambem|e depois|e outra|e outro)\b/.test(fold(rest))) return clarify('Informe um título específico para o compromisso.');
  const cats: Category[] = [];
  const normalized = fold(rest);
  if (/\bpedagogic[oa]s?\b/.test(normalized)) cats.push('PEDAGOGICA');
  if (/\bdisciplinar(?:es)?\b/.test(normalized)) cats.push('DISCIPLINAR');
  if (/\bprofessor(?:es|as)?\b/.test(normalized)) cats.push('PROFESSORES');
  if (cats.length > 1) return clarify('Identifique uma única categoria: pedagógica, disciplinar ou professores.');
  return { situacao:'PROPOSTA', mensagem:'Confira os detalhes no formulário. Nada foi cadastrado ainda.', proposta:{ titulo:titleCase(rest), categoria:cats[0] || 'EVENTO', inicio, fim, local } };
}

export function interpretCommand(input: string, now = new Date()): RespostaAssistente {
  if (!input.trim() || input.length > LIMITE_PEDIDO || /[\p{Cc}\p{Cf}]/u.test(input)) return clarify('Escreva um único pedido de até 600 caracteres, em uma linha.');
  const s = input.normalize('NFC').trim().replace(/\s+/g,' ');
  const f = fold(s);
  if (otherAction.test(f) || /\b(?:nao|nunca|sem cadastrar|e depois|em seguida|tambem)\b/.test(f) || /[;\n<>={}\[\]\\/]/.test(f.replace(/\d{1,2}\/\d{1,2}(?:\/\d{2,4})?/g,''))) return outside();
  const m = intent.exec(f);
  if (!m) return outside();
  const body = clean(s.slice(m[0].length));
  const b = fold(body);
  if (!body || moreAction.test(b)) return outside();
  if (/\b(?:militares|dois militares|duas pessoas)\b/.test(b)) return clarify('Cadastre um militar por vez.');
  const militaryIntent = /^(?:(?:o|a|um|uma)\s+)?militar\b/.test(b) ||
    (/^(?:cadast|registr|adicion|inclu)/.test(m[1]) && [...b.matchAll(rankPattern)].length > 0 && !/\b(?:reuniao|evento|compromisso)\b/.test(b));
  if (militaryIntent) {
    if (/^(?:agend|marqu)/.test(m[1])) return outside();
    return military(body);
  }
  if (/^(?:(?:o|a|um|uma)\s+)?(?:escala|turno|documento|arquivo|usuario|aluno|professor|senha|conta|relatorio)\b/.test(b)) return outside();
  // Explicit create/schedule command, but only for a dated appointment.
  return event(body,now);
}
