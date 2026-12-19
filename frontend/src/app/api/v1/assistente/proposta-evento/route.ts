import { forwardAssistente } from '../../../../../lib/assistente-proxy';

export async function POST(request: Request) {
  return forwardAssistente(request);
}
