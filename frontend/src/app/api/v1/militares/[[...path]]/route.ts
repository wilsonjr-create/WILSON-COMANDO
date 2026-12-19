import { forwardEscala } from '../../../../../lib/escala-proxy';

type Context = { params: Promise<{ path?: string[] }> };
export async function GET(request: Request, { params }: Context) {
  return forwardEscala(request, 'militares', 'GET', (await params).path || []);
}
export async function POST(request: Request, { params }: Context) {
  return forwardEscala(request, 'militares', 'POST', (await params).path || []);
}
export async function PUT(request: Request, { params }: Context) {
  return forwardEscala(request, 'militares', 'PUT', (await params).path || []);
}
