import { forwardPedagogico } from '../../../../../lib/pedagogico-proxy';

type Context = { params: Promise<{ path?: string[] }> };
export async function GET(request: Request, { params }: Context) {
  return forwardPedagogico(request, 'GET', (await params).path || []);
}
export async function POST(request: Request, { params }: Context) {
  return forwardPedagogico(request, 'POST', (await params).path || []);
}
export async function PUT(request: Request, { params }: Context) {
  return forwardPedagogico(request, 'PUT', (await params).path || []);
}
