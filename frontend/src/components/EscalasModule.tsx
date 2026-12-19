'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Icon from './Icon';
import { addDays, localParts } from '../lib/agenda';
import { blankEscala, blankMilitar, cancelEscala, escalaCampos, escalaLabel, EscalaError, listEscalas, listMilitares, militarCampos, saveEscala, saveMilitar, type Escala, type EscalaForm, type Militar, type MilitarForm } from '../lib/escalas';
import './escalas.css';

type Props = {
  initialMilitar?: MilitarForm;
  onSessionExpired: () => void; onChanged: () => void;
  onDirtyChange: (dirty: boolean) => void; onBusyChange: (busy: boolean) => void;
};
type Editor = { kind: 'militar'; value: Militar | null } | { kind: 'escala'; value: Escala | null };
const formatDate = (date: string) => date.split('-').reverse().join('/');
function timeLabel(instant: string) {
  const p = localParts(instant);
  return formatDate(p.date) + ' · ' + p.time;
}
function matches(text: string, query: string) {
  return text.toLocaleLowerCase('pt-BR').includes(query.trim().toLocaleLowerCase('pt-BR'));
}

export default function EscalasModule({ onSessionExpired, onChanged, onDirtyChange, onBusyChange, initialMilitar }: Props) {
  const [tab, setTab] = useState<'escala' | 'militares'>(initialMilitar ? 'militares' : 'escala');
  const [date, setDate] = useState(() => localParts(new Date()).date);
  const [mode, setMode] = useState<'day' | 'month'>('day');
  const [query, setQuery] = useState('');
  const [showCancelled, setShowCancelled] = useState(false);
  const [onlyActive, setOnlyActive] = useState(false);
  const [militares, setMilitares] = useState<Militar[]>([]);
  const [escalas, setEscalas] = useState<Escala[]>([]);
  const [revision, setRevision] = useState(0);
  const [loadedKey, setLoadedKey] = useState('');
  const [failedKey, setFailedKey] = useState('');
  const [loadError, setLoadError] = useState('');
  const [editor, setEditor] = useState<Editor | null>(initialMilitar ? { kind: 'militar', value: null } : null);
  const [militarForm, setMilitarForm] = useState<MilitarForm>(() => initialMilitar ? { ...initialMilitar } : blankMilitar());
  const [scaleForm, setScaleForm] = useState<EscalaForm>(() => blankEscala(date));
  const [baseline, setBaseline] = useState(() => initialMilitar ? JSON.stringify(blankMilitar()) : '');
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const period = mode === 'day' ? date : date.slice(0, 7);
  const key = mode + ':' + period + ':' + revision;
  const loading = loadedKey !== key && failedKey !== key;
  const dirty = !!editor && JSON.stringify(editor.kind === 'militar' ? militarForm : scaleForm) !== baseline;

  useEffect(() => {
    onDirtyChange(dirty); onBusyChange(busy);
    const warn = (event: BeforeUnloadEvent) => { if (dirty || busy) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('beforeunload', warn); onDirtyChange(false); onBusyChange(false); };
  }, [dirty, busy, onDirtyChange, onBusyChange]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([listMilitares(controller.signal), listEscalas(date, mode, controller.signal)])
      .then(([people, shifts]) => {
        if (controller.signal.aborted) return;
        setMilitares(people); setEscalas(shifts); setLoadedKey(key); setFailedKey(''); setLoadError('');
      }).catch(e => {
        if (controller.signal.aborted) return;
        if (e instanceof EscalaError && e.status === 401) { onSessionExpired(); return; }
        setLoadError(e instanceof Error ? e.message : 'Não foi possível carregar a escala.');
        setFailedKey(key);
      });
    return () => controller.abort();
  }, [date, mode, key, onSessionExpired]);

  function canLeave() { return !busy && (!dirty || window.confirm('Há alterações não salvas. Deseja sair sem salvar?')); }
  function resetEditor() { setEditor(null); setError(''); setUncertain(false); setConfirmCancel(false); }
  function closeEditor() { if (canLeave()) resetEditor(); }
  function changeTab(next: 'escala' | 'militares') {
    if (!canLeave()) return;
    resetEditor(); setTab(next); setQuery('');
  }
  function openMilitary(m: Militar | null) {
    if (!canLeave()) return;
    const form = m ? militarCampos(m) : blankMilitar();
    setMilitarForm(form); setBaseline(JSON.stringify(form)); setEditor({ kind: 'militar', value: m });
    setTab('militares'); setError(''); setNotice(''); setUncertain(false); setConfirmCancel(false);
  }
  function openScale(e: Escala | null) {
    if (!canLeave()) return;
    const form = e ? escalaCampos(e) : blankEscala(date);
    setScaleForm(form); setBaseline(JSON.stringify(form)); setEditor({ kind: 'escala', value: e });
    setTab('escala'); setError(''); setNotice(''); setUncertain(false); setConfirmCancel(false);
  }
  function move(delta: number) {
    if (mode === 'day') setDate(addDays(date, delta));
    else {
      const d = new Date(date.slice(0, 7) + '-01T00:00:00Z');
      d.setUTCMonth(d.getUTCMonth() + delta); setDate(d.toISOString().slice(0, 10));
    }
  }
  function refresh() { setRevision(v => v + 1); }
  function refreshAfterUncertain() {
    if (busy) return;
    if (dirty && !window.confirm('Recarregar os registros e descartar as alterações locais?')) return;
    resetEditor(); refresh(); onChanged();
  }
  function handleError(e: unknown) {
    if (e instanceof EscalaError && e.status === 401) { onSessionExpired(); return; }
    if (e instanceof EscalaError && (e.status === 404 || e.status >= 500)) setUncertain(true);
    setError(e instanceof Error ? e.message : 'Não foi possível confirmar a operação.');
  }
  function completed(message: string) {
    resetEditor(); setNotice(message); refresh(); onChanged();
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!editor || busy || uncertain) return;
    if (editor.kind === 'escala' && editor.value && (editor.value.situacao === 'CANCELADA' || !editor.value.militarAtivo)) return;
    if (editor.kind === 'militar' && editor.value?.ativo && !militarForm.ativo &&
      !window.confirm('Deseja inativar este militar? Ele não poderá receber novas escalas.')) return;
    setBusy(true); setError(''); setNotice('');
    try {
      if (editor.kind === 'militar') {
        await saveMilitar(militarForm, editor.value);
        completed(editor.value ? 'Cadastro atualizado com sucesso.' : 'Militar cadastrado com sucesso.');
      } else {
        const result = await saveEscala(scaleForm, editor.value);
        setDate(localParts(result.inicio).date);
        completed(editor.value ? 'Escala atualizada com sucesso.' : 'Escala cadastrada com sucesso.');
      }
    } catch (e) { handleError(e); }
    finally { setBusy(false); }
  }
  async function cancel(e: Escala) {
    if (busy || uncertain || e.situacao === 'CANCELADA') return;
    setBusy(true); setError('');
    try { await cancelEscala(e); completed('Escala cancelada. O registro permanece no histórico.'); }
    catch (error) { handleError(error); setConfirmCancel(false); }
    finally { setBusy(false); }
  }

  const active = militares.filter(m => m.ativo);
  const visibleMilitares = militares.filter(m => (!onlyActive || m.ativo) && matches(m.nome + ' ' + m.postoGraduacao, query));
  const visibleEscalas = escalas.filter(e => (showCancelled || e.situacao !== 'CANCELADA') && matches(e.nome + ' ' + e.postoGraduacao + ' ' + e.funcao, query));
  const ready = loadedKey === key;
  const editScale = editor?.kind === 'escala' ? editor.value : null;
  const readOnly = !!editScale && (editScale.situacao === 'CANCELADA' || !editScale.militarAtivo);

  return <>
    <div className="page-heading escala-heading"><div><h1>Escala de serviço</h1><p>Organize a equipe e os turnos de serviço da unidade.</p></div>
      {!editor && <div className="escala-actions"><button className="secondary" disabled={loading || !ready} onClick={() => openMilitary(null)}><Icon name="plus"/> Cadastrar militar</button><button className="primary" disabled={loading || !ready || !active.length} onClick={() => openScale(null)}><Icon name="plus"/> Nova escala</button></div>}</div>
    {notice && <p role="status" className="auth-feedback success escala-feedback">{notice}</p>}
    {loadError && <div role="alert" className="auth-feedback error escala-feedback">{loadError} <button className="text-button" onClick={refresh}>Tentar novamente</button></div>}
    {!editor ? <>
      <div className="escala-tabs" aria-label="Gestão de escalas">
        <button className={tab === 'escala' ? 'active' : ''} aria-pressed={tab === 'escala'} onClick={() => changeTab('escala')}>Escalas cadastradas</button>
        <button className={tab === 'militares' ? 'active' : ''} aria-pressed={tab === 'militares'} onClick={() => changeTab('militares')}>Cadastro de militares</button>
      </div>
      {ready && active.length === 0 && <div className="panel escala-empty"><div><strong>Cadastre o primeiro militar</strong><p>É necessário ter pelo menos um militar ativo para criar uma escala.</p></div><button className="primary" onClick={() => openMilitary(null)}>Cadastrar militar</button></div>}
      <section className="panel escala-list">
      {tab === 'escala' ? <>
        <div className="escala-filters">
          <div className="escala-period-controls"><label>Visualização<select value={mode} onChange={e => setMode(e.target.value as 'day' | 'month')}><option value="day">Por dia</option><option value="month">Por mês</option></select></label>
          <div className="escala-date"><button className="icon-button" aria-label="Período anterior" onClick={() => move(-1)}><Icon name="left"/></button>
          <label>{mode === 'day' ? 'Data da escala' : 'Mês da escala'}<input type={mode === 'day' ? 'date' : 'month'} value={mode === 'day' ? date : date.slice(0, 7)} onChange={e => { if (e.target.value) setDate(mode === 'day' ? e.target.value : e.target.value + '-01'); }}/></label>
          <button className="icon-button" aria-label="Próximo período" onClick={() => move(1)}><Icon name="right"/></button></div><button className="secondary" onClick={() => setDate(localParts(new Date()).date)}>Hoje</button></div>
          <label>Pesquisar<input placeholder="Militar ou função" value={query} onChange={e => setQuery(e.target.value)}/></label>
        </div>
        <div className="escala-list-top"><label className="escala-check"><input type="checkbox" checked={showCancelled} onChange={e => setShowCancelled(e.target.checked)}/> Mostrar canceladas</label><button className="secondary" disabled={loading} onClick={refresh}>Atualizar</button></div>
        {loading ? <p role="status" className="empty">Carregando escala...</p> : !ready ? <p className="empty">Não foi possível consultar o período.</p> :
          visibleEscalas.length === 0 ? <p className="empty">Nenhum turno encontrado neste período.</p> : <div className="escala-rows">{visibleEscalas.map(e => <button className="escala-row" key={e.id} onClick={() => openScale(e)}>
            <span className="escala-row-icon"><Icon name="shield"/></span><div className="escala-row-copy"><strong>{e.postoGraduacao} {e.nome}</strong><span>{e.funcao}</span><small>{timeLabel(e.inicio)} até {timeLabel(e.fim)}</small></div>
            <span className={'escala-pill ' + (e.situacao === 'CANCELADA' ? 'inactive' : '')}>{escalaLabel(e)}</span><Icon name="right"/></button>)}</div>}
      </> : <>
        <div className="escala-filters escala-militar-filter"><label>Pesquisar militar<input placeholder="Nome, posto ou graduação" value={query} onChange={e => setQuery(e.target.value)}/></label><label className="escala-check"><input type="checkbox" checked={onlyActive} onChange={e => setOnlyActive(e.target.checked)}/> Somente ativos</label><button className="secondary" disabled={loading} onClick={refresh}>Atualizar</button></div>
        {loading ? <p role="status" className="empty">Carregando militares...</p> : !ready ? <p className="empty">Não foi possível carregar os militares.</p> :
          visibleMilitares.length === 0 ? <p className="empty">Nenhum militar encontrado.</p> : <div className="escala-rows">{visibleMilitares.map(m => <button className="escala-row" key={m.id} onClick={() => openMilitary(m)}>
            <span className="escala-row-icon"><Icon name="users"/></span><div className="escala-row-copy"><strong>{m.nome}</strong><span>{m.postoGraduacao}</span></div><span className={'escala-pill ' + (m.ativo ? 'active' : 'inactive')}>{m.ativo ? 'Ativo' : 'Inativo'}</span><Icon name="right"/></button>)}</div>}
      </>}
      </section>
    </> : <section className="panel escala-editor">
      <button className="text-button" disabled={busy} onClick={closeEditor}><Icon name="left"/> Voltar à lista</button>
      <h2>{editor.kind === 'militar' ? editor.value ? 'Editar militar' : 'Cadastrar militar' : editor.value ? 'Detalhes da escala' : 'Nova escala'}</h2>
      {error && <p className="auth-feedback error" role="alert">{error}</p>}
      {uncertain && <button className="secondary" onClick={refreshAfterUncertain} disabled={busy}>Recarregar registros</button>}
      {editor.kind === 'escala' && editScale && <div className="escala-detail-status"><span className={'escala-pill ' + (editScale.situacao === 'CANCELADA' ? 'inactive' : '')}>{escalaLabel(editScale)}</span>{readOnly && <span>Somente consulta. Este registro não pode ser editado.</span>}</div>}
      <form className="escala-form" onSubmit={submit}>
        <fieldset disabled={busy || uncertain || confirmCancel || (editor.kind === 'escala' && readOnly)}>
        {editor.kind === 'militar' ? <>
          <label>Nome do militar<input required maxLength={120} value={militarForm.nome} onChange={e => setMilitarForm(v => ({...v, nome:e.target.value}))} placeholder="Nome ou nome de guerra"/></label>
          <label>Posto ou graduação<input required maxLength={60} value={militarForm.postoGraduacao} onChange={e => setMilitarForm(v => ({...v, postoGraduacao:e.target.value}))} placeholder="Ex.: Sargento"/></label>
          <label className="escala-check"><input type="checkbox" checked={militarForm.ativo} onChange={e => setMilitarForm(v => ({...v, ativo:e.target.checked}))}/> Militar ativo</label>
        </> : <>
          {editScale ? <label>Militar<input readOnly value={editScale.postoGraduacao + ' ' + editScale.nome}/></label> : <label>Militar<select required value={scaleForm.militarId} onChange={e => setScaleForm(v=>({...v,militarId:e.target.value}))}><option value="">Selecione o militar</option>{active.map(m => <option key={m.id} value={m.id}>{m.postoGraduacao} {m.nome}</option>)}</select></label>}
          <label>Função de serviço<input required maxLength={120} value={scaleForm.funcao} onChange={e => setScaleForm(v=>({...v,funcao:e.target.value}))} placeholder="Ex.: apoio à rotina escolar"/></label>
          <div className="escala-form-row"><label>Data de início<input type="date" required value={scaleForm.startDate} onChange={e=>setScaleForm(v=>({...v,startDate:e.target.value}))}/></label><label>Hora de início<input type="time" required value={scaleForm.startTime} onChange={e=>setScaleForm(v=>({...v,startTime:e.target.value}))}/></label></div>
          <div className="escala-form-row"><label>Data de término<input type="date" required value={scaleForm.endDate} onChange={e=>setScaleForm(v=>({...v,endDate:e.target.value}))}/></label><label>Hora de término<input type="time" required value={scaleForm.endTime} onChange={e=>setScaleForm(v=>({...v,endTime:e.target.value}))}/></label></div>
          <label>Observação (opcional)<textarea rows={3} maxLength={2000} value={scaleForm.observacao} onChange={e=>setScaleForm(v=>({...v,observacao:e.target.value}))}/></label>
          <p className="muted">Horário de Brasília. A escala pode incluir dois dias e ter até 48 horas.</p>
        </>}
        </fieldset>
        {(editor.kind === 'militar' || !readOnly) && <div className="escala-actions"><button className="primary" type="submit" disabled={busy || uncertain || confirmCancel || (editor.kind === 'escala' && !editScale && !active.length)}>{busy && !confirmCancel ? 'Salvando...' : editor.value ? 'Salvar alterações' : editor.kind === 'militar' ? 'Cadastrar militar' : 'Cadastrar escala'}</button><span className="muted">{dirty ? 'Alterações não salvas' : ''}</span></div>}
      </form>
      {editScale?.situacao === 'AGENDADA' && (confirmCancel ? <div className="escala-confirm"><strong>Cancelar este turno?</strong><p>O registro será mantido no histórico e o horário ficará disponível para outra escala.</p><div className="escala-actions"><button className="secondary" disabled={busy} onClick={()=>setConfirmCancel(false)}>Voltar</button><button className="escala-danger" disabled={busy || uncertain} onClick={()=>cancel(editScale)}>{busy ? 'Cancelando...' : 'Confirmar cancelamento'}</button></div></div> : <div className="escala-cancel-row"><button className="secondary" disabled={busy || uncertain || dirty} onClick={()=>setConfirmCancel(true)}>Cancelar escala</button></div>)}
    </section>}
  </>;
}
