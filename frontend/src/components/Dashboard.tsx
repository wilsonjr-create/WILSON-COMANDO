'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Image from 'next/image';
import FlameBackground from './FlameBackground';
import Icon, { type IconName } from './Icon';
import type { Perfil } from '../lib/auth';
import { AgendaError, CATEGORIES, cancelEvent, listAlerts, listEvents, localParts, makeForm, monthRange, saveEvent, type Category, type EventItem, type EventForm } from '../lib/agenda';
import './agenda.css';
import PautasModule from './PautasModule';
import { greetingAt, isMeeting } from '../lib/pautas';
import EscalasModule from './EscalasModule';
import PedagogicoModule from './PedagogicoModule';
import ExternalAccess, { ExternalShortcut } from './ExternalAccess';
import AssistenteModule from './AssistenteModule';
import AuditoriaModule from './AuditoriaModule';
import DocumentosModule from './DocumentosModule';
import { PedagogicoError, pedagogicoResumo, type ResumoPedagogico } from '../lib/pedagogico';
import { EscalaError, listEscalas, resumoHoje, type Escala, type ResumoHoje, type MilitarForm } from '../lib/escalas';

type Section = 'Visão geral' | 'Pautas e reuniões' | 'Agenda de eventos' | 'Escala de serviço' | 'Planejamento pedagógico' | 'Documentos' | 'Acessos externos' | 'Configurações';
const newForm = (date: string): EventForm => ({ title: '', date, time: '08:00', endDate: '', endTime: '', category: 'EVENTO', place: '', description: '' });
const nav: { name: Section; icon: IconName }[] = [
  { name: 'Visão geral', icon: 'home' }, { name: 'Pautas e reuniões', icon: 'users' }, { name: 'Agenda de eventos', icon: 'calendar' },
  { name: 'Escala de serviço', icon: 'shield' }, { name: 'Planejamento pedagógico', icon: 'book' }, { name: 'Documentos', icon: 'file' },
  { name: 'Acessos externos', icon: 'external' }, { name: 'Configurações', icon: 'settings' },
];
const months = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const capital = (value: string) => value[0].toUpperCase() + value.slice(1);
const shortDate = (value: string) => value.split('-').reverse().join('/');
const dayDifference = (value: string, today: string) => Math.round((Date.parse(value + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000);
const statusLabels = { AGENDADO: 'Agendado', CANCELADO: 'Cancelado', CONCLUIDO: 'Concluído' };
const dateLabel = (date: string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date + 'T12:00:00Z'));

function Panel({ title, icon, children }: { title: string; icon: IconName; children: React.ReactNode }) {
  return <section className="panel"><h2 className="panel-title"><Icon name={icon} />{title}</h2>{children}</section>;
}
function Calendar({ events, selected, onSelect }: { events: EventItem[]; selected: string; onSelect: (date: string) => void }) {
  const year = Number(selected.slice(0, 4));
  const month = Number(selected.slice(5, 7)) - 1;
  const start = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  function change(delta: number) {
    const date = new Date(Date.UTC(year, month + delta, 1));
    onSelect(date.toISOString().slice(0, 10));
  }
  return <div>
    <div className="calendar-head"><strong>{capital(months[month])} de {year}</strong><div className="flex gap-1"><button className="icon-button" aria-label="Mês anterior" onClick={() => change(-1)}><Icon name="left" size={18} /></button><button className="icon-button" aria-label="Próximo mês" onClick={() => change(1)}><Icon name="right" size={18} /></button></div></div>
    <div className="calendar-grid">
      {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d, i) => <span className="calendar-week" key={i}>{d}</span>)}
      {Array.from({ length: start }, (_, i) => <span key={'blank' + i} />)}
      {Array.from({ length: count }, (_, i) => {
        const day = i + 1;
        const date = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        return <button key={date} aria-label={shortDate(date)} aria-pressed={selected === date} className={'calendar-day ' + (selected === date ? 'selected' : '')} onClick={() => onSelect(date)}>{day}{events.some(e => e.date === date && e.situacao !== 'CANCELADO') && <span className="calendar-dot" />}</button>;
      })}
    </div>
    <p className="calendar-caption">Selecionado: {shortDate(selected)} · {events.filter(e => e.date === selected && e.situacao !== 'CANCELADO').length} compromisso(s)</p>
  </div>;
}

