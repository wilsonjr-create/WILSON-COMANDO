'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Image from 'next/image';
import Icon from './Icon';
import { CATEGORIES, type EventForm } from '../lib/agenda';
import { AssistenteError, LIMITE_PEDIDO, propostaParaFormulario, type RespostaAssistente } from '../lib/assistente-contract';
import type { MilitarForm } from '../lib/escalas';
import { proporEvento } from '../lib/assistente';
import './assistente.css';

const exemplos = [
  'Agende uma reunião pedagógica amanhã às 9h.',
  'Marque uma reunião dos professores na próxima segunda às 10h.',
  'Cadastre o militar João da Silva, posto 3º Sargento.',
  'Crie um evento cívico amanhã das 8h às 10h no pátio.',
];
const dataBR = (d: string) => d.split('-').reverse().join('/');
type Props = { onClose: () => void; onSessionExpired: () => void; onReview: (form: EventForm) => void; onReviewMilitar: (form: MilitarForm) => void; onManual: () => void };

export default function AssistenteModule({ onClose, onSessionExpired, onReview, onReviewMilitar, onManual }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const ativa = useRef<AbortController | null>(null);
  const [mensagem, setMensagem] = useState('');
  const [pedidoEnviado, setPedidoEnviado] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const [resposta, setResposta] = useState<RespostaAssistente | null>(null);

  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    input.current?.focus();
    return () => {
      ativa.current?.abort();
      ativa.current = null;
      if (node?.open) node.close();
    };
  }, []);

  function editar(value: string) {
    setMensagem(value); setResposta(null); setErro(''); setPedidoEnviado('');
  }
  function cancelar() {
    ativa.current?.abort(); ativa.current = null;
    setBusy(false); setErro(''); setResposta(null); setPedidoEnviado('');
    input.current?.focus();
  }
  function fechar() { ativa.current?.abort(); onClose(); }
  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (ativa.current || !mensagem.trim() || mensagem.trim().length > LIMITE_PEDIDO) return;
    const controller = new AbortController();
    ativa.current = controller;
    setBusy(true); setErro(''); setResposta(null); setPedidoEnviado(mensagem.trim());
    try {
      const retorno = await proporEvento(mensagem, controller.signal);
      if (!controller.signal.aborted && ativa.current === controller) setResposta(retorno);
    } catch (error) {
      if (controller.signal.aborted || ativa.current !== controller) return;
      if (error instanceof AssistenteError && error.status === 401) { onSessionExpired(); return; }
      setErro(error instanceof AssistenteError ? error.message : 'Não foi possível receber a resposta. Tente novamente.');
    } finally {
      if (ativa.current === controller) { ativa.current = null; setBusy(false); }
    }
  }
  const proposta = resposta?.situacao === 'PROPOSTA' ? propostaParaFormulario(resposta.proposta) : null;

  const militar = resposta?.situacao === 'PROPOSTA_MILITAR' ? resposta.proposta : null;

  return <dialog ref={dialog} className="wc-assistente" aria-labelledby="assistente-title"
    onCancel={e => { e.preventDefault(); fechar(); }}>
    <header className="wc-assistente-header">
      <div className="wc-assistente-brand">
        <span className="wc-assistente-logo"><Image src="/brand/assistente.png" width={60} height={60} alt="" /></span>
        <div><h2 id="assistente-title">Assistente do Comandante</h2><p>Agenda e cadastro de militares</p></div>
      </div>
      <button type="button" className="wc-assistente-close" aria-label="Fechar assistente" onClick={fechar}><Icon name="close"/></button>
    </header>
    <div className="wc-assistente-body">
      <section className="wc-assistente-intro">
        <strong>Às ordens, Comandante!</strong>
        <p>Peça para agendar um compromisso ou cadastrar um militar. Eu preparo os detalhes para sua conferência.</p>
      </section>
      <div className="wc-assistente-examples">
        <strong>Experimente um destes pedidos:</strong>
        {exemplos.map(exemplo => <button type="button" key={exemplo} disabled={busy}
          onClick={() => { editar(exemplo); input.current?.focus(); }}><Icon name="calendar-plus" size={20}/><span>{exemplo}</span><Icon name="right" size={17}/></button>)}
      </div>
      <form className="wc-assistente-form" onSubmit={enviar} aria-busy={busy}>
        <label htmlFor="assistente-pedido">O que deseja fazer?</label>
        <textarea id="assistente-pedido" ref={input} value={mensagem} rows={3} maxLength={LIMITE_PEDIDO}
          required disabled={busy} onChange={e => editar(e.target.value)}
          placeholder="Ex.: agende uma reunião pedagógica amanhã às 9h" aria-describedby="assistente-privacidade assistente-contagem"/>
        <div className="wc-assistente-input-meta">
          <p id="assistente-privacidade">Não inclua nomes de alunos, dados restritos ou senhas.</p>
          <span id="assistente-contagem">{mensagem.length}/{LIMITE_PEDIDO}</span>
        </div>
        <div className="wc-assistente-actions">
          <button type="submit" className="primary" disabled={busy || !mensagem.trim()}><Icon name="arrow"/>{busy ? 'Preparando proposta...' : 'Enviar pedido'}</button>
          {busy ? <button type="button" className="secondary" onClick={cancelar}>Cancelar solicitação</button>
            : <button type="button" className="secondary" onClick={() => { editar(''); input.current?.focus(); }} disabled={!mensagem}>Limpar</button>}
        </div>
      </form>
      <div className="wc-assistente-feedback" aria-live="polite" aria-atomic="true">
        {busy && <div className="wc-assistente-wait"><span className="wc-assistente-spinner" aria-hidden="true"/><div><strong>Interpretando seu pedido</strong><p>Preparando os dados para sua conferência.</p></div></div>}
        {erro && <section className="wc-assistente-error" role="alert"><Icon name="alert" size={22}/><div><strong>Não foi possível concluir a consulta.</strong><p>{erro}</p></div></section>}
        {resposta && !proposta && !militar && <section className="wc-assistente-reply"><strong>{resposta.situacao === 'FORA_ESCOPO' ? 'Ainda não posso atender este pedido' : 'Preciso de mais informações'}</strong><p>{resposta.mensagem}</p><p>Complete o pedido acima e envie novamente.</p></section>}
        {resposta && proposta && <section className="wc-assistente-proposta">
          <div className="wc-assistente-proposta-title"><Icon name="check" size={22}/><div><h3>Proposta de compromisso</h3><p>Ainda não cadastrada</p></div></div>
          <p className="wc-assistente-original"><strong>Seu pedido:</strong> {pedidoEnviado}</p>
          <dl>
            <div className="wc-assistente-proposta-wide"><dt>Evento</dt><dd>{proposta.title}</dd></div>
            <div><dt>Data</dt><dd>{dataBR(proposta.date)}</dd></div>
            <div><dt>Horário de Brasília</dt><dd>{proposta.time}</dd></div>
            <div><dt>Término</dt><dd>{proposta.endDate ? dataBR(proposta.endDate) + ' às ' + proposta.endTime : 'Não informado'}</dd></div>
            <div><dt>Categoria</dt><dd>{CATEGORIES[proposta.category]}</dd></div>
            <div className="wc-assistente-proposta-wide"><dt>Local</dt><dd>{proposta.place || 'A definir'}</dd></div>
          </dl>
          <p>{resposta.mensagem}</p>
          <button type="button" className="primary wc-assistente-review" onClick={() => onReview(proposta)}><Icon name="calendar-plus"/>Revisar no formulário</button>
          <p className="wc-assistente-note">O evento só será cadastrado se você confirmar no formulário.</p>
        </section>}
        {resposta && militar && <section className="wc-assistente-proposta">
          <div className="wc-assistente-proposta-title"><Icon name="check" size={22}/><div><h3>Proposta de cadastro militar</h3><p>Ainda não cadastrada</p></div></div>
          <p className="wc-assistente-original"><strong>Seu pedido:</strong> {pedidoEnviado}</p>
          <dl>
            <div className="wc-assistente-proposta-wide"><dt>Nome completo</dt><dd>{militar.nome}</dd></div>
            <div><dt>Posto ou graduação</dt><dd>{militar.postoGraduacao}</dd></div>
            <div><dt>Situação inicial</dt><dd>Ativo</dd></div>
          </dl>
          <p>{resposta.mensagem}</p>
          <button type="button" className="primary wc-assistente-review" onClick={() => onReviewMilitar(militar)}><Icon name="shield"/>Revisar no formulário</button>
          <p className="wc-assistente-note">O militar só será cadastrado se você confirmar no formulário.</p>
        </section>}
      </div>
      <footer className="wc-assistente-footer"><button type="button" className="text-button" onClick={() => { ativa.current?.abort(); onManual(); }}><Icon name="calendar" size={19}/>Cadastrar evento manualmente</button></footer>
    </div>
  </dialog>;
}
