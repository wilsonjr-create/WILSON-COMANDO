'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Image from 'next/image';
import Icon from './Icon';
import { CATEGORIES, localParts, type EventItem } from '../lib/agenda';
import { blankPauta, finalizePauta, finalizationBlock, getPauta, isMeeting, listPautas, pautaCampos, PautaError, savePauta, type Pauta, type PautaCampos, type PautaPagina, type PautaResumo } from '../lib/pautas';
import './pautas.css';

type Target = { id: string; event?: EventItem };
type PrintKind = 'pauta' | 'ata';
type Props = {
  events: EventItem[]; month: string; monthLoading: boolean; monthUnavailable: boolean;
  onMonth: (date: string) => void; onNewMeeting: () => void; onSessionExpired: () => void;
  onDirtyChange: (dirty: boolean) => void; onBusyChange: (busy: boolean) => void; initialEvent?: EventItem | null;
};

const categories = { PEDAGOGICA: 'Reunião pedagógica', DISCIPLINAR: 'Reunião disciplinar', PROFESSORES: 'Reunião dos professores' } as Record<string, string>;
const status = { AGENDADO: 'Agendada', CANCELADO: 'Cancelada', CONCLUIDO: 'Concluída' } as Record<string, string>;
const formatDate = (date: string) => date.split('-').reverse().join('/');
function dateTime(instant: string) {
  const p = localParts(instant);
  return formatDate(p.date) + ' · ' + p.time;
}
function categoryName(category: string) { return categories[category] || CATEGORIES[category as keyof typeof CATEGORIES] || 'Compromisso'; }
const monthLabel = (month: string) => new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(month + '-01T12:00:00Z'));

function PrintDocument({ record, kind }: { record: Pauta; kind: PrintKind }) {
  return <article className="pauta-print-area" id="pauta-print-area">
    <header className="pauta-document-heading">
      <Image src="/brand/wilson-comando.png" alt="Identidade visual do Wilson Comando" width={181} height={181} className="pauta-school-emblem" loading="eager" unoptimized />
      <div><strong>Unidade escolar</strong><h1>{kind === 'pauta' ? 'Pauta de reunião' : 'Ata de reunião'}</h1></div>
    </header>
    <div className="pauta-document-meta">
      <h2>{record.titulo}</h2>
      <p><strong>Categoria:</strong> {categoryName(record.categoria)}</p>
      <p><strong>Data e horário:</strong> {dateTime(record.inicio)} · Horário de Brasília</p>
      {record.fim && <p><strong>Término:</strong> {dateTime(record.fim)}</p>}
      <p><strong>Local:</strong> {record.local || 'Não informado'}</p>
      <p><strong>Situação do documento:</strong> {record.situacao === 'FINALIZADA' ? 'Finalizado' : 'Rascunho'}</p>
      {record.eventoSituacao === 'CANCELADO' && <p><strong>Reunião:</strong> Cancelada na agenda</p>}
    </div>
    <section><h3>Pauta</h3><p className="pauta-document-text">{record.pauta}</p></section>
    {!!record.participantes && <section><h3>Participantes</h3><p className="pauta-document-text">{record.participantes}</p></section>}
    {kind === 'ata' && [
      ['Registro da reunião', record.ata], ['Decisões', record.decisoes], ['Encaminhamentos', record.encaminhamentos],
    ].map(([label, text]) => <section key={label}><h3>{label}</h3><p className="pauta-document-text">{text || 'Não registrado.'}</p></section>)}
    <footer>
      {record.finalizadaEm && <p>Finalizado em {dateTime(record.finalizadaEm)} · {record.finalizadaPor}</p>}
      {!record.finalizadaEm && <p>Última atualização: {dateTime(record.atualizadoEm)} · {record.atualizadoPor}</p>}
      <p>Registro interno · Sem assinatura digital · Versão {record.versao}</p>
    </footer>
  </article>;
}

