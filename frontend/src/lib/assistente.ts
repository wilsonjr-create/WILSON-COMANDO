import { ASSISTENTE_ENDPOINT, AssistenteError, LIMITE_PEDIDO, mensagemErro, validarResposta, type RespostaAssistente } from './assistente-contract';

export async function proporEvento(mensagem: string, signal?: AbortSignal): Promise<RespostaAssistente> {
  const pedido = mensagem.trim();
  if (!pedido || pedido.length > LIMITE_PEDIDO) throw new AssistenteError(400, mensagemErro(400));
  const base = { cache: 'no-store' as const, credentials: 'same-origin' as const };
  const csrfSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000);
  const propostaSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(105000)]) : AbortSignal.timeout(105000);
  try {
    const csrfResponse = await fetch('/api/v1/auth/csrf', { ...base, signal: csrfSignal });
    if (!csrfResponse.ok) throw new AssistenteError(csrfResponse.status, mensagemErro(csrfResponse.status));
    const csrf: unknown = await csrfResponse.json();
    if (!csrf || typeof csrf !== 'object' || !('headerName' in csrf) || csrf.headerName !== 'X-CSRF-TOKEN'
      || !('token' in csrf) || typeof csrf.token !== 'string' || !csrf.token) throw new AssistenteError(502, mensagemErro(502));
    const response = await fetch(ASSISTENTE_ENDPOINT, {
      ...base, method: 'POST', signal: propostaSignal,
      headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrf.token },
      body: JSON.stringify({ mensagem: pedido }),
    });
    if (!response.ok) throw new AssistenteError(response.status, mensagemErro(response.status));
    try { return validarResposta(await response.json()); }
    catch { throw new AssistenteError(502, mensagemErro(502)); }
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error instanceof AssistenteError) throw error;
    const status = error instanceof Error && error.name === 'TimeoutError' ? 504 : 503;
    throw new AssistenteError(status, mensagemErro(status));
  }
}
