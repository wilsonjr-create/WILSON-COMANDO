// Testes de auditoria com backend simulado: nenhum registro real ou credencial.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const frontend = path.resolve(__dirname, '../frontend');
const req = createRequire(path.join(frontend, 'package.json'));
const ts = req('typescript');
const React = req('react');
const { renderToStaticMarkup } = req('react-dom/server');
const cache = new Map();
function load(filename) {
  filename = path.resolve(frontend, filename);
  if (cache.has(filename)) return cache.get(filename).exports;
  const mod = { exports: {} }; cache.set(filename, mod);
  const js = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true }
  }).outputText;
  new Function('exports', 'module', 'require', js)(mod.exports, mod, specifier => {
    if (specifier.endsWith('.css')) return {};
    if (!specifier.startsWith('.')) return req(specifier);
    const base = path.resolve(path.dirname(filename), specifier);
    const target = [base + '.ts', base + '.tsx'].find(p => fs.existsSync(p));
    assert(target, 'Module not found: ' + specifier);
    return load(target);
  });
  return mod.exports;
}
const contract = load('src/lib/auditoria-contract.ts');
const { forwardAuditoria } = load('src/lib/auditoria-proxy.ts');
const { listarAuditoria } = load('src/lib/auditoria.ts');
const { default: AuditoriaModule, AuditoriaLista } = load('src/components/AuditoriaModule.tsx');
const endpoint = '/api/v1/auditoria';
const recordId = '28f40013-e6fd-449b-893b-5a0be02d45b0';
const item = { id:'9223372036854775807', ocorridoEm:'2026-12-19T01:02:03.123456Z', ator:'comandante',
  modulo:'AGENDA', acao:'CADASTRAR', registroId:recordId, versao:0 };