export default function PautasModule({ events, month, monthLoading, monthUnavailable, onMonth, onNewMeeting, onSessionExpired, onDirtyChange, onBusyChange, initialEvent }: Props) {
  const [tab, setTab] = useState<'month' | 'history'>('month');
  const [category, setCategory] = useState('ALL');
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState<Target | null>(() => initialEvent ? { id: initialEvent.id, event: initialEvent } : null);
  const [record, setRecord] = useState<Pauta | null>(null);
  const [form, setForm] = useState<PautaCampos>(blankPauta);
  const [baseline, setBaseline] = useState<PautaCampos>(blankPauta);
  const [loadedId, setLoadedId] = useState('');
  const [failureId, setFailureId] = useState('');
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const [history, setHistory] = useState<PautaPagina | null>(null);
  const [historyError, setHistoryError] = useState('');
  const [historyRetry, setHistoryRetry] = useState(0);
  const [printKind, setPrintKind] = useState<PrintKind | null>(null);
  const targetId = target?.id;
  const dirty = !!targetId && targetId === loadedId && JSON.stringify(form) !== JSON.stringify(baseline);
  const loading = !!targetId && loadedId !== targetId && failureId !== targetId;

  useEffect(() => {
    onDirtyChange(dirty);
    onBusyChange(busy);
    const warn = (event: BeforeUnloadEvent) => { if (dirty || busy) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('beforeunload', warn); onDirtyChange(false); onBusyChange(false); };
  }, [dirty, busy, onDirtyChange, onBusyChange]);

  useEffect(() => {
    if (!targetId) return;
    const controller = new AbortController();
    getPauta(targetId, controller.signal).then(value => {
      if (controller.signal.aborted) return;
      const fields = value ? pautaCampos(value) : blankPauta();
      setRecord(value); setForm(fields); setBaseline(fields); setLoadedId(targetId); setFailureId('');
      setError(''); setMessage(''); setUncertain(false); setConfirming(false);
    }).catch(e => {
      if (controller.signal.aborted) return;
      if (e instanceof PautaError && e.status === 401) { onSessionExpired(); return; }
      setError(e instanceof Error ? e.message : 'Não foi possível carregar o documento.');
      setFailureId(targetId);
    });
    return () => controller.abort();
  }, [targetId, retry, onSessionExpired]);

  useEffect(() => {
    if (targetId || tab !== 'history') return;
    const controller = new AbortController();
    listPautas(page, controller.signal).then(value => {
      if (controller.signal.aborted) return;
      setHistory(value); setHistoryError('');
    }).catch(e => {
      if (controller.signal.aborted) return;
      if (e instanceof PautaError && e.status === 401) { onSessionExpired(); return; }
      setHistoryError(e instanceof Error ? e.message : 'Não foi possível carregar o histórico.');
    });
    return () => controller.abort();
  }, [targetId, tab, page, historyRetry, onSessionExpired]);

  function canLeave() {
    return !busy && (!dirty || window.confirm('Existem alterações não salvas. Deseja sair sem salvar?'));
  }
  function open(item: Target) {
    if (!canLeave()) return;
    setTarget(item); setRecord(null); setLoadedId(''); setFailureId(''); setError(''); setMessage('');
    setUncertain(false); setConfirming(false); setPrintKind(null);
    if (item.id === targetId) setRetry(n => n + 1);
  }
  function close() {
    if (!canLeave()) return;
    setTarget(null); setRecord(null); setLoadedId(''); setFailureId(''); setError(''); setMessage('');
    setUncertain(false); setConfirming(false); setPrintKind(null); setHistory(null); setHistoryRetry(n => n + 1);
  }
  function reload() {
    if (target && canLeave()) { setLoadedId(''); setFailureId(''); setError(''); setMessage(''); setRetry(v => v + 1); }
  }
  function moveMonth(delta: number) {
    const d = new Date(month + '-01T00:00:00Z');
    d.setUTCMonth(d.getUTCMonth() + delta);
    onMonth(d.toISOString().slice(0, 10));
  }
  function writeError(e: unknown) {
    if (e instanceof PautaError && e.status === 401) { onSessionExpired(); return; }
    setError(e instanceof Error ? e.message : 'Não foi possível confirmar a operação.');
    if (e instanceof PautaError && (e.status === 409 || e.status === 404 || e.status >= 500)) setUncertain(true);
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!target || busy || uncertain || loading || failureId === target.id) return;
    setBusy(true); setError(''); setMessage(''); setConfirming(false);
    try {
      const result = await savePauta(target.id, form, record);
      const fields = pautaCampos(result);
      setRecord(result); setForm(fields); setBaseline(fields);
      setMessage('Rascunho salvo com sucesso.');
    } catch (e) { writeError(e); }
    finally { setBusy(false); }
  }
  async function finish() {
    if (!record || busy || uncertain || finalizationBlock(record, dirty)) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await finalizePauta(record);
      const fields = pautaCampos(result);
      setRecord(result); setForm(fields); setBaseline(fields); setConfirming(false);
      setMessage('Ata finalizada. O registro foi preservado no histórico.');
    } catch (e) { setConfirming(false); writeError(e); }
    finally { setBusy(false); }
  }

  function printInstitutionalDocument() {
    if (!printKind) return;
    const previousTitle = document.title;
    document.title = 'Unidade escolar — ' + (printKind === 'pauta' ? 'Pauta de reunião' : 'Ata de reunião');
    try { window.print(); }
    finally { document.title = previousTitle; }
  }

  const currentEvent = target?.event;
  // A document opened through history may belong to a cancelled meeting or to a past month.
  const title = record?.titulo || currentEvent?.title || 'Pauta e ata';
  const meetingCategory = record?.categoria || currentEvent?.categoria || '';
  const meetingStatus = record?.eventoSituacao || currentEvent?.situacao || '';
  const meetingPlace = record ? record.local : currentEvent?.place;
  const readOnly = !!record && record.situacao === 'FINALIZADA' || meetingStatus === 'CANCELADO' || !isMeeting(meetingCategory);
  const ready = !!target && loadedId === target.id && !loading && failureId !== target.id;
  const finalBlock = record ? finalizationBlock(record, dirty) : 'Salve o rascunho primeiro.';
  const meetings = events.filter(event => isMeeting(event.categoria) && (category === 'ALL' || event.categoria === category)
    && (event.title + ' ' + event.place).toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')));

  return <>
    <div className="pautas-screen">
    <div className="page-heading pauta-page-heading">
      <div><h1>Pautas e reuniões</h1><p>Organize reuniões, registre decisões e preserve as atas.</p></div>
      {!target && <button className="primary" onClick={onNewMeeting}><Icon name="plus"/> Nova reunião</button>}
    </div>
    {!target ? <>
      <div className="pauta-tabs" aria-label="Visualização de reuniões">
        <button className={tab === 'month' ? 'active' : ''} aria-pressed={tab === 'month'} onClick={() => setTab('month')}>Reuniões do mês</button>
        <button className={tab === 'history' ? 'active' : ''} aria-pressed={tab === 'history'} onClick={() => setTab('history')}>Histórico de pautas e atas</button>
      </div>
      {tab === 'month' ? <section className="panel pauta-list">
        <div className="pauta-filter">
          <div className="pauta-month"><button className="icon-button" aria-label="Mês anterior" onClick={() => moveMonth(-1)}><Icon name="left"/></button><strong>{monthLabel(month)}</strong><button className="icon-button" aria-label="Próximo mês" onClick={() => moveMonth(1)}><Icon name="right"/></button></div>
          <label>Categoria<select value={category} onChange={e => setCategory(e.target.value)}><option value="ALL">Todas as reuniões</option>{Object.entries(categories).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Pesquisar reunião<input value={query} onChange={e => setQuery(e.target.value)} placeholder="Nome ou local"/></label>
        </div>
        {monthLoading ? <p role="status" className="empty">Carregando reuniões...</p> : monthUnavailable ? <p className="empty">Não foi possível carregar este mês. Atualize a agenda.</p> : meetings.length === 0 ? <p className="empty">Nenhuma reunião encontrada neste mês.</p> :
          <div className="pauta-rows">{meetings.map(event => <button className="pauta-row" key={event.id} onClick={() => open({ id: event.id, event })}>
            <div className="pauta-row-icon"><Icon name="users"/></div><div className="pauta-row-copy"><strong>{event.title}</strong><span>{categoryName(event.categoria)} · {dateTime(event.inicio)}</span><small>{event.place || 'Local a definir'}</small></div>
            <span className={'pauta-pill ' + (event.situacao === 'CANCELADO' ? 'cancelled' : '')}>{status[event.situacao]}</span><Icon name="right"/></button>)}</div>}
      </section> : <section className="panel pauta-list">
        <div className="pauta-history-head"><h2>Registros salvos</h2><button className="secondary" onClick={() => { setHistory(null); setHistoryError(''); setHistoryRetry(v => v + 1); }}>Atualizar</button></div>
        {historyError ? <p className="auth-feedback error" role="alert">{historyError}</p> : !history || history.pagina !== page ? <p role="status" className="empty">Carregando histórico...</p> :
        history.pautas.length === 0 ? <p className="empty">Nenhuma pauta ou ata cadastrada.</p> : <><div className="pauta-rows">{history.pautas.map((item: PautaResumo) => <button className="pauta-row" key={item.eventoId} onClick={() => open({ id: item.eventoId })}>
          <div className="pauta-row-icon"><Icon name="file"/></div><div className="pauta-row-copy"><strong>{item.titulo}</strong><span>{categoryName(item.categoria)} · {dateTime(item.inicio)}</span><small>{item.eventoSituacao === 'CANCELADO' ? 'Reunião cancelada na agenda' : status[item.eventoSituacao]}</small></div>
          <span className={'pauta-pill ' + (item.situacao === 'FINALIZADA' ? 'finalized' : 'draft')}>{item.situacao === 'FINALIZADA' ? 'Finalizada' : 'Rascunho'}</span><Icon name="right"/></button>)}</div>
          <div className="pauta-pagination"><button className="secondary" disabled={page === 0} onClick={() => setPage(v => v - 1)}>Anterior</button><span>Página {page + 1} de {history.totalPaginas} · {history.total} registros</span><button className="secondary" disabled={page + 1 >= history.totalPaginas} onClick={() => setPage(v => v + 1)}>Próxima</button></div></>}
      </section>}
    </> : <section className="panel pauta-editor">
      <button className="text-button" disabled={busy} onClick={close}><Icon name="left"/> Voltar às reuniões</button>
      <div className="pauta-editor-head"><div><h2>{title}</h2>{meetingCategory && <p>{categoryName(meetingCategory)} · {record ? dateTime(record.inicio) : currentEvent ? dateTime(currentEvent.inicio) : ''}</p>}{meetingPlace && <p>{meetingPlace}</p>}</div>
        {ready && <span className={'pauta-pill ' + (record?.situacao === 'FINALIZADA' ? 'finalized' : 'draft')}>{record?.situacao === 'FINALIZADA' ? 'Ata finalizada' : record ? 'Rascunho' : readOnly ? 'Sem pauta' : 'Nova pauta'}</span>}</div>
      {loading && <p role="status" className="empty">Carregando pauta e ata...</p>}
      {error && <p role="alert" className="auth-feedback error">{error}</p>}
      {message && <p role="status" className="auth-feedback success">{message}</p>}
      {(failureId === target.id || uncertain) && <button className="secondary" disabled={busy} onClick={reload}>Reabrir registro</button>}
      {ready && !record && readOnly ? <p className="empty">Esta reunião não possui uma pauta e não permite criar um novo registro.</p> : ready && <>
        {readOnly && <div className="pauta-lock"><Icon name="shield"/><span>{record?.situacao === 'FINALIZADA' ? 'Ata finalizada. Consulte ou imprima o documento; alterações estão bloqueadas.' : 'Registro somente para consulta: a reunião foi cancelada ou mudou de categoria.'}</span></div>}
        <form className="pauta-form" onSubmit={save}>
          <fieldset disabled={busy || readOnly || uncertain || confirming}>
            {([
              ['pauta', 'Pauta da reunião', 'Escreva um tópico por linha.', 10000, 5],
              ['participantes', 'Participantes', 'Nomes dos participantes, um por linha.', 6000, 3],
              ['ata', 'Ata — registro da reunião', 'Registre os assuntos discutidos e as ocorrências relevantes.', 20000, 6],
              ['decisoes', 'Decisões', 'Registre as decisões tomadas.', 10000, 3],
              ['encaminhamentos', 'Encaminhamentos', 'Informe as próximas ações, responsáveis e prazos.', 10000, 3],
            ] as const).map(([field,label,placeholder,max,rows]) => <label key={field}>{label}{field === 'pauta' ? ' *' : ''}<textarea value={form[field]} onChange={e => setForm(v => ({ ...v, [field]: e.target.value }))} maxLength={max} rows={rows} required={field === 'pauta'} placeholder={placeholder}/></label>)}
          </fieldset>
          {!readOnly && <div className="pauta-save-row"><button type="submit" className="primary" disabled={busy || uncertain || confirming}>{busy && !confirming ? 'Salvando...' : 'Salvar rascunho'}</button><span role="status">{dirty ? 'Alterações não salvas' : record ? 'Documento salvo' : 'Preencha a pauta e salve.'}</span></div>}
        </form>
        {record && <div className="pauta-document-actions">
          <button className="secondary" disabled={dirty || busy || uncertain} onClick={() => setPrintKind('pauta')}>Imprimir / PDF da pauta</button>
          <button className="secondary" disabled={dirty || busy || uncertain || !record.ata?.trim()} onClick={() => setPrintKind('ata')}>Imprimir / PDF da ata</button>
          {!readOnly && !confirming && <button className="primary" disabled={!!finalBlock || busy || uncertain} onClick={() => setConfirming(true)}>Finalizar ata</button>}
          {!readOnly && finalBlock && <span className="pauta-hint">{finalBlock}</span>}
        </div>}
        {confirming && <div className="pauta-confirm"><strong>Finalizar a ata?</strong><p>Depois de finalizar, o conteúdo e os dados da reunião não poderão ser editados. Confira o texto antes de confirmar.</p><div><button className="secondary" disabled={busy} onClick={() => setConfirming(false)}>Voltar</button><button className="primary" disabled={busy || !!finalBlock || uncertain} onClick={finish}>{busy ? 'Finalizando...' : 'Confirmar finalização'}</button></div></div>}
      </>}
    </section>}
    </div>
    {printKind && record && <div className="pauta-print-overlay" role="dialog" aria-modal="true" aria-label="Visualização do documento para impressão">
      <div className="pauta-print-controls"><button autoFocus className="secondary" onClick={() => setPrintKind(null)}>Voltar ao documento</button><button className="primary" onClick={printInstitutionalDocument}>Imprimir / salvar em PDF</button></div>
      <PrintDocument record={record} kind={printKind}/>
    </div>}
  </>;
}
