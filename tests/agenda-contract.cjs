// Contract regression tests with a simulated Spring API, not a real database.
// Run from repository root: node tests/agenda-contract.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const ts = require(path.join(root, 'frontend/node_modules/typescript'));
function load(file) {
  const module = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('exports', 'module', source)(module.exports, module);
  return module.exports;
}
const agenda = load('frontend/src/lib/agenda.ts');
const route = load('frontend/src/app/api/v1/eventos/[[...path]]/route.ts');
const id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const id2 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
let stored = null;
let validSession = true;
let forwards = 0;
let passed = 0;
function pass(name) { passed++; console.log('PASS: ' + name); }
const problem = (status, detail) => Response.json({ detail }, { status });
async function mockBackend(url, opts) {
  forwards++;
  assert.equal(url.origin, 'http://127.0.0.1:8085');
  assert.equal(opts.headers.get('cookie'), 'WCSESSION=test');
  assert.equal(opts.cache, 'no-store');
  if (!validSession) return new Response(null, { status: 401 });
  const segments = url.pathname.split('/').slice(4);
  const method = opts.method;
  if (method !== 'GET' && opts.headers.get('X-CSRF-TOKEN') !== 'fresh-token') return new Response(null, { status: 403 });
  if (method === 'POST' && segments.length === 0) {
    const record = JSON.parse(opts.body);
    assert(!Object.hasOwn(record, 'versao'));
    if (record.titulo === 'INVALID') return problem(400, 'Título inválido.');
    stored = { ...record, id, situacao: 'AGENDADO', versao: 0 };
    return Response.json(stored, { status: 201 });
  }
  if (method === 'PUT' && segments[0] === id) {
    const record = JSON.parse(opts.body);
    if (record.versao !== stored.versao || stored.situacao !== 'AGENDADO') return problem(409, 'O evento foi alterado.');
    stored = { ...stored, ...record, versao: stored.versao + 1 };
    return Response.json(stored);
  }
  if (method === 'POST' && segments[1] === 'cancelar') {
    if (Number(url.searchParams.get('versao')) !== stored.versao) return problem(409, 'O evento foi alterado.');
    stored = { ...stored, situacao: 'CANCELADO', versao: stored.versao + 1 };
    return Response.json(stored);
  }
  const page = Number(url.searchParams.get('pagina'));
  if (segments[0] === 'alertas') {
    const eventos = stored?.situacao === 'AGENDADO' ? [stored] : [];
    return Response.json({ eventos, pagina: page, totalPaginas: eventos.length ? 1 : 0 });
  }
  if (method === 'GET' && segments.length === 0) {
    assert(url.searchParams.has('de') && url.searchParams.has('ate'));
    const eventos = page === 0 ? [stored] : [{ ...stored, id: id2, titulo: 'Segundo evento' }];
    return Response.json({ eventos, pagina: page, totalPaginas: 2 });
  }
  return problem(404, 'Não encontrado.');
}
async function callRoute(relative, method = 'GET', opts = {}) {
  const url = new URL(relative, 'http://localhost:3010');
  const headers = { Cookie: 'WCSESSION=test; privateOtherCookie=do-not-forward', Origin: 'http://localhost:3010', ...opts.headers };
  if (opts.noCookie) delete headers.Cookie;
  const req = new Request(url, { method, headers, ...(opts.body !== undefined ? { body: opts.body } : {}) });
  const result = await route[method](req, { params: Promise.resolve({ path: url.pathname.split('/').slice(4) }) });
  assert.equal(result.headers.get('cache-control'), 'private, no-store');
  return result;
}
global.fetch = async (url, opts = {}) => {
  if (url instanceof URL) return mockBackend(url, opts);
  if (url === '/api/v1/auth/csrf') return Response.json({ headerName: 'X-CSRF-TOKEN', token: 'fresh-token' });
  return callRoute(url, opts.method, { headers: opts.headers, body: opts.body });
};

