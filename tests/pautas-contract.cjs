// Frontend/route contract checks using a simulated backend, not PostgreSQL.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const ts = require(path.join(root, 'frontend/node_modules/typescript'));
function load(file) {
  const mod = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('exports', 'module', code)(mod.exports, mod);
  return mod.exports;
}
const api = load('frontend/src/lib/pautas.ts');
const proxy = load('frontend/src/app/api/v1/pautas/[[...path]]/route.ts');
const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const base = '/api/v1/pautas';
const url = base + '/' + id;
let stored = null;
let valid = true;
let calls = 0;
let passed = 0;
const pass = name => { passed++; console.log('PASS:', name); };
const problem = (status, detail) => Response.json({ detail }, { status });
async function backend(target, options) {
  calls++;
  assert.equal(target.origin, 'http://127.0.0.1:8085');
  assert.equal(options.headers.get('cookie'), 'WCSESSION=test');
  assert.equal(options.cache, 'no-store');
  assert.equal(options.redirect, 'manual');
  if (!valid) return new Response(null, { status: 401 });
  const parts = target.pathname.split('/').slice(4);
  const method = options.method;
  if (method === 'GET' && parts.length === 0) {
    const pagina = Number(target.searchParams.get('pagina'));
    return Response.json({ pautas: stored ? [stored] : [], pagina, tamanho: 20, total: stored ? 1 : 0, totalPaginas: stored ? 1 : 0 });
  }
  assert.equal(parts[0], id);
  if (method === 'GET') return stored ? Response.json(stored) : problem(404, 'Sem pauta');
  if (options.headers.get('X-CSRF-TOKEN') !== 'fresh-token') return problem(403, 'CSRF inválido');
  const data = JSON.parse(options.body);
  if (method === 'POST' && parts.length === 1) {
    assert(!Object.hasOwn(data,'versao'));
    if (stored) return problem(409, 'Pauta duplicada');
    stored = { ...data, eventoId: id, titulo: 'Reunião de teste', categoria: 'PEDAGOGICA', inicio: '2020-12-18T11:00:00Z',
      fim: null, local: 'Comando', eventoSituacao: 'AGENDADO', situacao: 'RASCUNHO', versao: 0,
      criadoEm: '2020-12-18T10:00:00Z', atualizadoEm: '2020-12-18T10:00:00Z',
      criadoPor: 'comandante', atualizadoPor: 'comandante', finalizadaEm: null, finalizadaPor: null };
    return Response.json(stored, { status: 201 });
  }
  if (stored.versao !== data.versao || stored.situacao === 'FINALIZADA') return problem(409, 'Versão desatualizada');
  if (method === 'PUT') { stored = { ...stored, ...data, versao: stored.versao + 1 }; return Response.json(stored); }
  if (method === 'POST' && parts[1] === 'finalizar') {
    stored = { ...stored, situacao: 'FINALIZADA', versao: stored.versao + 1, finalizadaEm: '2020-12-18T12:00:00Z', finalizadaPor: 'comandante' };
    return Response.json(stored);
  }
  return problem(404, 'Rota inválida');
}
async function call(relative, method='GET', opts={}) {
  const requestURL = new URL(relative, 'http://localhost:3010');
  const headers = { Cookie: 'WCSESSION=test; private=not-forwarded', Origin: 'http://localhost:3010', ...opts.headers };
  if (opts.noCookie) delete headers.Cookie;
  const req = new Request(requestURL, { method, headers, ...(opts.body !== undefined ? { body: opts.body } : {}) });
  const response = await proxy[method](req, { params: Promise.resolve({ path: requestURL.pathname.split('/').slice(4) }) });
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  return response;
}
global.fetch = async (target, opts={}) => {
  if (target instanceof URL) return backend(target, opts);
  if (target === '/api/v1/auth/csrf') return Response.json({ headerName: 'X-CSRF-TOKEN', token: 'fresh-token' });
  return call(target, opts.method, { headers: opts.headers, body: opts.body });
};
(async () => {
  assert.equal(api.isMeeting('EVENTO'),false); assert.equal(api.isMeeting('DISCIPLINAR'),true); pass('meeting categories');
  assert.equal(api.greetingAt(8),'Bom dia'); assert.equal(api.greetingAt(15),'Boa tarde'); assert.equal(api.greetingAt(20),'Boa noite'); pass('greeting boundaries');
  assert.throws(() => api.pautaPayload(api.blankPauta())); pass('empty pauta blocked');
  assert.equal(await api.getPauta(id), null); pass('no existing record');
  const form = { ...api.blankPauta(), pauta:'1. Rotina\n2. Planejamento' };
  const draft = await api.savePauta(id, form); assert.equal(draft.versao,0); assert.equal(draft.situacao,'RASCUNHO'); pass('create draft and CSRF');
  assert.equal((await api.getPauta(id)).pauta, form.pauta); pass('read saved draft');
  assert.equal((await api.listPautas(0)).total,1); pass('history listing');
  assert(api.finalizationBlock(draft,false)); pass('missing minutes/participants blocked');
  const edited = await api.savePauta(id,{ ...form, participantes:'A\nB', ata:'Ata de teste' },draft);
  assert.equal(edited.versao,1); pass('versioned edit');
  assert(api.finalizationBlock(edited,true)); pass('unsaved changes block finalization');
  assert(api.finalizationBlock({...edited,inicio:'2099-01-01T12:00:00Z'},false)); pass('future meeting blocked');
  assert(api.finalizationBlock({...edited,eventoSituacao:'CANCELADO'},false)); pass('canceled meeting blocked');
  assert.equal(api.finalizationBlock(edited,false),null); pass('valid finalization allowed');
  await assert.rejects(api.savePauta(id,form,draft),e=>e.status===409); pass('stale version conflict');
  const final = await api.finalizePauta(edited); assert.equal(final.situacao,'FINALIZADA'); assert.equal(final.versao,2); pass('finalization through CSRF');
  assert(api.finalizationBlock(final,false)); pass('final record read-only');
  await assert.rejects(api.savePauta(id,form,final),e=>e.status===409); pass('backend rejects finalized update');
  const before=calls;
  assert.equal((await call(base,'GET',{noCookie:true})).status,401); assert.equal(calls,before); pass('anonymous blocked');
  assert.equal((await call(url,'POST',{headers:{Origin:'https://other.invalid'}})).status,403); pass('cross-origin blocked');
  assert.equal((await call(url,'PUT',{body:'{}'})).status,403); pass('CSRF required');
  assert.equal((await call(base+'/unknown')).status,404); pass('unlisted path blocked');
  assert.equal((await call(base,'POST')).status,405); pass('method blocked');
  assert.equal((await call(url,'POST',{headers:{'X-CSRF-TOKEN':'fresh-token','Content-Type':'text/plain'},body:'{}'})).status,415); pass('JSON required');
  assert.equal((await call(url,'POST',{headers:{'X-CSRF-TOKEN':'fresh-token','Content-Type':'application/json'},body:'x'.repeat(524289)})).status,413); pass('size limit');
  assert.equal((await call(base+'?pagina=1&pagina=2')).status,400); pass('duplicate parameter blocked');
  valid=false; await assert.rejects(api.listPautas(0),e=>e.status===401); pass('expired session propagated');
  console.log(passed+'/'+passed+' PASS (backend simulated)');
})().catch(e=>{console.error(e);process.exitCode=1});
