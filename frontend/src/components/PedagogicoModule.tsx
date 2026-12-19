'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Icon from './Icon';
import { localParts } from '../lib/agenda';
import {
  PEDAGOGICO_CATEGORIAS, PEDAGOGICO_MESES, PEDAGOGICO_SITUACOES,
  activityCounts, activityFields, calendarCounts, closeActivity, completionRate, defaultActivity,
  formatCivil, formatPeriod, intersects, listActivities, monthBounds, PedagogicoError, saveActivity, searchActivities,
  type Atividade, type AtividadeForm, type CategoriaPedagogica, type ContagemDia, type SituacaoPedagogica,
} from '../lib/pedagogico';
import './pedagogico.css';

type Props = { onSessionExpired: () => void; onChanged: () => void; onDirtyChange: (dirty: boolean) => void; onBusyChange: (busy: boolean) => void };
type Editor = { value: Atividade | null };
const statuses = Object.keys(PEDAGOGICO_SITUACOES) as SituacaoPedagogica[];
const weekdays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const perPage = 20;
const plural = (n: number) => n === 1 ? 'atividade' : 'atividades';
const zeroCounts: ContagemDia = { PLANEJADA: 0, CONCLUIDA: 0, CANCELADA: 0 };
const dayLabel = (counts: ContagemDia) => statuses.filter(s => counts[s]).map(s => counts[s] + ' ' + PEDAGOGICO_SITUACOES[s].toLocaleLowerCase('pt-BR') + (counts[s] === 1 ? '' : 's')).join(', ');
const statusClass = (status: SituacaoPedagogica) => status.toLowerCase();
function Dots({ counts }: { counts: ContagemDia }) {
  return <span className="pedag-dots" aria-hidden="true">{statuses.map(status => counts[status] > 0 && <i key={status} className={'pedag-dot ' + statusClass(status)}/>)}</span>;
}
function Legend() {
  return <div className="pedag-legend" aria-label="Legenda dos calendários">{statuses.map(s => <span key={s}><i className={'pedag-dot ' + statusClass(s)} aria-hidden="true"/>{PEDAGOGICO_SITUACOES[s]}</span>)}</div>;
}

function MonthCalendar({ year, month, counts, today, selected, onDay }: {
  year: number; month: number; counts: Record<string, ContagemDia>; today: string;
  selected?: string | null; onDay?: (date: string) => void;
}) {
  const bounds = monthBounds(year, month);
  const CalendarTag = onDay ? 'div' : 'span';
  return <CalendarTag className={'pedag-calendar ' + (onDay ? 'large' : 'mini')} aria-hidden={onDay ? undefined : true}>
    {weekdays.map(day => <span className="pedag-weekday" key={day}>{onDay ? day : day.slice(0, 1)}</span>)}
    {Array.from({ length: bounds.weekday }, (_, i) => <span key={'blank' + i}/>)}
    {Array.from({ length: bounds.count }, (_, i) => {
      const date = bounds.start.slice(0, 8) + String(i + 1).padStart(2, '0');
      const tally = counts[date] || zeroCounts;
      const total = tally.PLANEJADA + tally.CONCLUIDA + tally.CANCELADA;
      const cls = 'pedag-day' + (date === today ? ' today' : '') + (date === selected ? ' selected' : '') + (total ? ' marked' : '');
      const contents = <><span>{i + 1}</span><Dots counts={tally}/></>;
      return onDay ? <button className={cls} key={date} type="button" aria-pressed={date === selected} aria-current={date === today ? 'date' : undefined}
        aria-label={formatCivil(date) + ' — ' + (total ? dayLabel(tally) : 'sem atividades')} onClick={() => onDay(date)}>{contents}</button>
        : <span className={cls} key={date}>{contents}</span>;
    })}
  </CalendarTag>;
}

