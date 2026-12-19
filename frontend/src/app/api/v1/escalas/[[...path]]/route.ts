import { forwardEscala } from '../../../../../lib/escala-proxy';

type Context = { params: Promise<{ path?: string[] }> };
export async function GET(request: Request, { params }: Context) {
  return forwardEscala(request, 'escalas', 'GET', (await params).path || []);
}
export async function POST(request: Request, { params }: Context) {
  return forwardEscala(request, 'escalas', 'POST', (await params).path || []);
}
export async function PUT(request: Request, { params }: Context) {
  return forwardEscala(request, 'escalas', 'PUT', (await params).path || []);
}
