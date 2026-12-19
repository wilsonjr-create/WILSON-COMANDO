'use client';

import { useEffect, useState } from 'react';
import Icon from './Icon';
import { ACOES, MODULOS, AuditoriaError, dataBrasilia, type Filtros, type Modulo, type Pagina, type Registro } from '../lib/auditoria-contract';
import { listarAuditoria } from '../lib/auditoria';
import AuditoriaAcessos from './AuditoriaAcessos';
import './auditoria.css';

type Props = { onSessionExpired: () => void };
const PAGE_SIZE = 30;

export function AuditoriaLista({ registros, onRegistro }: { registros: Registro[]; onRegistro: (id: string) => void }) {
  if (!registros.length) return <p className="audit-empty">Nenhuma operação registrada neste filtro.</p>;
  return <ul className="audit-list" aria-label="Operações registradas">
    {registros.map(item => <li className="audit-row" key={item.id}>
      <div className="audit-operation">
        <span className="audit-icon"><Icon name="file" size={21}/></span>
        <div><strong>{ACOES[item.acao]}</strong><span>{MODULOS[item.modulo]}</span></div>
      </div>
      <div className="audit-meta"><span className="audit-label">Responsável</span>
        <strong>{item.ator === 'SEM_SESSAO' ? 'Sem sessão identificada' : item.ator}</strong></div>
      <div className="audit-meta"><span className="audit-label">Data e horário de Brasília</span>
        <time dateTime={item.ocorridoEm}>{dataBrasilia(item.ocorridoEm)}</time></div>
      <details className="audit-details">
        <summary>Detalhes</summary>
        <div className="audit-details-body">
          <span>ID da operação: {item.id} · Versão do registro: {item.versao}</span>
          <span>ID do registro: <code>{item.registroId}</code></span>
          <button type="button" className="secondary" onClick={() => onRegistro(item.registroId)}>Histórico deste registro</button>
        </div>
      </details>
    </li>)}
  </ul>;
}

type PageProps = Props & {
  filtros: Filtros; numero: number;
  onNext: (cursor: string) => void; onPrevious: () => void; onRetry: () => void;
  onRegistro: (id: string) => void;
};
type State = { type: 'loading' } | { type: 'error'; status: number; message: string } | { type: 'ready'; data: Pagina };

function AuditoriaPagina({ filtros, numero, onNext, onPrevious, onRetry, onRegistro, onSessionExpired }: PageProps) {
  const [state, setState] = useState<State>({ type: 'loading' });
  const { modulo, registroId, antesDe, tamanho } = filtros;
  useEffect(() => {
    const controller = new AbortController();
    listarAuditoria({ modulo, registroId, antesDe, tamanho }, controller.signal).then(data => {
      if (!controller.signal.aborted) setState({ type: 'ready', data });
    }).catch(e => {
      if (controller.signal.aborted) return;
      if (e instanceof AuditoriaError && e.status === 401) {
        // Never retain private records after the server reports an expired session.
        onSessionExpired();
        return;
      }
      setState({ type: 'error', status: e instanceof AuditoriaError ? e.status : 503,
        message: e instanceof AuditoriaError ? e.message : 'Histórico indisponível. Confira a conexão com o servidor.' });
    });
    return () => controller.abort();
  }, [modulo, registroId, antesDe, tamanho, onSessionExpired]);

  if (state.type === 'loading') return <p className="audit-empty" role="status">Carregando histórico...</p>;
  if (state.type === 'error') return <div className="audit-empty">
    <p className="auth-feedback error" role="alert">{state.message}</p>
    {state.status !== 403 && <button type="button" className="secondary" onClick={onRetry}>Tentar novamente</button>}
    {numero > 1 && <button type="button" className="secondary" onClick={onPrevious}>Página anterior</button>}
  </div>;
  const { registros, proximoAntesDe } = state.data;
  return <>
    <p className="audit-count" role="status">{registros.length === 1 ? '1 operação nesta página' : registros.length + ' operações nesta página'}</p>
    <AuditoriaLista registros={registros} onRegistro={onRegistro}/>
    {(numero > 1 || proximoAntesDe !== null) && <nav className="audit-pagination" aria-label="Paginação do histórico">
      <button type="button" className="secondary" disabled={numero <= 1} onClick={onPrevious}><Icon name="left" size={16}/> Anterior</button>
      <span>Página {numero}</span>
      <button type="button" className="secondary" disabled={proximoAntesDe === null} onClick={() => { if (proximoAntesDe) onNext(proximoAntesDe); }}>Próxima <Icon name="right" size={16}/></button>
    </nav>}
  </>;
}

function AuditoriaOperacoes({ onSessionExpired }: Props) {
  const [modulo, setModulo] = useState<Modulo | ''>('');
  const [registro, setRegistro] = useState<string | undefined>();
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const [revision, setRevision] = useState(0);
  const cursor = cursors[cursors.length - 1];
  function reset() { setCursors([undefined]); setRevision(r => r + 1); }
  function filtrarRegistro(id: string) { setRegistro(id); setModulo(''); reset(); }

  return <div className="audit-view">
    <div className="audit-heading">
      <div>
        <h3 className="audit-subtitle">Alterações dos módulos</h3>
        <p>Consulte as alterações registradas no sistema. Somente leitura.</p>
      </div>
      <button type="button" className="secondary" onClick={reset}>Atualizar histórico</button>
    </div>
    <div className="audit-filters">
      <label htmlFor="audit-modulo">Filtrar por módulo</label>
      <select id="audit-modulo" value={modulo} onChange={e => { setModulo(e.target.value as Modulo | ''); reset(); }}>
        <option value="">Todos os módulos</option>
        {Object.entries(MODULOS).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
      </select>
      {registro && <div className="audit-record-filter"><span>Registro selecionado: <code>{registro}</code></span>
        <button type="button" className="secondary" onClick={() => { setRegistro(undefined); reset(); }}>Limpar registro</button>
      </div>}
    </div>
    <AuditoriaPagina key={JSON.stringify([modulo, registro, cursor, revision])}
      filtros={{ modulo: modulo || undefined, registroId: registro, antesDe: cursor, tamanho: PAGE_SIZE }} numero={cursors.length}
      onSessionExpired={onSessionExpired} onRegistro={filtrarRegistro} onRetry={() => setRevision(r => r + 1)}
      onNext={next => setCursors(current => current[current.length - 1] === cursor ? [...current, next] : current)}
      onPrevious={() => setCursors(current => current.length > 1 ? current.slice(0, -1) : current)}/>
    <p className="audit-footnote">O histórico começa na implantação da auditoria. Operações anteriores não aparecem aqui.</p>
  </div>;
}

export default function AuditoriaModule({ onSessionExpired }: Props) {
  const [view, setView] = useState<'operacoes' | 'acessos'>('operacoes');
  return <section className="panel audit-panel" aria-labelledby="audit-heading">
    <h2 id="audit-heading" className="panel-title"><Icon name="shield"/> Histórico de auditoria</h2>
    <div className="audit-switch" role="group" aria-label="Tipo de histórico">
      <button type="button" aria-pressed={view === 'operacoes'} onClick={() => setView('operacoes')}>
        <Icon name="file" size={19}/> Alterações do sistema
      </button>
      <button type="button" aria-pressed={view === 'acessos'} onClick={() => setView('acessos')}>
        <Icon name="shield" size={19}/> Acessos ao sistema
      </button>
    </div>
    {view === 'operacoes' ? <AuditoriaOperacoes onSessionExpired={onSessionExpired}/>
      : <AuditoriaAcessos onSessionExpired={onSessionExpired}/>}
  </section>;
}