export default function Dashboard({ profile, logout, loggingOut, authMessage, onSessionExpired }: { profile: Perfil; logout: () => void; loggingOut: boolean; authMessage: string; onSessionExpired: () => void }) {
  const [section, setSection] = useState<Section>('Visão geral');
  const [today, setToday] = useState(() => localParts(new Date()).date);
  const [selected, setSelected] = useState(today);
  const [greeting, setGreeting] = useState(() => greetingAt(Number(localParts(new Date()).time.slice(0, 2))));
  const [pautaTarget, setPautaTarget] = useState<EventItem | null>(null);
  const [pautaKey, setPautaKey] = useState(0);
  const [pautaDirty, setPautaDirty] = useState(false);
  const [pautaBusy, setPautaBusy] = useState(false);
  const [militarDraft, setMilitarDraft] = useState<MilitarForm | undefined>();
  const [escalaKey, setEscalaKey] = useState(0);
  const [escalaDirty, setEscalaDirty] = useState(false);
  const [escalaBusy, setEscalaBusy] = useState(false);
  const [pedagogicoDirty, setPedagogicoDirty] = useState(false);
  const [pedagogicoBusy, setPedagogicoBusy] = useState(false);
  const [docsDirty, setDocsDirty] = useState(false);
  const [docsBusy, setDocsBusy] = useState(false);
  const [pedagogicoSummary, setPedagogicoSummary] = useState<ResumoPedagogico | null>(null);
  const [pedagogicoSummaryError, setPedagogicoSummaryError] = useState(false);
  const currentYear = Number(today.slice(0, 4));
  const [escalaResumo, setEscalaResumo] = useState<ResumoHoje | null>(null);
  const [escalaHoje, setEscalaHoje] = useState<Escala[]>([]);
  const [escalaResumoError, setEscalaResumoError] = useState(false);
  const [monthEvents, setMonthEvents] = useState<EventItem[]>([]);
  const [futureEvents, setFutureEvents] = useState<EventItem[]>([]);
  const [alertEvents, setAlertEvents] = useState<EventItem[]>([]);
  const [loadedMonth, setLoadedMonth] = useState('');
  const [loading, setLoading] = useState(true);
  const [agendaError, setAgendaError] = useState('');
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [editing, setEditing] = useState<EventItem | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const month = selected.slice(0, 7);
  const [drawer, setDrawer] = useState(false);
  const [motion, setMotion] = useState(true);
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState<'event' | 'assistant' | 'alerts' | null>(null);
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState<EventForm>(() => newForm(today));
  const [detail, setDetail] = useState<EventItem | null>(null);

  useEffect(() => {
    let lastInteraction = Date.now();
    function activity() {
      const wasIdle = Date.now() - lastInteraction >= 600000;
      lastInteraction = Date.now();
      if (wasIdle && !document.hidden) setRevision(v => v + 1);
    }
    function refreshVisible() {
      if (!document.hidden && Date.now() - lastInteraction < 600000) setRevision(v => v + 1);
    }
    const timer = window.setInterval(refreshVisible, 60000);
    window.addEventListener('pointerdown', activity);
    window.addEventListener('keydown', activity);
    window.addEventListener('focus', activity);
    window.addEventListener('focus', refreshVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pointerdown', activity);
      window.removeEventListener('keydown', activity);
      window.removeEventListener('focus', activity);
      window.removeEventListener('focus', refreshVisible);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    // Independent month, upcoming and 48-hour alert queries; stale results are ignored.
    async function load() {
      try {
        const now = new Date();
        const current = localParts(now).date;
        const range = monthRange(month);
        const [calendar, upcoming, alerts] = await Promise.all([
          listEvents(range.de, range.ate, controller.signal),
          listEvents(now.toISOString(), new Date(now.getTime() + 30 * 86400000).toISOString(), controller.signal),
          listAlerts(controller.signal),
        ]);
        if (controller.signal.aborted) return;
        setToday(current);
        setGreeting(greetingAt(Number(localParts(now).time.slice(0, 2))));
        setMonthEvents(calendar);
        setFutureEvents(upcoming.filter(e => e.situacao === 'AGENDADO'));
        setAlertEvents(alerts);
        setLoadedMonth(month);
        setAgendaError('');
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof AgendaError && error.status === 401) { onSessionExpired(); return; }
        setAgendaError('Não foi possível atualizar a agenda. Confira a conexão e tente novamente. Os dados anteriores podem estar desatualizados.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [month, revision, onSessionExpired]);

  useEffect(() => {
    const controller = new AbortController();
    async function loadResumo() {
      try {
        const resumo = await resumoHoje(controller.signal);
        const turnos = await listEscalas(resumo.data, 'day', controller.signal);
        if (controller.signal.aborted) return;
        setEscalaResumo(resumo);
        setEscalaHoje(turnos.filter(turno => turno.situacao === 'AGENDADA'));
        setEscalaResumoError(false);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof EscalaError && error.status === 401) { onSessionExpired(); return; }
        setEscalaResumo(null); setEscalaHoje([]); setEscalaResumoError(true);
      }
    }
    void loadResumo();
    return () => controller.abort();
  }, [revision, onSessionExpired]);

  useEffect(() => {
    if (section !== 'Visão geral') return;
    const controller = new AbortController();
    pedagogicoResumo(currentYear, controller.signal).then(summary => {
      if (controller.signal.aborted) return;
      setPedagogicoSummary(summary); setPedagogicoSummaryError(false);
    }).catch(error => {
      if (controller.signal.aborted) return;
      if (error instanceof PedagogicoError && error.status === 401) { onSessionExpired(); return; }
      setPedagogicoSummary(null); setPedagogicoSummaryError(true);
    });
    return () => controller.abort();
  }, [currentYear, revision, section, onSessionExpired]);

  useEffect(() => {
    if (!modal && !detail) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape' && !saving) { setModal(null); setDetail(null); setFormError(''); setConfirmCancel(false); } };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [modal, detail, saving]);

  const events = loadedMonth === month ? monthEvents : [];
  const upcoming = futureEvents;
  const alerts = alertEvents;
  const monthLoading = loading || (loadedMonth !== month && !agendaError);
  const monthUnavailable = loadedMonth !== month && !!agendaError;
  const matches = (e: EventItem) => (e.title + ' ' + e.place + ' ' + e.type).toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR'));
  const visibleEvents = events.filter(matches);
  const selectedEvents = visibleEvents.filter(e => e.date === selected);
  const currentDetail = detail;
  function refresh() { setLoading(true); setRevision(v => v + 1); }
  function canLeaveForms() {
    return !pautaBusy && !escalaBusy && !pedagogicoBusy && !docsBusy && (!(pautaDirty || escalaDirty || pedagogicoDirty || docsDirty) || window.confirm('Há alterações não salvas. Deseja sair sem salvar?'));
  }
  function navigate(next: Section) {
    if (!canLeaveForms()) return;
    setPautaTarget(null); setPautaKey(v => v + 1);
    setMilitarDraft(undefined); setEscalaKey(v => v + 1);
    setSection(next); setDrawer(false); setSearch('');
  }
  function openPauta(event: EventItem) {
    if (!canLeaveForms()) return;
    setMilitarDraft(undefined); setEscalaKey(v => v + 1);
    setPautaTarget(event); setPautaKey(v => v + 1); setSection('Pautas e reuniões');
    setDetail(null); setModal(null); setDrawer(false); setSearch('');
  }
  function guardedLogout() { if (canLeaveForms()) logout(); }
  function selectDate(date: string) { setSelected(date); }
  function openDetail(event: EventItem) { setDetail(event); setModal(null); setFormError(''); setConfirmCancel(false); }
  function closeDialog() { if (!saving) { setModal(null); setDetail(null); setEditing(null); setFormError(''); setConfirmCancel(false); } }
  function addEvent() {
    setEditing(null); setDetail(null); setFormError('');
    setForm(newForm(selected));
    setModal('event');
  }
  function reviewAssistantForm(draft: EventForm) {
    setEditing(null); setDetail(null); setFormError('');
    setForm(draft); setModal('event');
  }
  function reviewAssistantMilitar(draft: MilitarForm) {
    if (!canLeaveForms()) return;
    setMilitarDraft(draft); setEscalaKey(v => v + 1); setSection('Escala de serviço');
    setPautaTarget(null); setPautaKey(v => v + 1);
    setDetail(null); setModal(null); setEditing(null); setDrawer(false); setSearch('');
  }
  function addMeeting() {
    addEvent();
    setForm({ ...newForm(selected), category: 'PEDAGOGICA' });
  }
  function editEvent(event: EventItem) {
    setEditing(event); setDetail(null); setFormError(''); setForm(makeForm(event)); setModal('event');
  }
  function handleFailure(error: unknown) {
    if (error instanceof AgendaError && error.status === 401) { onSessionExpired(); return; }
    if (error instanceof AgendaError && (error.status === 409 || error.status >= 500)) refresh();
    setFormError(error instanceof Error ? error.message : 'Não foi possível confirmar a operação. Atualize a agenda.');
  }
  async function handleCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    setSaving(true); setFormError('');
    try {
      const result = await saveEvent(form, editing || undefined);
      setSelected(result.date); setModal(null); setEditing(null);
      setNotice(editing ? 'Evento atualizado com sucesso.' : 'Evento cadastrado com sucesso.');
      refresh();
    } catch (error) { handleFailure(error); }
    finally { setSaving(false); }
  }
  async function handleCancel(event: EventItem) {
    if (saving) return;
    setSaving(true); setFormError('');
    try {
      await cancelEvent(event);
      setDetail(null); setConfirmCancel(false);
      setNotice('Evento cancelado. O registro permanece no histórico.');
      refresh();
    } catch (error) { handleFailure(error); }
    finally { setSaving(false); }
  }
  function eventList(items: EventItem[]) {
    return items.length ? <div className="event-list">{items.map(e => <button className="event-row" key={e.id} onClick={() => openDetail(e)}><span className="date-tile"><b>{e.date.slice(8)}</b><small>{months[Number(e.date.slice(5, 7)) - 1].slice(0, 3).toUpperCase()}</small></span><span className="event-copy"><strong>{e.title}</strong><span><Icon name="clock" size={15} /> {e.time} · {e.place || 'Local a definir'}</span>{e.situacao !== 'AGENDADO' && <span className={'agenda-status ' + e.situacao.toLowerCase()}>{statusLabels[e.situacao]}</span>}</span><Icon name="right" size={18} /></button>)}</div> : <p className="empty">Não há compromissos para exibir.</p>;
  }

  return <div className="app-frame">
    <FlameBackground enabled={motion} />
    {drawer && <button className="scrim" aria-label="Fechar menu" onClick={() => setDrawer(false)} />}
    <aside className={'sidebar ' + (drawer ? 'open' : '')} aria-label="Menu principal">
      <FlameBackground enabled={motion} variant="sidebar" />
      <div className="brand">
        <div className="brand-symbol"><Image src="/brand/wilson-comando.png" alt="" width={1254} height={1254} priority /></div>
        <div><strong>WILSON COMANDO</strong><small>Gestão Institucional Inteligente</small></div>
      </div>
      <nav className="navigation">{nav.map(item => <button key={item.name} aria-current={section === item.name ? 'page' : undefined} className={'nav-link ' + (section === item.name ? 'active' : '')} onClick={() => navigate(item.name)}><Icon name={item.icon} size={22} /><span>{item.name}</span></button>)}</nav>
      <button className="assistant-entry" onClick={() => { setDetail(null); setDrawer(false); setModal('assistant'); }}><span className="assistant-avatar"><Image src="/brand/assistente.png" alt="" width={38} height={38} /></span><span>Assistente do<br />Comandante</span><Icon name="right" size={18} /></button>
      <p className="sidebar-foot">Painel institucional</p>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <button className="icon-button mobile-menu" aria-label="Abrir menu" onClick={() => setDrawer(true)}><Icon name="menu" /></button>
        <div className="breadcrumbs">{section}</div>
        {section !== 'Pautas e reuniões' && section !== 'Escala de serviço' && section !== 'Planejamento pedagógico' && section !== 'Acessos externos' && section !== 'Configurações' && section !== 'Documentos' && <label className="search-field"><Icon name="search" size={19} /><input aria-label="Pesquisar compromissos" placeholder="Pesquisar compromissos..." value={search} onChange={e => { setSearch(e.target.value); if (e.target.value && section !== 'Visão geral' && section !== 'Agenda de eventos') setSection('Agenda de eventos'); }} /></label>}
        <button className="icon-button notifications" aria-label={loadedMonth ? `${alerts.length} alertas de eventos` : 'Alertas de eventos'} onClick={() => setModal('alerts')}><Icon name="bell" /><span>{loadedMonth ? alerts.length : '—'}</span></button>
        <div className="profile"><span className="profile-dot">{profile.nome.slice(0, 1).toUpperCase()}</span><strong>{profile.nome}</strong></div><button className="auth-logout" onClick={guardedLogout} disabled={loggingOut || pautaBusy || escalaBusy || pedagogicoBusy || docsBusy}>{loggingOut ? "Saindo..." : "Sair"}</button>
      </header>

      <main className="content">
        {authMessage && <div role="alert" className="auth-feedback error auth-dashboard-error">{authMessage}</div>}
        {notice && <div className="notice" role="status"><Icon name="check" size={20} />{notice}<button className="icon-button" aria-label="Dispensar aviso" onClick={() => setNotice('')}><Icon name="close" size={18} /></button></div>}
        {section !== 'Planejamento pedagógico' && section !== 'Acessos externos' && section !== 'Configurações' && section !== 'Documentos' && <><div className="agenda-toolbar"><span>{dateLabel(today)} · Horário de Brasília</span><button className="secondary" onClick={refresh} disabled={loading}>{loading ? 'Atualizando...' : 'Atualizar agenda'}</button></div>
        {agendaError && <div role="alert" className="auth-feedback error agenda-error">{agendaError} <button className="text-button" onClick={refresh} disabled={loading}>Tentar novamente</button></div>}
        {loading && !loadedMonth && <p role="status" className="agenda-progress">Carregando compromissos...</p>}</>}
        {section === 'Visão geral' ? <>
          <div className="page-heading"><div><h1>{greeting}, Comandante!</h1><p>Acompanhe a rotina da unidade escolar.</p></div><button className="primary" onClick={addEvent}><Icon name="plus" /> Novo evento</button></div>
          <div className="metric-grid">
            {([{ title: 'Militares previstos em serviço', number: escalaResumo?.militaresEmServico ?? '—', icon: 'shield', target: 'Escala de serviço' }, { title: 'Reuniões · próximos 30 dias', number: loadedMonth ? upcoming.filter(e => e.categoria !== 'EVENTO').length : '—', icon: 'users', target: 'Pautas e reuniões' }, { title: 'Compromissos · próximos 30 dias', number: loadedMonth ? upcoming.length : '—', icon: 'calendar', target: 'Agenda de eventos' }, { title: 'Alertas de agenda', number: loadedMonth ? alerts.length : '—', icon: 'bell', target: 'alerts' }] as const).map(metric => <button className="metric" key={metric.title} onClick={() => metric.target === 'alerts' ? setModal('alerts') : navigate(metric.target)}><span className="metric-icon"><Icon name={metric.icon} size={26}/></span><span><small>{metric.title}</small><b>{metric.number}</b></span><Icon name="right" size={16} /></button>)}
          </div>
          <div className="dashboard-grid">
            <Panel title="Próximos compromissos" icon="calendar">{loadedMonth ? eventList(upcoming.filter(matches).slice(0, 4)) : <p className="empty">Aguardando dados da agenda.</p>}<button className="text-button" onClick={() => navigate('Agenda de eventos')}>Ver agenda completa <Icon name="arrow" size={17}/></button></Panel>
            <Panel title="Calendário" icon="calendar"><Calendar events={events} selected={selected} onSelect={selectDate}/><div className="selected-list">{monthLoading ? <p className="empty">Carregando mês...</p> : monthUnavailable ? <p className="empty">Não foi possível carregar o mês.</p> : eventList(selectedEvents)}</div></Panel>
            <Panel title="Alertas de agenda" icon="bell"><div className="alert-list">{!loadedMonth && <p className="empty">Aguardando dados dos alertas.</p>}{loadedMonth && alerts.length === 0 && <p className="empty">Nenhum compromisso nas próximas 48 horas.</p>}{alerts.map(e => <button key={e.id} className="alert-card" onClick={() => openDetail(e)}><span className="alert-tag">{dayDifference(e.date, today) === 0 ? 'Hoje' : dayDifference(e.date, today) === 1 ? 'Amanhã' : 'Em 2 dias'}</span><strong>{e.title}</strong><small>{shortDate(e.date)} · {e.time}</small></button>)}</div></Panel>
          </div>
          <div className="bottom-grid">
            <Panel title="Escala de hoje" icon="shield">
              {escalaResumoError ? <p className="empty">Não foi possível carregar a escala. Atualize o painel.</p> : !escalaResumo ? <p className="empty">Carregando escala...</p> : escalaHoje.length === 0 ? <p className="empty">Nenhum turno agendado para hoje.</p> : <div className="escala-dashboard-list">{escalaHoje.slice(0, 4).map(turno => <button className="escala-dashboard-row" key={turno.id} onClick={() => navigate('Escala de serviço')}><span><strong>{turno.postoGraduacao} {turno.nome}</strong><small>{turno.funcao}</small></span><span><small>{localParts(turno.inicio).date === escalaResumo.data ? '' : shortDate(localParts(turno.inicio).date) + ' · '}{localParts(turno.inicio).time} até {localParts(turno.fim).date === escalaResumo.data ? '' : shortDate(localParts(turno.fim).date) + ' · '}{localParts(turno.fim).time}</small></span><Icon name="right" size={16}/></button>)}{escalaHoje.length > 4 && <p className="muted">Mais {escalaHoje.length - 4} turno(s) na escala completa.</p>}</div>}<button className="text-button" onClick={() => navigate('Escala de serviço')}>Ver gestão de escalas <Icon name="arrow" size={17} /></button></Panel>
            <Panel title="Acessos rápidos" icon="external"><div className="quick-grid"><ExternalShortcut system="admin"/><ExternalShortcut system="education"/><button onClick={addEvent}><Icon name="calendar-plus"/>Novo evento</button><button onClick={() => navigate('Escala de serviço')}><Icon name="shield"/>Escalas</button></div></Panel>
          </div>
          <div className="pedag-dashboard"><Panel title={'Planejamento pedagógico · ' + currentYear} icon="book">
            {pedagogicoSummaryError ? <p className="empty">Não foi possível carregar o planejamento. Consulte o módulo.</p> : pedagogicoSummary?.ano === currentYear ?
              <div className="pedag-dashboard-summary"><span><b>{pedagogicoSummary.total}</b>Atividades cadastradas</span><span><b>{pedagogicoSummary.planejadas}</b>Planejadas</span><span><b>{pedagogicoSummary.concluidas}</b>Concluídas</span><span><b>{pedagogicoSummary.canceladas}</b>Canceladas</span></div>
              : <p className="empty">Carregando planejamento...</p>}
            <button className="text-button" onClick={() => navigate('Planejamento pedagógico')}>Ver calendário pedagógico <Icon name="arrow" size={17}/></button>
          </Panel></div>
        </> : section === 'Pautas e reuniões' ? <PautasModule key={pautaKey}
          events={events} month={month} monthLoading={monthLoading} monthUnavailable={monthUnavailable}
          onMonth={selectDate} onNewMeeting={addMeeting} onSessionExpired={onSessionExpired}
          onDirtyChange={setPautaDirty} onBusyChange={setPautaBusy} initialEvent={pautaTarget}/>
        : section === 'Escala de serviço' ? <EscalasModule key={escalaKey} initialMilitar={militarDraft} onSessionExpired={onSessionExpired} onChanged={refresh} onDirtyChange={setEscalaDirty} onBusyChange={setEscalaBusy}/>
        : section === 'Planejamento pedagógico' ? <PedagogicoModule onSessionExpired={onSessionExpired} onChanged={refresh} onDirtyChange={setPedagogicoDirty} onBusyChange={setPedagogicoBusy}/>
        : section === 'Agenda de eventos' ? <>
          <div className="page-heading"><div><h1>{section}</h1><p>Selecione um mês para consultar e organizar os compromissos da unidade.</p></div><button className="primary" onClick={addEvent}><Icon name="plus" /> Novo evento</button></div>
          <div className="agenda-grid"><Panel title="Calendário" icon="calendar"><Calendar events={events} selected={selected} onSelect={selectDate}/></Panel><Panel title="Compromissos cadastrados" icon="users">{monthLoading ? <p className="empty">Carregando mês...</p> : monthUnavailable ? <p className="empty">Não foi possível carregar o mês.</p> : eventList(visibleEvents)}</Panel></div>
        </> : section === 'Documentos' ? <DocumentosModule onSessionExpired={onSessionExpired} onBusyChange={setDocsBusy} onDirtyChange={setDocsDirty}/>
        : section === 'Acessos externos' ? <ExternalAccess/>
        : section === 'Configurações' ? <>
          <div className="page-heading"><div><h1>Configurações</h1><p>Personalize a experiência do painel.</p></div></div>
          <Panel title="Acessibilidade visual" icon="settings"><label className="setting-row"><span><strong>Chamas animadas</strong><small>Desative o movimento do fundo quando desejar.</small></span><input type="checkbox" checked={motion} onChange={e => setMotion(e.target.checked)} /></label></Panel>
          <AuditoriaModule onSessionExpired={onSessionExpired}/>
        </> : <>
          <div className="page-heading"><div><h1>{section}</h1><p>Módulo em preparação.</p></div></div>
          <Panel title={section} icon={nav.find(n => n.name === section)?.icon || 'file'}><p className="empty">A interface inicial está disponível. Os dados e operações deste módulo serão implementados nas próximas fases.</p><button className="secondary" onClick={() => navigate('Visão geral')}>Voltar à visão geral</button></Panel>
        </>}
      </main>
    </div>

    {modal === 'assistant' ? <AssistenteModule onClose={closeDialog} onSessionExpired={onSessionExpired} onReview={reviewAssistantForm} onReviewMilitar={reviewAssistantMilitar} onManual={addEvent}/>
    : (modal || detail) && <div className="modal-backdrop" onClick={closeDialog}><section role="dialog" aria-modal="true" aria-labelledby="dialog-title" className="dialog" onClick={e => e.stopPropagation()}>
      <header><h2 id="dialog-title">{detail ? detail.title : modal === 'event' ? (editing ? 'Editar evento' : 'Novo evento') : 'Alertas de agenda'}</h2><button autoFocus className="icon-button" aria-label="Fechar janela" disabled={saving} onClick={closeDialog}><Icon name="close"/></button></header>
      {currentDetail ? <div className="dialog-body">
        <p><strong>Data:</strong> {shortDate(currentDetail.date)}</p><p><strong>Horário:</strong> {currentDetail.time}</p>
        {currentDetail.fim && <p><strong>Término:</strong> {shortDate(localParts(currentDetail.fim).date)} · {localParts(currentDetail.fim).time}</p>}
        <p><strong>Local:</strong> {currentDetail.place || 'A definir'}</p><p><strong>Categoria:</strong> {currentDetail.type}</p>
        <p><strong>Situação:</strong> <span className={'agenda-status ' + currentDetail.situacao.toLowerCase()}>{statusLabels[currentDetail.situacao]}</span></p>
        {currentDetail.descricao && <p className="agenda-description"><strong>Descrição:</strong> {currentDetail.descricao}</p>}
        {isMeeting(currentDetail.categoria) && <button className="secondary" disabled={saving || pautaBusy || escalaBusy || pedagogicoBusy || docsBusy} onClick={() => openPauta(currentDetail)}>Abrir pauta e ata</button>}
        {formError && <p className="auth-feedback error" role="alert">{formError}</p>}
        {currentDetail.situacao === 'AGENDADO' && (confirmCancel ? <div className="agenda-confirm">
          <p><strong>Cancelar este compromisso?</strong> Ele será retirado dos alertas e permanecerá no histórico.</p>
          <button className="secondary" disabled={saving} onClick={() => setConfirmCancel(false)}>Voltar</button>
          <button className="agenda-danger" disabled={saving} onClick={() => handleCancel(currentDetail)}>{saving ? 'Cancelando...' : 'Confirmar cancelamento'}</button>
        </div> : <div className="agenda-actions"><button className="primary" disabled={saving} onClick={() => editEvent(currentDetail)}>Editar evento</button>
          <button className="secondary" disabled={saving} onClick={() => setConfirmCancel(true)}>Cancelar evento</button></div>)}
      </div>
      : modal === 'event' ? <form className="dialog-body form-grid" onSubmit={handleCreate}>
        <fieldset disabled={saving} className="agenda-fields">
        <label>Título<input required maxLength={160} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="Ex.: reunião pedagógica" /></label>
        <div className="form-row"><label>Data<input type="date" required value={form.date} onChange={e => setForm({ ...form, date: e.target.value })}/></label><label>Horário<input type="time" required value={form.time} onChange={e => setForm({ ...form, time: e.target.value })}/></label></div>
        <div className="form-row"><label>Data de término (opcional)<input type="date" value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })}/></label><label>Hora de término<input type="time" value={form.endTime} onChange={e => setForm({ ...form, endTime: e.target.value })}/></label></div>
        <label>Categoria<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value as Category })}>{Object.entries(CATEGORIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label>Local<input maxLength={160} value={form.place} onChange={e => setForm({ ...form, place: e.target.value })} placeholder="Ex.: sala de reuniões"/></label>
        <label>Descrição (opcional)<textarea rows={3} maxLength={5000} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })}/></label>
        </fieldset>
        {formError && <p className="auth-feedback error" role="alert">{formError}</p>}
        <p className="muted">Horários de Brasília. O compromisso será salvo no banco de dados.</p>
        <button className="primary" disabled={saving} type="submit"><Icon name="check"/>{saving ? 'Salvando...' : editing ? 'Salvar alterações' : 'Cadastrar evento'}</button>
      </form>

      : <div className="dialog-body">{eventList(alerts)}<p className="muted">Compromissos agendados nas próximas 48 horas. Os alertas são atualizados durante o uso do sistema e ao voltar à janela.</p></div>}
    </section></div>}
  </div>;
}