const page = { registros:[item], proximoAntesDe:null };
const filtros = { tamanho:30 };
const clone = () => structuredClone(page);
let passed=0, forwarded=0;
async function test(name, fn) { await fn(); console.log('PASS:',name); passed++; }
function reqLocal(options={}) {
  return new Request('http://localhost:3010'+(options.path||endpoint), {
    method:options.method||'GET',
    headers:{Cookie:'a=b; WCSESSION=teste',Origin:'http://localhost:3010',...options.headers},
  });
}
const orig = global.fetch;
async function main() {
  await test('contrato válido preserva ID de 64 bits', () => assert.deepEqual(contract.validarPagina(page,filtros),page));
  await test('página vazia válida', () => assert.deepEqual(contract.validarPagina({registros:[],proximoAntesDe:null},filtros),{registros:[],proximoAntesDe:null}));
  await test('horário de Brasília cruza meia-noite', () => {
    const s=contract.dataBrasilia(item.ocorridoEm);
    assert.match(s,/18\/12\/2026/); assert.match(s,/22:02:03/);
  });
  await test('filtros e cursor de 64 bits válidos', () => {
    const q=contract.parseFiltros(new URLSearchParams('modulo=AGENDA&registroId='+recordId+'&antesDe=9223372036854775807&tamanho=100'));
    assert.deepEqual(q,{modulo:'AGENDA',registroId:recordId,antesDe:'9223372036854775807',tamanho:100});
  });
  await test('cursor consistente e itens em ordem decrescente', () => {
    const p={registros:[item,{...item,id:'15'}],proximoAntesDe:'15'};
    assert.deepEqual(contract.validarPagina(p,{tamanho:2}),p);
  });
  for(const [name,change] of [
    ['módulo desconhecido',v=>v.registros[0].modulo='OUTRO'],
    ['módulo herdado',v=>v.registros[0].modulo='constructor'],
    ['ação desconhecida',v=>v.registros[0].acao='EXECUTAR'],
    ['ID numérico impreciso',v=>v.registros[0].id=Number(item.id)],
    ['ID fora de bigint',v=>v.registros[0].id='9223372036854775808'],
    ['ID zero',v=>v.registros[0].id='0'],
    ['versão negativa',v=>v.registros[0].versao=-1],
    ['versão imprecisa',v=>v.registros[0].versao=Number.MAX_SAFE_INTEGER+1],
    ['UUID inválido',v=>v.registros[0].registroId='x'],
    ['data impossível',v=>v.registros[0].ocorridoEm='2026-02-30T00:00:00Z'],
    ['ator inválido',v=>v.registros[0].ator='segredo\n'],
    ['campo sensível extra',v=>v.registros[0].senha='segredo'],
    ['campo extra na página',v=>v.extra='segredo'],
    ['cursor que não corresponde à página',v=>v.proximoAntesDe='10'],
    ['duplicidade ID',v=>v.registros.push({...v.registros[0]})],
  ]) await test('rejeita '+name,()=>{const v=clone();change(v);assert.throws(()=>contract.validarPagina(v,filtros),e=>e.status===502);});
  await test('aceita marca de operação sem sessão',()=>assert.equal(contract.validarPagina({registros:[{...item,ator:'SEM_SESSAO'}],proximoAntesDe:null},filtros).registros[0].ator,'SEM_SESSAO'));
  await test('filtragem de módulo confirmada',()=>assert.throws(()=>contract.validarPagina(page,{tamanho:30,modulo:'ESCALAS'}),e=>e.status===502));
  await test('filtragem de registro confirmada',()=>assert.throws(()=>contract.validarPagina(page,{tamanho:30,registroId:'00000000-0000-0000-0000-000000000000'}),e=>e.status===502));
  await test('cursor anterior impedido de se repetir',()=>assert.throws(()=>contract.validarPagina(page,{tamanho:30,antesDe:item.id}),e=>e.status===502));
  global.fetch=async(url,init)=>{
    forwarded++;
    assert.equal(new URL(url).pathname,endpoint);assert.equal(init.method,'GET');
    assert.equal(init.headers.get('cookie'),'WCSESSION=teste');assert.equal(init.headers.get('authorization'),null);assert.equal(init.headers.get('x-csrf-token'),null);
    assert.equal(init.cache,'no-store');assert.equal(init.redirect,'manual');assert.equal(init.body,undefined);
    return Response.json(page);
  };
  await test('proxy legítimo: somente GET, sessão única, sem cache',async()=>{
    const r=await forwardAuditoria(reqLocal({headers:{Authorization:'privado','X-CSRF-TOKEN':'nao-necessario'}}));
    assert.equal(r.status,200); assert.deepEqual(await r.json(),page);assert.equal(r.headers.get('cache-control'),'private, no-store');
    assert.equal(r.headers.get('x-content-type-options'),'nosniff');assert.equal(r.headers.get('vary'),'Cookie');assert.equal(forwarded,1);
  });
  for(const [name,opts,status] of [
    ['POST',{method:'POST'},405],['DELETE',{method:'DELETE'},405],
    ['rota extra',{path:endpoint+'/x'},400],
    ['sem sessão',{headers:{Cookie:''}},401],['sessão vazia',{headers:{Cookie:'WCSESSION='}},401],
    ['sessão duplicada',{headers:{Cookie:'WCSESSION=x; WCSESSION=y'}},401],
    ['origem externa',{headers:{Origin:'https://example.invalid'}},403],
    ['cross-site',{headers:{'Sec-Fetch-Site':'cross-site'}},403],
    ['same-site',{headers:{'Sec-Fetch-Site':'same-site'}},403],
    ['parâmetro extra',{path:endpoint+'?url=example'},400],
    ['parâmetro duplicado',{path:endpoint+'?tamanho=30&tamanho=50'},400],
    ['módulo inválido',{path:endpoint+'?modulo=constructor'},400],
    ['tamanho maior que 100',{path:endpoint+'?tamanho=101'},400],
    ['tamanho zero',{path:endpoint+'?tamanho=0'},400],
    ['cursor inválido',{path:endpoint+'?antesDe=-1'},400],
    ['UUID inválido',{path:endpoint+'?registroId=abc'},400],
  ]) await test('proxy rejeita '+name,async()=>{const before=forwarded;assert.equal((await forwardAuditoria(reqLocal(opts))).status,status);assert.equal(forwarded,before);});
  for(const status of [401,403,503,504,302,500]) await test('proxy sanitiza HTTP '+status,async()=>{
    global.fetch=async()=>new Response('conteúdo secreto',{status});
    const r=await forwardAuditoria(reqLocal());assert.equal(r.status,[401,403,503,504].includes(status)?status:502);assert.ok(!(await r.text()).includes('conteúdo secreto'));
  });
  await test('proxy bloqueia resposta fora do contrato',async()=>{
    global.fetch=async()=>Response.json({...page,dados:'segredo'});
    const r=await forwardAuditoria(reqLocal());assert.equal(r.status,502);assert.ok(!(await r.text()).includes('segredo'));
  });
  await test('proxy rejeita HTML em resposta 200',async()=>{
    global.fetch=async()=>new Response('<html>privado</html>',{headers:{'content-type':'text/html'}});
    assert.equal((await forwardAuditoria(reqLocal())).status,502);
  });
  await test('proxy limita corpo recebido',async()=>{
    global.fetch=async()=>new Response('x'.repeat(100*1024),{headers:{'content-type':'application/json'}});
    assert.equal((await forwardAuditoria(reqLocal())).status,502);
  });
  await test('proxy indisponível',async()=>{global.fetch=async()=>{throw new Error('segredo');};const r=await forwardAuditoria(reqLocal());assert.equal(r.status,503);assert.ok(!(await r.text()).includes('segredo'));});
  await test('cliente usa leitura com mesmo domínio e sem cache',async()=>{
    global.fetch=async(url,opts)=>{assert.equal(url,endpoint+'?tamanho=30&modulo=AGENDA');assert.equal(opts.method,'GET');assert.equal(opts.credentials,'same-origin');assert.equal(opts.cache,'no-store');return Response.json(page);};
    assert.deepEqual(await listarAuditoria({tamanho:30,modulo:'AGENDA'}),page);
  });
  await test('cliente trata sessão expirada',async()=>{
    global.fetch=async()=>new Response(null,{status:401});
    await assert.rejects(()=>listarAuditoria(filtros),e=>e.status===401);
  });
  await test('interface inicial: filtro, somente leitura e carregamento',()=>{
    const html=renderToStaticMarkup(React.createElement(AuditoriaModule,{onSessionExpired(){}}));
    assert.match(html,/Histórico de auditoria/);assert.match(html,/Todos os módulos/);assert.match(html,/Somente leitura/);assert.match(html,/Carregando histórico/);
    assert.doesNotMatch(html,/Salvar|Excluir registro/);
  });
  await test('lista renderiza autor e operação fictícia com detalhes',()=>{
    const html=renderToStaticMarkup(React.createElement(AuditoriaLista,{registros:[item],onRegistro(){}}));
    assert.match(html,/comandante/);assert.match(html,/Cadastro/);assert.match(html,/Agenda de eventos/);assert.match(html,/18\/12\/2026/);assert.match(html,/Histórico deste registro/);
  });
  await test('estado vazio não inventa atividade',()=>{
    const html=renderToStaticMarkup(React.createElement(AuditoriaLista,{registros:[],onRegistro(){}}));
    assert.match(html,/Nenhuma operação registrada/);
  });
  console.log(passed+'/'+passed+' PASS — AUDITORIA FRONTEND (BACKEND SIMULADO)');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{global.fetch=orig;});
