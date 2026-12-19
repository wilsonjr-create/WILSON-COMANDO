'use client';

import { useEffect, useState } from 'react';
import Icon, { type IconName } from './Icon';
import { AuditoriaError, dataBrasilia } from '../lib/auditoria-contract';
import { TIPOS_ACESSO, type FiltrosAcessos, type PaginaAcessos, type RegistroAcesso, type TipoAcesso } from '../lib/auditoria-acessos-contract';
import { listarAcessos } from '../lib/auditoria-acessos';

type Props = { onSessionExpired: () => void };
const PAGE_SIZE = 30;
const ICONES: Record<TipoAcesso, IconName> = { LOGIN_SUCESSO: 'check', LOGIN_FALHA: 'alert', LOGIN_LIMITADO: 'shield', LOGOUT: 'external' };

export function AcessosLista({ registros }: { registros: RegistroAcesso[] }) {
  if (!registros.length) return <p className="audit-empty">Nenhum acesso registrado neste filtro.</p>;
  return <ul className="audit-list" aria-label="Acessos registrados">
    {registros.map(item => <li className="audit-row audit-access-row" key={item.id}>
      <div className="audit-operation">
        <span className="audit-icon" data-tipo={item.tipo}><Icon name={ICONES[item.tipo]} size={21}/></span>
        <div><strong>{TIPOS_ACESSO[item.tipo]}</strong><span>Autenticação</span></div>
      </div>
      <div className="audit-meta"><span className="audit-label">Usuário autenticado</span>
        <strong>{item.ator ?? 'Não identificado'}</strong></div>
      <div className="audit-meta"><span className="audit-label">Data e horário de Brasília</span>
        <time dateTime={item.ocorridoEm}>{dataBrasilia(item.ocorridoEm)}</time></div>
    </li>)}
  </ul>;
}
type PageProps = Props & { filtros: FiltrosAcessos; numero: number; onNext: (cursor: string) => void; onPrevious: () => void; onRetry: () => void };
type State = { type: 'loading' } | { type: 'error'; status: number; message: string } | { type: 'ready'; data: PaginaAcessos };
function AcessosPagina({ filtros, numero, onNext, onPrevious, onRetry, onSessionExpired }: PageProps) {
  const [state, setState] = useState<State>({type:'loading'});
  const { tipo, antesDe, tamanho } = filtros;
  useEffect(() => {
    const controller = new AbortController();
    listarAcessos({ tipo, antesDe, tamanho }, controller.signal).then(data => {
      if (!controller.signal.aborted) setState({type:'ready',data});
    }).catch(e => {
      if (controller.signal.aborted) return;
      if (e instanceof AuditoriaError && e.status === 401) { onSessionExpired(); return; }
      setState({type:'error',status:e instanceof AuditoriaError ? e.status : 503,
        message:e instanceof AuditoriaError ? e.message : 'Histórico de acessos indisponível. Confira a conexão.'});
    });
    return () => controller.abort();
  }, [tipo, antesDe, tamanho, onSessionExpired]);
  if (state.type === 'loading') return <p className="audit-empty" role="status">Carregando histórico de acessos...</p>;
  if (state.type === 'error') return <div className="audit-empty">
    <p className="auth-feedback error" role="alert">{state.message}</p>
    {state.status !== 403 && <button type="button" className="secondary" onClick={onRetry}>Tentar novamente</button>}
    {numero > 1 && <button type="button" className="secondary" onClick={onPrevious}>Página anterior</button>}
  </div>;
  const { registros, proximoAntesDe } = state.data;
  return <>
    <p className="audit-count" role="status">{registros.length === 1 ? '1 registro nesta página' : registros.length + ' registros nesta página'}</p>
    <AcessosLista registros={registros}/>
    {(numero > 1 || proximoAntesDe !== null) && <nav className="audit-pagination" aria-label="Paginação dos acessos">
      <button className="secondary" type="button" disabled={numero <= 1} onClick={onPrevious}><Icon name="left" size={16}/> Anterior</button>
      <span>Página {numero}</span>
      <button className="secondary" type="button" disabled={!proximoAntesDe} onClick={() => {if (proximoAntesDe) onNext(proximoAntesDe);}}>Próxima <Icon name="right" size={16}/></button>
    </nav>}
  </>;
}

export default function AuditoriaAcessos({ onSessionExpired }: Props) {
  const [tipo, setTipo] = useState<TipoAcesso | ''>('');
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const [revision, setRevision] = useState(0);
  const cursor = cursors[cursors.length - 1];
  function reset() { setCursors([undefined]); setRevision(r => r + 1); }
  return <div className="audit-view">
    <div className="audit-heading">
      <div>
        <h3 className="audit-subtitle">Histórico de acessos</h3>
        <p>Consulte os registros de autenticação. Somente leitura.</p>
      </div>
      <button type="button" className="secondary" onClick={reset}>Atualizar histórico</button>
    </div>
    <div className="audit-filters">
      <label htmlFor="audit-tipo-acesso">Filtrar por tipo de acesso</label>
      <select id="audit-tipo-acesso" value={tipo} onChange={e=>{setTipo(e.target.value as TipoAcesso | ''); reset();}}>
        <option value="">Todos os acessos</option>
        {Object.entries(TIPOS_ACESSO).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select>
    </div>
    <AcessosPagina key={JSON.stringify([tipo,cursor,revision])}
      filtros={{tipo:tipo || undefined, antesDe:cursor, tamanho:PAGE_SIZE}} numero={cursors.length}
      onSessionExpired={onSessionExpired} onRetry={()=>setRevision(r=>r+1)}
      onNext={next=>setCursors(current=>current[current.length-1] === cursor ? [...current,next] : current)}
      onPrevious={()=>setCursors(current=>current.length>1 ? current.slice(0,-1) : current)}/>
    <p className="audit-footnote">Usuários digitados em tentativas malsucedidas não são armazenados. O histórico registra apenas eventos capturados desde a implantação da auditoria de acessos.</p>
  </div>;
}
