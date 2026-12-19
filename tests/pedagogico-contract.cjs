// Client + proxy tests against a simulated backend. No real Spring or PostgreSQL.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const ts = require(path.join(root, 'frontend/node_modules/typescript'));
const cache = new Map();
function load(file) {
  const filename = path.resolve(root, file);
  if (cache.has(filename)) return cache.get(filename).exports;
  const mod = { exports: {} }; cache.set(filename, mod);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('exports', 'module', 'require', code)(mod.exports, mod, rel => {
    assert(rel.startsWith('.'));
    return load(path.resolve(path.dirname(filename), rel + '.ts'));
  });
  return mod.exports;
}
const api = load('frontend/src/lib/pedagogico.ts');
const proxy = load('frontend/src/lib/pedagogico-proxy.ts');
const base = '/api/v1/pedagogico';
const timestamp = '2026-12-18T12:00:00Z';
const records = new Map();
let forwarded = 0, csrfCalls = 0, authenticated = true, mode = '', passed = 0;
function pass(name) { passed++; console.log('PASS:', name); }
const issue = (status, detail) => Response.json({ detail }, { status });
const form = (date = '2027-02-10', end = date) => ({ ...api.defaultActivity(date), titulo: 'Projeto de leitura', dataFim: end, responsavel: 'Coordenação pedagógica', turma: '6º ano' });
const entry = data => ({ ...data, id: randomUUID(), situacao: 'PLANEJADA', versao: 0, criadoEm: timestamp, atualizadoEm: timestamp, encerradoEm: null });
const add = (f, status = 'PLANEJADA') => {
  const a = entry(api.activityPayload(f));
  a.situacao = status; if (status !== 'PLANEJADA') a.encerradoEm = timestamp;
  records.set(a.id, a); return a;
};
async function mockBackend(url, options) {
  forwarded++;
  assert.equal(url.origin, process.env.WC_BACKEND_URL ? new URL(process.env.WC_BACKEND_URL).origin : 'http://127.0.0.1:8085');
  assert.equal(options.headers.get('cookie'), 'WCSESSION=test');
  assert.equal(options.headers.get('authorization'), null);
  assert.equal(options.cache, 'no-store'); assert.equal(options.redirect, 'manual');
  if (!authenticated) return new Response(null, {status:401});
  if (mode === 'redirect') return new Response(null,{status:302,headers:{location:'https://example.invalid'}});
  if (mode === 'unavailable') throw new Error('socket closed');
  const [, , , resource, id, action] = url.pathname.split('/');
  assert.equal(resource, 'pedagogico');
  const method = options.method;
  if (method !== 'GET' && options.headers.get('X-CSRF-TOKEN') !== 'fresh-token') return issue(403,'CSRF inválido');
  const body = options.body ? JSON.parse(options.body) : null;
  const year = Number(url.searchParams.get('ano'));
  if (method === 'GET' && id === 'resumo') {
    const summary = api.activityCounts([...records.values()],year);
    return Response.json(mode === 'bad-summary' ? {...summary,total:summary.total+1} : summary);
  }
  if (method === 'GET' && !id) {
    const all = api.sortActivities([...records.values()].filter(a => api.intersects(a,year+'-01-01',year+'-12-31')));
    const page = Number(url.searchParams.get('pagina') || '0'), size = Number(url.searchParams.get('tamanho') || '100');
    const total = all.length, totalPaginas = Math.ceil(total / size);
    const result = {atividades: all.slice(page*size,(page+1)*size), pagina:page,tamanho:size,total,totalPaginas};
    if (mode === 'bad-page') result.totalPaginas += 1;
    if (mode === 'duplicate' && page === 1) result.atividades[0] = all[0];
    if (mode === 'bad-record' && result.atividades.length) result.atividades[0] = {...result.atividades[0],dataInicio:'2027-02-30'};
    if (mode === 'changed-total' && page === 1) {result.total +=1;result.atividades.push(all[0]);}
    if (mode === 'non-json') return new Response('not json',{status:200});
    return Response.json(result,{headers:{'Set-Cookie':'WCSESSION=test; HttpOnly'}});
  }
  if (method === 'POST' && !id) {
    assert(!Object.hasOwn(body,'versao'));
    const a = entry(body); records.set(a.id,a);
    return mode === 'bad-write' ? Response.json({incomplete:true},{status:201}) : Response.json(a,{status:201});
  }
  const current = records.get(id);
  if (!current) return issue(404,'Atividade não encontrada.');
  if (method === 'GET') return Response.json(current);
  if (current.versao !== body.versao || current.situacao !== 'PLANEJADA') return issue(409,'A atividade foi alterada. Atualize antes de continuar.');
  if (method === 'PUT') {
    const result={...current,...body,versao:current.versao+1};records.set(id,result);return Response.json(result);
  }
  if (method === 'POST' && ['concluir','cancelar'].includes(action)) {
    assert.deepEqual(Object.keys(body),['versao']);
    const result={...current,situacao:action==='concluir'?'CONCLUIDA':'CANCELADA',versao:current.versao+1,encerradoEm:timestamp};
    records.set(id,result);return Response.json(result);
  }
  return issue(404,'Rota inválida');
}
async function call(relative, method='GET', opts={}) {
  const url = new URL(relative,'http://localhost:3010');
  const segments = url.pathname.split('/').slice(4);
  const headers = {Cookie:'WCSESSION=test; private=excluded',Origin:'http://localhost:3010',Authorization:'Bearer private', ...opts.headers};
  if (opts.noCookie) delete headers.Cookie;
  const req = new Request(url,{method,headers,...(opts.body!==undefined?{body:opts.body}:{})});
  const res = await proxy.forwardPedagogico(req,method,segments);
  assert.equal(res.headers.get('cache-control'),'private, no-store');return res;
}
global.fetch=async (url,opts={})=>{
  if (url instanceof URL) return mockBackend(url,opts);
  if (url==='/api/v1/auth/csrf') {csrfCalls++;return Response.json(mode==='bad-csrf'?{token:''}:{headerName:'X-CSRF-TOKEN',token:'fresh-token'});}
  if (opts.signal?.aborted) throw new DOMException('aborted','AbortError');
  return call(url,opts.method,{headers:opts.headers,body:opts.body});
};
(async()=>{
  assert(api.validDate('2028-02-29'));assert(!api.validDate('2027-02-29'));assert(!api.validDate('2027-02-30'));pass('strict leap-year civil dates');
  assert(!api.validDate('1899-12-31'));assert(!api.validDate('2200-01-01'));assert(!api.validDate('2027-1-1'));pass('supported date bounds');
  assert.equal(api.monthBounds(2028,2).count,29);assert.equal(api.monthBounds(2027,2).count,28);pass('February lengths');
  assert.deepEqual(api.monthBounds(2027,12),{start:'2027-12-01',end:'2027-12-31',count:31,weekday:3});pass('December month grid');
  assert.equal(api.formatCivil('2027-02-10'),'10/02/2027');pass('civil display without timezone shift');
  const p=api.activityPayload(form());assert(!Object.hasOwn(p,'versao'));assert.equal(p.dataInicio,p.dataFim);assert.equal(p.local,null);pass('single-day payload and optional fields');
  assert.throws(()=>api.activityPayload({...form(),titulo:'   '}));assert.throws(()=>api.activityPayload({...form(),categoria:'OTHER'}));pass('mandatory title and category');
  assert.throws(()=>api.activityPayload(form('2027-03-01','2027-02-28')));pass('inverted period rejected');
  assert.throws(()=>api.activityPayload(form('2027-01-01','2028-01-02')));pass('period longer than 366 days');
  assert.equal(api.activityPayload(form('2028-01-01','2028-12-31')).dataFim,'2028-12-31');pass('entire leap-year permitted');
  assert.throws(()=>api.activityPayload({...form(),titulo:'x'.repeat(161)}));assert.throws(()=>api.activityPayload({...form(),descricao:'text'+String.fromCharCode(0)}));pass('text length and NUL validation');
  const cross = add(form('2026-12-31','2027-01-02'));
  assert(api.intersects(cross,'2026-12-01','2026-12-31'));assert(api.intersects(cross,'2027-01-01','2027-01-31'));assert(!api.intersects(cross,'2027-02-01','2027-02-28'));pass('inclusive cross-year overlap');
  const last = add(form('2027-02-28','2027-03-01'),'CONCLUIDA');
  const cancelled = add(form('2027-03-01'),'CANCELADA');
  const counts=api.calendarCounts([cross,last,cancelled],2027);
  assert.deepEqual(counts['2027-01-01'],{PLANEJADA:1,CONCLUIDA:0,CANCELADA:0});assert.deepEqual(counts['2027-01-02'],counts['2027-01-01']);assert.equal(counts['2027-01-03'].PLANEJADA,0);pass('cross-year calendar markers clipped correctly');
  assert.equal(counts['2027-02-28'].CONCLUIDA,1);assert.equal(counts['2027-03-01'].CONCLUIDA,1);assert.equal(counts['2027-03-01'].CANCELADA,1);assert.equal(counts['2027-03-02'].CONCLUIDA,0);pass('inclusive markers and different statuses');
  assert.equal(Object.keys(api.calendarCounts([],2028)).length,366);pass('leap calendar contains all days');
  const summary=api.activityCounts([...records.values()],2027);
  assert.deepEqual(summary,{ano:2027,total:3,planejadas:1,concluidas:1,canceladas:1});assert.equal(api.completionRate(summary),50);assert.equal(api.completionRate({planejadas:0,concluidas:0}),null);pass('unique annual counts and completion excludes cancellation');
  assert.equal(api.searchActivities([...records.values()],'COORDENACAO','PROJETO','CONCLUIDA').length,1);pass('accent-insensitive search and combined filters');
  assert.equal(api.formatPeriod(last),'28/02/2027 a 01/03/2027');pass('inclusive display period');
  let a=await api.saveActivity(form('2027-04-01','2027-04-30'));assert.equal(a.situacao,'PLANEJADA');assert.equal(a.versao,0);pass('create through protected proxy');
  assert.equal((await api.getActivity(a.id)).id,a.id);pass('fetch activity detail');
  assert.equal((await api.listActivities(2027)).length,4);pass('annual list includes cross-year record');
  assert.deepEqual(await api.pedagogicoResumo(2027),{ano:2027,total:4,planejadas:2,concluidas:1,canceladas:1});pass('dashboard summary API');
  const old=a;
  a=await api.saveActivity({...api.activityFields(a),titulo:'Projeto revisado'},a);assert.equal(a.versao,1);assert.equal(a.titulo,'Projeto revisado');pass('versioned update');
  await assert.rejects(api.saveActivity(form(),old), e=>e.status===409&&e.message.includes('alterada'));pass('stale version rejected');
  a=await api.closeActivity(a,'concluir');assert.equal(a.situacao,'CONCLUIDA');assert.equal(a.versao,2);pass('explicit conclusion');
  await assert.rejects(api.saveActivity(api.activityFields(a),a),/encerrada/);await assert.rejects(api.closeActivity(a,'cancelar'),/encerrada/);pass('closed activity read-only');
  let next=await api.saveActivity(form('2027-05-01'));next=await api.closeActivity(next,'cancelar');assert.equal(next.situacao,'CANCELADA');assert.equal((await api.getActivity(next.id)).situacao,'CANCELADA');pass('cancellation remains in history');
  const n=csrfCalls;await api.saveActivity(form('2027-06-01'));assert.equal(csrfCalls,n+1);pass('fresh CSRF for each mutation');
  assert.deepEqual(await api.listActivities(2001),[]);pass('empty year');
  for(let i=0;i<105;i++)add({...form('2027-07-01'),titulo:'Fixture '+i});
  assert.equal((await api.listActivities(2027)).length,[...records.values()].filter(a=>api.intersects(a,'2027-01-01','2027-12-31')).length);pass('all annual pages retrieved');
  mode='bad-page';await assert.rejects(api.listActivities(2027),e=>e.status===502);pass('invalid pagination rejected');
  mode='duplicate';await assert.rejects(api.listActivities(2027),e=>e.status===502);pass('duplicate record across pages rejected');
  mode='changed-total';await assert.rejects(api.listActivities(2027),e=>e.status===502);pass('inconsistent page totals rejected');
  mode='bad-record';await assert.rejects(api.listActivities(2027),e=>e.status===502);pass('invalid record date rejected');
  mode='bad-summary';await assert.rejects(api.pedagogicoResumo(2027),e=>e.status===502);pass('invalid summary rejected');
  mode='non-json';await assert.rejects(api.listActivities(2027),e=>e.status===502);pass('non-JSON response rejected');
  mode='bad-csrf';await assert.rejects(api.saveActivity(form()),e=>e.status===502);pass('invalid CSRF token blocked');
  mode='bad-write';await assert.rejects(api.saveActivity(form()),e=>e.status===502);pass('unconfirmed write detected');
  mode='redirect';assert.equal((await call(base+'?ano=2027')).status,502);pass('upstream redirect blocked');
  mode='unavailable';await assert.rejects(api.listActivities(2027),e=>e.status===503);pass('backend downtime surfaced');
  mode='';
  const before=forwarded;assert.equal((await call(base+'?ano=2027','GET',{noCookie:true})).status,401);assert.equal(forwarded,before);pass('anonymous access blocked');
  assert.equal((await call(base,'POST',{headers:{Origin:'https://example.invalid'}})).status,403);pass('cross-origin writes blocked');
  assert.equal((await call(base,'POST',{headers:{Host:'127.0.0.1:3010',Origin:'http://127.0.0.1:3010','X-CSRF-TOKEN':'fresh-token','Content-Type':'application/json'},body:JSON.stringify(api.activityPayload(form()))})).status,201);pass('normalized Next URL with actual HTTP Host');
  assert.equal((await call(base,'POST',{headers:{Host:'127.0.0.1:3010',Origin:'http://localhost:3010'}})).status,403);pass('different Origin rejected despite normalized URL');
  assert.equal((await call(base,'POST',{headers:{Host:'localhost:3010/evil'}})).status,403);pass('malformed Host rejected');

  assert.equal((await call(base,'POST',{headers:{'Sec-Fetch-Site':'cross-site'}})).status,403);pass('cross-site writes blocked');
  assert.equal((await call(base,'POST')).status,403);pass('missing CSRF blocked');
  assert.equal((await call(base+'/other')).status,404);assert.equal((await call(base+'/'+a.id+'/delete')).status,404);pass('unknown path blocked');
  assert.equal((await call(base+'/resumo','PUT')).status,405);assert.equal((await call(base+'/'+a.id+'/concluir')).status,405);pass('invalid methods blocked');
  assert.equal((await call(base+'?ano=2027&ano=2026')).status,400);assert.equal((await call(base+'?unknown=1')).status,400);pass('query allowlist and duplicates');
  assert.equal((await call(base,'POST',{headers:{'X-CSRF-TOKEN':'fresh-token','Content-Type':'text/plain'},body:'{}'})).status,415);pass('non-JSON write blocked');
  assert.equal((await call(base,'POST',{headers:{'X-CSRF-TOKEN':'fresh-token','Content-Type':'application/json'},body:'x'.repeat(32769)})).status,413);pass('stream body size limit');
  const ok=await call(base+'?ano=2027');assert.equal(ok.headers.get('x-content-type-options'),'nosniff');assert.equal(ok.headers.get('set-cookie'),'WCSESSION=test; HttpOnly');pass('private cache and session cookie response');
  const controller=new AbortController();controller.abort();await assert.rejects(api.listActivities(2027,controller.signal),e=>e.name==='AbortError');pass('cancellation propagated to fetch');
  authenticated=false;await assert.rejects(api.pedagogicoResumo(2027),e=>e.status===401);pass('expired session propagated');
  console.log(passed+'/'+passed+' PASS (backend simulated)');
})().catch(e=>{console.error(e);process.exitCode=1});