(async () => {
  assert.equal(agenda.localInstant('2026-12-18', '08:30'), '2026-12-18T11:30:00.000Z'); pass('Brasília to UTC');
  assert.deepEqual(agenda.localParts('2026-12-19T01:15:00Z').date, '2026-12-18'); pass('UTC midnight boundary');
  assert.deepEqual(agenda.monthRange('2026-12'), { de: '2026-12-01T03:00:00.000Z', ate: '2027-01-01T03:00:00.000Z' }); pass('month/year boundary');
  assert.throws(() => agenda.localInstant('2026-02-30','09:00')); pass('invalid date rejected');
  const form = { title: 'Reunião de teste', date: '2026-12-18', time: '19:00', endDate: '', endTime: '', category: 'PEDAGOGICA', place: 'Sala de reuniões', description: 'Registro de teste' };
  assert.throws(() => agenda.payload({ ...form, endDate: form.date, endTime: '18:00' })); pass('end before start rejected');
  assert.throws(() => agenda.payload({ ...form, endDate: form.date })); pass('incomplete end rejected');
  const created = await agenda.saveEvent(form); assert.equal(created.id, id); assert.equal(created.time, '19:00'); pass('create through proxy and CSRF');
  const range = agenda.monthRange('2026-12');
  assert.equal((await agenda.listEvents(range.de, range.ate)).length, 2); pass('list all pages');
  assert.equal((await agenda.listAlerts()).length, 1); pass('server alerts');
  const updated = await agenda.saveEvent({ ...agenda.makeForm(created), title: 'Título alterado' }, created);
  assert.equal(updated.versao, 1); assert.equal(updated.title, 'Título alterado'); pass('versioned update');
  await assert.rejects(agenda.saveEvent(form, created), e => e.status === 409); pass('stale update conflict');
  const canceled = await agenda.cancelEvent(updated); assert.equal(canceled.situacao, 'CANCELADO'); pass('versioned cancel');
  assert.equal((await agenda.listAlerts()).length, 0); pass('canceled event leaves alerts');
  assert.equal((await agenda.listEvents(range.de, range.ate))[0].situacao, 'CANCELADO'); pass('canceled event retained in history');
  let count = forwards;
  assert.equal((await callRoute('/api/v1/eventos', 'GET', { noCookie: true })).status, 401); assert.equal(forwards, count); pass('anonymous rejected');
  assert.equal((await callRoute('/api/v1/eventos', 'POST', { headers: { Origin: 'https://other.invalid' } })).status, 403); assert.equal(forwards, count); pass('cross-origin rejected');
  assert.equal((await callRoute('/api/v1/eventos', 'POST', { body: '{}' })).status, 403); assert.equal(forwards, count); pass('missing CSRF rejected');
  assert.equal((await callRoute('/api/v1/eventos/admin')).status, 404); pass('unknown path rejected');
  assert.equal((await callRoute('/api/v1/eventos/alertas', 'PUT')).status, 405); pass('invalid method rejected');
  assert.equal((await callRoute('/api/v1/eventos', 'POST', { headers: { 'X-CSRF-TOKEN': 'fresh-token', 'Content-Type': 'text/plain' }, body: '{}' })).status, 415); pass('invalid content type rejected');
  assert.equal((await callRoute('/api/v1/eventos', 'POST', { headers: { 'X-CSRF-TOKEN': 'fresh-token', 'Content-Type': 'application/json' }, body: 'x'.repeat(65537) })).status, 413); pass('oversize body rejected');
  assert.equal((await callRoute('/api/v1/eventos?de=a&de=b')).status, 400); pass('duplicate parameters rejected');
  validSession = false;
  await assert.rejects(agenda.listAlerts(), e => e.status === 401); pass('expired session propagated');
  console.log(passed + '/' + passed + ' PASS (simulated backend)');
})().catch(e => { console.error(e); process.exitCode = 1; });
