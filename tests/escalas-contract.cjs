// Frontend contract + route tests against a simulated API; no real Spring or PostgreSQL.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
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
const api = load('frontend/src/lib/escalas.ts');
const proxy = load('frontend/src/lib/escala-proxy.ts');
const first = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const second = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const shiftId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
let military = null;
let shift = null;
let forwarded = 0;
let authenticated = true;
let passed = 0;
function pass(name) { passed++; console.log('PASS:', name); }
const issue = (status, detail) => Response.json({ detail }, { status });
const now = '2026-12-18T12:00:00Z';

async function mockBackend(url, options) {
  forwarded++;
  assert.equal(url.origin, 'http://127.0.0.1:8085');
  assert.equal(options.headers.get('cookie'), 'WCSESSION=test');
  assert.equal(options.cache, 'no-store'); assert.equal(options.redirect, 'manual');
  if (!authenticated) return new Response(null, { status: 401 });
  const [resource, id, action] = url.pathname.split('/').slice(3);
  const method = options.method;
  if (method !== 'GET' && options.headers.get('X-CSRF-TOKEN') !== 'fresh-token') return issue(403, 'CSRF inválido');
  const data = options.body ? JSON.parse(options.body) : null;
  if (resource === 'militares') {
    if (method === 'POST' && !id) {
      assert(!Object.hasOwn(data,'versao'));
      military = { ...data,id:first,versao:0,criadoEm:now,atualizadoEm:now };
      return Response.json(military,{status:201});
    }
    if (method === 'PUT') {
      if (data.versao !== military.versao) return issue(409,'Versão desatualizada');
      if (!data.ativo && shift?.situacao === 'AGENDADA') return issue(409,'Militar possui escala vigente');
      military = { ...military,...data,versao:military.versao+1 };
      return Response.json(military);
    }
    if (method === 'GET' && !id) {
      const p = Number(url.searchParams.get('pagina'));
      return Response.json({ militares:p===0?(military?[military]:[]):[{...military,id:second}],pagina:p,totalPaginas:military?2:0 });
    }
  }
  if (resource === 'escalas') {
    if (id === 'hoje') return Response.json({data:'2026-12-18',agora:now,militaresEmServico:shift?.situacao==='AGENDADA'?1:0,turnosHoje:shift?.situacao==='AGENDADA'?1:0});
    if (method === 'GET' && !id) {
      assert(url.searchParams.has('de')&&url.searchParams.has('ate'));
      return Response.json({escalas:shift?[shift]:[],pagina:Number(url.searchParams.get('pagina')),totalPaginas:shift?1:0});
    }
    if (method === 'POST' && !id) {
      if (shift?.situacao==='AGENDADA') return issue(409,'Este militar já está escalado durante o período informado.');
      if (!military.ativo) return issue(409,'Selecione um militar ativo.');
      shift={...data,id:shiftId,nome:military.nome,postoGraduacao:military.postoGraduacao,militarAtivo:military.ativo,
        situacao:'AGENDADA',versao:0,criadoEm:now,atualizadoEm:now,canceladoEm:null};
      return Response.json(shift,{status:201});
    }
    if (data.versao!==shift.versao || shift.situacao==='CANCELADA') return issue(409,'Versão desatualizada');
    if (method==='PUT') { shift={...shift,...data,versao:shift.versao+1};return Response.json(shift); }
    if (method==='POST'&&action==='cancelar') {
      shift={...shift,situacao:'CANCELADA',versao:shift.versao+1,canceladoEm:now};return Response.json(shift);
    }
  }
  return issue(404,'Rota inválida');
}
async function call(relative, method='GET', opts={}) {
  const url=new URL(relative,'http://localhost:3010');
  const [resource,...segments]=url.pathname.split('/').slice(3);
  const headers={Cookie:'WCSESSION=test; private=excluded',Origin:'http://localhost:3010',...opts.headers};
  if(opts.noCookie)delete headers.Cookie;
  const req=new Request(url,{method,headers,...(opts.body!==undefined?{body:opts.body}:{})});
  const res=await proxy.forwardEscala(req,resource,method,segments);
  assert.equal(res.headers.get('cache-control'),'private, no-store');return res;
}
global.fetch=async (url,opts={})=>{
  if(url instanceof URL)return mockBackend(url,opts);
  if(url==='/api/v1/auth/csrf')return Response.json({headerName:'X-CSRF-TOKEN',token:'fresh-token'});
  return call(url,opts.method,{headers:opts.headers,body:opts.body});
};
(async()=>{
 assert.deepEqual(api.dayRange('2026-12-18'),{de:'2026-12-18T03:00:00.000Z',ate:'2026-12-19T03:00:00.000Z'});pass('Brasília civil day');
 assert.deepEqual(api.periodRange('2026-12-18','month'),{de:'2026-12-01T03:00:00.000Z',ate:'2027-01-01T03:00:00.000Z'});pass('month boundary');
 assert.throws(()=>api.militarPayload(api.blankMilitar()));pass('mandatory military fields');
 let m=await api.saveMilitar({nome:'Militar fictício',postoGraduacao:'Sargento',ativo:true});
 assert.equal(m.versao,0);pass('create military via proxy/CSRF');
 assert.equal((await api.listMilitares()).length,2);pass('pagination includes all pages');
 m=await api.saveMilitar({...api.militarCampos(m),postoGraduacao:'Subtenente'},m);
 assert.equal(m.versao,1);pass('edit military');
 const form={...api.blankEscala('2026-12-18'),militarId:m.id,funcao:'Apoio escolar',startTime:'22:00',endDate:'2026-12-19',endTime:'06:00'};
 const payload=api.escalaPayload(form);
 assert.equal(payload.inicio,'2026-12-19T01:00:00.000Z');assert.equal(payload.fim,'2026-12-19T09:00:00.000Z');pass('overnight shift');
 assert.throws(()=>api.escalaPayload({...form,endDate:'2026-12-18',endTime:'21:00'}));pass('inverted shift rejected');
 assert.throws(()=>api.escalaPayload({...form,endDate:'2026-12-21'}));pass('duration >48h rejected');
 const e=await api.saveEscala(form);assert.equal(e.situacao,'AGENDADA');pass('create shift');
 assert.equal((await api.listEscalas('2026-12-18','day')).length,1);pass('daily list');
 assert.equal((await api.resumoHoje()).militaresEmServico,1);pass('summary from server');
 await assert.rejects(api.saveEscala(form),error=>error.status===409&&error.message.includes('escalado'));pass('overlap returned by server');
 await assert.rejects(api.saveMilitar({...api.militarCampos(m),ativo:false},m),error=>error.status===409);pass('inactivation conflict');
 assert.throws(()=>api.escalaPayload({...form,militarId:second},e));pass('direct reassignment rejected');
 const updated=await api.saveEscala({...api.escalaCampos(e),funcao:'Serviço administrativo'},e);assert.equal(updated.versao,1);pass('versioned shift edit');
 await assert.rejects(api.saveEscala(form,e),error=>error.status===409);pass('stale edit rejected');
 assert.equal(api.escalaLabel(updated,Date.parse(updated.inicio)+5000),'Em turno previsto');pass('scheduled service label');
 const cancelled=await api.cancelEscala(updated);assert.equal(cancelled.situacao,'CANCELADA');pass('versioned cancellation');
 assert.equal((await api.resumoHoje()).turnosHoje,0);pass('cancelled leaves summary');
 assert.equal((await api.listEscalas('2026-12-18','day'))[0].situacao,'CANCELADA');pass('cancelled retained in history');
 m=await api.saveMilitar({...api.militarCampos(m),ativo:false},m);assert.equal(m.ativo,false);pass('inactivate after cancellation');
 const before=forwarded;
 assert.equal((await call('/api/v1/militares','GET',{noCookie:true})).status,401);assert.equal(forwarded,before);pass('anonymous blocked');
 assert.equal((await call('/api/v1/escalas','POST',{headers:{Origin:'https://other.invalid'}})).status,403);pass('cross-origin blocked');
 assert.equal((await call('/api/v1/escalas','POST')).status,403);pass('CSRF required');
 assert.equal((await call('/api/v1/militares/hoje')).status,404);pass('resource path restricted');
 assert.equal((await call('/api/v1/escalas/hoje','PUT')).status,405);pass('method restricted');
 assert.equal((await call('/api/v1/escalas','POST',{headers:{'X-CSRF-TOKEN':'fresh-token','Content-Type':'text/plain'},body:'{}'})).status,415);pass('JSON required');
 assert.equal((await call('/api/v1/escalas','POST',{headers:{'X-CSRF-TOKEN':'fresh-token','Content-Type':'application/json'},body:'x'.repeat(32769)})).status,413);pass('streaming body limit');
 assert.equal((await call('/api/v1/militares?pagina=1&pagina=2')).status,400);pass('duplicate params rejected');
 authenticated=false;await assert.rejects(api.resumoHoje(),error=>error.status===401);pass('expired session propagated');
 console.log(passed+'/'+passed+' PASS (backend simulated)');
})().catch(e=>{console.error(e);process.exitCode=1});