export default function PedagogicoModule({ onSessionExpired, onChanged, onDirtyChange, onBusyChange }: Props) {
  const today = localParts(new Date()).date;
  const thisYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const [month, setMonth] = useState<number | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoriaPedagogica | ''>('');
  const [status, setStatus] = useState<SituacaoPedagogica | ''>('');
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [loadedKey, setLoadedKey] = useState('');
  const [failedKey, setFailedKey] = useState('');
  const [loadError, setLoadError] = useState('');
  const [items, setItems] = useState<Atividade[]>([]);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [form, setForm] = useState<AtividadeForm>(() => defaultActivity(today));
  const [baseline, setBaseline] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const editorHeading = useRef<HTMLHeadingElement>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'concluir' | 'cancelar' | null>(null);
  const key = year + ':' + revision;
  const ready = loadedKey === key;
  const loading = !ready && failedKey !== key;
  const dirty = !!editor && JSON.stringify(form) !== baseline;

  useEffect(() => {
    onDirtyChange(dirty); onBusyChange(busy);
    const warn = (e: BeforeUnloadEvent) => { if (dirty || busy) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('beforeunload', warn); onDirtyChange(false); onBusyChange(false); };
  }, [dirty, busy, onDirtyChange, onBusyChange]);

  useEffect(() => {
    const controller = new AbortController();
    listActivities(year, controller.signal).then(data => {
      if (controller.signal.aborted) return;
      setItems(data); setLoadedKey(key); setFailedKey(''); setLoadError('');
    }).catch(e => {
      if (controller.signal.aborted) return;
      if (e instanceof PedagogicoError && e.status === 401) { onSessionExpired(); return; }
      setLoadError(e instanceof Error ? e.message : 'Não foi possível carregar o planejamento.');
      setFailedKey(key);
    });
    return () => controller.abort();
  }, [year, key, onSessionExpired]);

  useEffect(() => { if (editor) editorHeading.current?.focus(); }, [editor]);

  const summary = useMemo(() => activityCounts(ready ? items : [], year), [ready, items, year]);
  const calendar = useMemo(() => calendarCounts(ready ? items : [], year), [ready, items, year]);
  const monthTotals = useMemo(() => PEDAGOGICO_MESES.map((_, i) => {
    const b = monthBounds(year, i + 1);
    return ready ? items.filter(a => intersects(a, b.start, b.end)).length : 0;
  }), [ready, items, year]);
  const progress = completionRate(summary);
  const selectedRange = month ? monthBounds(year, month) : { start: year + '-01-01', end: year + '-12-31' };
  const visible = useMemo(() => {
    const filtered = ready ? items.filter(a => intersects(a, day || selectedRange.start, day || selectedRange.end)) : [];
    return searchActivities(filtered, query, category, status);
  }, [ready, items, day, selectedRange.start, selectedRange.end, query, category, status]);
  const totalPages = Math.max(1, Math.ceil(visible.length / perPage));
  const shownPage = Math.min(page, totalPages - 1);
  const selectedItem = editor?.value;
  const readOnly = !!selectedItem && selectedItem.situacao !== 'PLANEJADA';

  function canLeave() { return !busyRef.current && (!dirty || window.confirm('Há alterações não salvas. Deseja sair sem salvar?')); }
  function resetEditor() { setEditor(null); setError(''); setUncertain(false); setConfirmAction(null); }
  function clearFilters() { setQuery(''); setCategory(''); setStatus(''); setPage(0); }
  function changeYear(next: number) {
    if (next < 1900 || next > 2199 || next === year) return;
    setYear(next); setDay(null); setPage(0); setNotice(''); setLoadError('');
  }
  function chooseMonth(next: number | null) {
    if ((month === null) !== (next === null)) window.scrollTo({ top: 0, behavior: 'instant' });
    setMonth(next); setDay(null); setPage(0);
  }
  function changeDay(next: string | null) { setDay(next); setPage(0); }
  function refresh() { setLoadError(''); setRevision(v => v + 1); setPage(0); }
  function openEditor(a: Atividade | null) {
    if (!ready || !canLeave()) return;
    const date = day || (year === thisYear && (!month || month === Number(today.slice(5, 7))) ? today : selectedRange.start);
    const fields = a ? activityFields(a) : defaultActivity(date);
    setForm(fields); setBaseline(JSON.stringify(fields)); setEditor({ value: a });
    setError(''); setNotice(''); setUncertain(false); setConfirmAction(null);
  }
  function handleError(e: unknown) {
    if (e instanceof PedagogicoError && e.status === 401) { onSessionExpired(); return; }
    if (e instanceof PedagogicoError && ([404, 409].includes(e.status) || e.status >= 500)) setUncertain(true);
    setError(e instanceof Error ? e.message : 'Não foi possível confirmar a operação.');
  }
  function reloadRecords() {
    if (!canLeave()) return;
    resetEditor(); refresh(); onChanged();
  }
  function completed(a: Atividade, message: string, jump: boolean) {
    if (jump) {
      setYear(Number(a.dataInicio.slice(0, 4)));
      setMonth(Number(a.dataInicio.slice(5, 7)));
      setDay(null);
    }
    clearFilters(); resetEditor(); setNotice(message); refresh(); onChanged();
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busyRef.current || readOnly || uncertain || confirmAction) return;
    busyRef.current = true; setBusy(true); setError('');
    try {
      const a = await saveActivity(form, selectedItem);
      completed(a, selectedItem ? 'Atividade atualizada com sucesso.' : 'Atividade cadastrada com sucesso.', true);
    } catch (e) { handleError(e); }
    finally { busyRef.current = false; setBusy(false); }
  }
  async function close(action: 'concluir' | 'cancelar') {
    if (!selectedItem || readOnly || busyRef.current || dirty || uncertain || confirmAction !== action) return;
    busyRef.current = true; setBusy(true); setError('');
    try {
      const a = await closeActivity(selectedItem, action);
      completed(a, action === 'concluir' ? 'Atividade concluída. O registro permanece no histórico.' : 'Atividade cancelada. O registro permanece no histórico.', false);
    } catch (e) { handleError(e); setConfirmAction(null); }
    finally { busyRef.current = false; setBusy(false); }
  }
  function changeStart(date: string) {
    setForm(f => ({ ...f, dataInicio: date, dataFim: f.dataFim === f.dataInicio || f.dataFim < date ? date : f.dataFim }));
  }

  return <div className="pedag-module">
    <div className="page-heading pedag-heading"><div><h1>Planejamento pedagógico</h1><p>Organize o calendário escolar da unidade ao longo do ano.</p></div>
      {!editor && <button className="primary" disabled={!ready} onClick={() => openEditor(null)}><Icon name="plus"/> Nova atividade</button>}</div>
    {notice && <div className="auth-feedback success pedag-feedback" role="status">{notice}</div>}
    {!editor ? <>
      <div className="panel pedag-yearbar">
        <div className="pedag-year-navigation"><button type="button" className="icon-button" aria-label="Ano anterior" disabled={year <= 1900} onClick={() => changeYear(year - 1)}><Icon name="left"/></button>
          <div><span>Ano letivo</span><strong aria-live="polite">{year}</strong></div>
          <button type="button" className="icon-button" aria-label="Próximo ano" disabled={year >= 2199} onClick={() => changeYear(year + 1)}><Icon name="right"/></button>
          {year !== thisYear && <button className="secondary" onClick={() => changeYear(thisYear)}>Ano atual</button>}</div>
        <div className="pedag-year-actions"><button className="secondary" disabled={loading} onClick={refresh}>Atualizar</button>
          <div className="pedag-view" aria-label="Visualização do planejamento"><button className={month === null ? 'active' : ''} aria-pressed={month === null} onClick={() => chooseMonth(null)}>Visão anual</button>
          <button className={month !== null ? 'active' : ''} aria-pressed={month !== null} onClick={() => chooseMonth(month || (year === thisYear ? Number(today.slice(5, 7)) : 1))}>Por mês</button></div></div>
      </div>
      {loadError && <div className="auth-feedback error pedag-feedback" role="alert">{loadError} <button className="text-button" onClick={refresh}>Tentar novamente</button></div>}
      {loading ? <section className="panel"><p className="empty" role="status">Carregando calendário de {year}...</p></section> : !ready ? <section className="panel"><p className="empty">Não foi possível consultar este ano.</p></section> : <>
        <div className="pedag-summary" aria-label={'Resumo do ano ' + year}>
          <div className="panel pedag-metric"><span className="pedag-metric-icon"><Icon name="book"/></span><div><span>Total de atividades</span><strong>{summary.total}</strong></div></div>
          <div className="panel pedag-metric"><span className="pedag-metric-icon planned"><Icon name="calendar"/></span><div><span>Planejadas</span><strong>{summary.planejadas}</strong></div></div>
          <div className="panel pedag-metric"><span className="pedag-metric-icon done"><Icon name="check"/></span><div><span>Concluídas</span><strong>{summary.concluidas}</strong></div></div>
          <div className="panel pedag-metric"><span className="pedag-metric-icon cancelled"><Icon name="close"/></span><div><span>Canceladas</span><strong>{summary.canceladas}</strong></div></div>
        </div>
        <div className="panel pedag-progress"><div><strong>Progresso do ano</strong><span>{progress === null ? 'Nenhuma atividade não cancelada cadastrada.' : summary.concluidas + ' de ' + (summary.planejadas + summary.concluidas) + ' atividades não canceladas concluídas.'}</span></div>
          {progress !== null && <div className="pedag-progress-track"><progress max={100} value={progress} aria-label="Percentual de atividades concluídas"/><strong>{progress}%</strong></div>}</div>
        {month === null ? <section aria-label="Calendário anual">
          <div className="pedag-section-heading"><h2><Icon name="calendar"/> Calendário de {year}</h2><Legend/></div>
          <p className="pedag-hint">Selecione um mês para consultar as datas e atividades.</p>
          <div className="pedag-year-grid">{PEDAGOGICO_MESES.map((name, i) => <button key={name} className="panel pedag-month-card" type="button" onClick={() => chooseMonth(i + 1)}
            aria-label={name + ' de ' + year + ', ' + monthTotals[i] + ' ' + plural(monthTotals[i]) + '. Abrir mês.'}>
            <span className="pedag-month-title"><strong>{name}</strong><Icon name="right" size={18}/></span>
            <MonthCalendar year={year} month={i + 1} counts={calendar} today={today}/>
            <span className="pedag-month-total">{monthTotals[i]} {plural(monthTotals[i])}</span></button>)}</div>
          <p className="pedag-hint">Atividades de vários meses aparecem em todos os meses correspondentes. O total anual conta cada atividade apenas uma vez.</p>
        </section> : <section className="panel pedag-month-panel">
          <div className="pedag-section-heading"><h2><Icon name="calendar"/> {PEDAGOGICO_MESES[month - 1]} de {year}</h2><button className="secondary" onClick={() => chooseMonth(null)}>Ver ano inteiro</button></div>
          <div className="pedag-month-nav"><button className="icon-button" aria-label="Mês anterior" disabled={year === 1900 && month === 1} onClick={() => { if (month === 1) { changeYear(year - 1); chooseMonth(12); } else chooseMonth(month - 1); }}><Icon name="left"/></button>
          <label>Mês<select value={month} onChange={e => chooseMonth(Number(e.target.value))}>{PEDAGOGICO_MESES.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}</select></label>
          <button className="icon-button" aria-label="Próximo mês" disabled={year === 2199 && month === 12} onClick={() => { if (month === 12) { changeYear(year + 1); chooseMonth(1); } else chooseMonth(month + 1); }}><Icon name="right"/></button></div>
          <p className="pedag-hint">Selecione um dia para filtrar a lista de atividades abaixo.</p>
          <MonthCalendar year={year} month={month} counts={calendar} today={today} selected={day} onDay={date => changeDay(day === date ? null : date)}/>
          <div className="pedag-month-footer"><Legend/><button className="secondary" disabled={!day} onClick={() => changeDay(null)}>Mostrar mês inteiro</button></div>
        </section>}
        <section className="panel pedag-list">
          <div className="pedag-section-heading"><div><h2><Icon name="book"/> {day ? 'Atividades de ' + formatCivil(day) : month ? 'Atividades de ' + PEDAGOGICO_MESES[month - 1] : 'Atividades do ano'}</h2><p>{visible.length} {plural(visible.length)} {visible.length === 1 ? 'encontrada' : 'encontradas'}</p></div><button className="primary" onClick={() => openEditor(null)}><Icon name="plus"/> Nova atividade</button></div>
          <div className="pedag-filters">
            <label>Pesquisar<input placeholder="Nome, turma ou responsável" value={query} onChange={e => { setQuery(e.target.value); setPage(0); }}/></label>
            <label>Categoria<select value={category} onChange={e => { setCategory(e.target.value as CategoriaPedagogica | ''); setPage(0); }}><option value="">Todas as categorias</option>{Object.entries(PEDAGOGICO_CATEGORIAS).map(([k,v]) => <option value={k} key={k}>{v}</option>)}</select></label>
            <label>Situação<select value={status} onChange={e => { setStatus(e.target.value as SituacaoPedagogica | ''); setPage(0); }}><option value="">Todas as situações</option>{Object.entries(PEDAGOGICO_SITUACOES).map(([k,v]) => <option value={k} key={k}>{v}</option>)}</select></label>
            {(query || category || status) && <button className="secondary" onClick={clearFilters}>Limpar filtros</button>}
          </div>
          {visible.length === 0 ? <div className="pedag-empty"><Icon name="calendar" size={30}/><strong>{query || category || status ? 'Nenhuma atividade corresponde aos filtros.' : 'Nenhuma atividade neste período.'}</strong>
            <p>{query || category || status ? 'Altere os filtros para consultar outros registros.' : 'Cadastre uma atividade para começar o planejamento.'}</p></div>
            : <div className="pedag-rows">{visible.slice(shownPage * perPage, (shownPage + 1) * perPage).map(a => <button className="pedag-row" key={a.id} onClick={() => openEditor(a)}>
              <span className="pedag-row-icon"><Icon name="book"/></span><span className="pedag-row-copy"><strong>{a.titulo}</strong><span>{formatPeriod(a)} · {PEDAGOGICO_CATEGORIAS[a.categoria]}</span>
              {(a.responsavel || a.turma || a.local) && <small>{[a.responsavel, a.turma, a.local].filter(Boolean).join(' · ')}</small>}</span>
              <span className={'pedag-pill ' + statusClass(a.situacao)}>{PEDAGOGICO_SITUACOES[a.situacao]}</span><Icon name="right" size={18}/></button>)}</div>}
          {totalPages > 1 && <div className="pedag-pagination"><button className="secondary" disabled={shownPage === 0} onClick={() => setPage(shownPage - 1)}>Anterior</button><span>Página {shownPage + 1} de {totalPages}</span><button className="secondary" disabled={shownPage + 1 === totalPages} onClick={() => setPage(shownPage + 1)}>Próxima</button></div>}
        </section>
      </>}
    </> : <section className="panel pedag-editor">
      <button className="text-button" disabled={busy} onClick={() => { if (canLeave()) resetEditor(); }}><Icon name="left"/> Voltar ao planejamento</button>
      <h2 ref={editorHeading} tabIndex={-1}>{selectedItem ? readOnly ? 'Detalhes da atividade' : 'Editar atividade' : 'Nova atividade'}</h2>
      {selectedItem && <div className="pedag-editor-status"><span className={'pedag-pill ' + statusClass(selectedItem.situacao)}>{PEDAGOGICO_SITUACOES[selectedItem.situacao]}</span>{readOnly && <span>Somente consulta. O registro permanece no histórico.</span>}</div>}
      {error && <p className="auth-feedback error" role="alert">{error}</p>}
      {uncertain && <div className="pedag-reload"><p>Recarregue os registros antes de tentar novamente, para evitar duplicidade ou sobrescrita.</p><button className="secondary" disabled={busy} onClick={reloadRecords}>Recarregar registros</button></div>}
      <form className="pedag-form" onSubmit={submit}>
        <fieldset disabled={busy || readOnly || uncertain || !!confirmAction}>
          <label>Título da atividade *<input required maxLength={160} value={form.titulo} onChange={e => setForm(f => ({...f, titulo:e.target.value}))} placeholder="Ex.: Conselho de classe do 1º bimestre"/></label>
          <label>Categoria *<select required value={form.categoria} onChange={e => setForm(f => ({...f, categoria:e.target.value as CategoriaPedagogica}))}>{Object.entries(PEDAGOGICO_CATEGORIAS).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <div className="pedag-form-row"><label>Data de início *<input type="date" required min="1900-01-01" max="2199-12-31" value={form.dataInicio} onChange={e => changeStart(e.target.value)}/></label>
          <label>Data de término *<input type="date" required min={form.dataInicio || '1900-01-01'} max="2199-12-31" value={form.dataFim} onChange={e => setForm(f => ({...f, dataFim:e.target.value}))}/></label></div>
          <p className="pedag-hint">Para atividades de um único dia, informe a mesma data de início e término.</p>
          <div className="pedag-form-row"><label>Responsável (opcional)<input maxLength={160} value={form.responsavel} onChange={e => setForm(f => ({...f, responsavel:e.target.value}))} placeholder="Ex.: Coordenação pedagógica"/></label>
          <label>Turma (opcional)<input maxLength={120} value={form.turma} onChange={e => setForm(f => ({...f, turma:e.target.value}))} placeholder="Ex.: 6º ano"/></label></div>
          <label>Local (opcional)<input maxLength={160} value={form.local} onChange={e => setForm(f => ({...f, local:e.target.value}))} placeholder="Ex.: Biblioteca"/></label>
          <label>Descrição / observações (opcional)<textarea rows={4} maxLength={5000} value={form.descricao} onChange={e => setForm(f => ({...f, descricao:e.target.value}))}/></label>
        </fieldset>
        {!readOnly && <div className="pedag-form-actions"><button className="primary" type="submit" disabled={busy || uncertain || !!confirmAction || (!!selectedItem && !dirty)}><Icon name="check"/>{busy && !confirmAction ? 'Salvando...' : selectedItem ? 'Salvar alterações' : 'Cadastrar atividade'}</button>{dirty && <span>Alterações não salvas</span>}</div>}
      </form>
      {selectedItem && !readOnly && (confirmAction ? <div className="pedag-confirm"><strong>{confirmAction === 'concluir' ? 'Concluir esta atividade?' : 'Cancelar esta atividade?'}</strong><p>O registro ficará preservado no histórico e não poderá mais ser editado.</p>
        <div className="pedag-form-actions"><button className="secondary" disabled={busy} onClick={() => setConfirmAction(null)}>Voltar</button><button className="primary" disabled={busy || uncertain} onClick={() => close(confirmAction)}>{busy ? 'Confirmando...' : confirmAction === 'concluir' ? 'Confirmar conclusão' : 'Confirmar cancelamento'}</button></div></div>
        : <div className="pedag-close-actions"><button className="secondary" disabled={busy || uncertain || dirty} onClick={() => setConfirmAction('concluir')}><Icon name="check"/> Concluir atividade</button><button className="secondary" disabled={busy || uncertain || dirty} onClick={() => setConfirmAction('cancelar')}>Cancelar atividade</button>{dirty && <small>Salve as alterações antes de encerrar a atividade.</small>}</div>)}
    </section>}
  </div>;
}
