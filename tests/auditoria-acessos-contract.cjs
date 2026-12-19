// Histórico de acessos: contrato e interface com backend simulado.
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
const contract=load('src/lib/auditoria-acessos-contract.ts');
const {forwardAuditoriaAcessos}=load('src/lib/auditoria-acessos-proxy.ts');
const {listarAcessos}=load('src/lib/auditoria-acessos.ts');
const {default:AuditoriaAcessos,AcessosLista}=load('src/components/AuditoriaAcessos.tsx');
const {default:AuditoriaModule}=load('src/components/AuditoriaModule.tsx');
const endpoint='/api/v1/auditoria/acessos';
const item={id:'9223372036854775807',ocorridoEm:'2026-12-19T01:02:03.123456Z',tipo:'LOGIN_SUCESSO',ator:'comandante'};
const page={registros:[item],proximoAntesDe:null};const filtros={tamanho:30};
const clone=()=>structuredClone(page);
const orig=global.fetch;let passed=0,forwarded=0;
async function test(label,fn){await fn();passed++;console.log('PASS:',label);}
function request(opts={}){
  return new Request('http://localhost:3010'+(opts.path||endpoint),{method:opts.method||'GET',headers:{Cookie:'a=b; WCSESSION=teste',Origin:'http://localhost:3010',...opts.headers}});
}
async function run(){
  await test('contrato sucesso com ID bigint preservado',()=>assert.deepEqual(contract.validarPaginaAcessos(page,filtros),page));
  for(const tipo of ['LOGIN_FALHA','LOGIN_LIMITADO','LOGOUT']) await test('contrato '+tipo,()=>{
    const p={registros:[{...item,tipo,ator:tipo==='LOGOUT'?'comandante':null}],proximoAntesDe:null};
    assert.deepEqual(contract.validarPaginaAcessos(p,filtros),p);
  });
  await test('página vazia válida',()=>assert.deepEqual(contract.validarPaginaAcessos({registros:[],proximoAntesDe:null},filtros),{registros:[],proximoAntesDe:null}));
  await test('página com cursor consistente',()=>{
    const p={registros:[item,{...item,id:'15'}],proximoAntesDe:'15'};
    assert.deepEqual(contract.validarPaginaAcessos(p,{tamanho:2}),p);
  });
  await test('filtros aceitam tipos e cursores válidos',()=>assert.deepEqual(contract.parseFiltrosAcessos(new URLSearchParams('tipo=LOGIN_FALHA&antesDe=9223372036854775807&tamanho=100')),{tipo:'LOGIN_FALHA',antesDe:item.id,tamanho:100}));
  for(const [label,change] of [
    ['tipo inválido',v=>v.registros[0].tipo='ATACAR'],
    ['tipo herdado',v=>v.registros[0].tipo='constructor'],
    ['autor ausente no login bem-sucedido',v=>v.registros[0].ator=null],
    ['autor enviado em login malsucedido',v=>v.registros[0].tipo='LOGIN_FALHA'],
    ['autor enviado em bloqueio',v=>v.registros[0].tipo='LOGIN_LIMITADO'],
    ['autor inválido',v=>v.registros[0].ator='senha\n'],
    ['campo sensível extra',v=>v.registros[0].senha='teste'],
    ['ID numérico',v=>v.registros[0].id=123],
    ['ID acima de bigint',v=>v.registros[0].id='9223372036854775808'],
    ['data impossível',v=>v.registros[0].ocorridoEm='2026-02-30T00:00:00Z'],
    ['cursor inconsistente',v=>v.proximoAntesDe='3'],
    ['ID duplicado',v=>v.registros.push({...v.registros[0]})],
    ['campo extra na página',v=>v.token='teste'],
  ]) await test('rejeita '+label,()=>{const v=clone();change(v);assert.throws(()=>contract.validarPaginaAcessos(v,filtros),e=>e.status===502);});
  await test('filtro de tipo confirmado na resposta',()=>assert.throws(()=>contract.validarPaginaAcessos(page,{tamanho:30,tipo:'LOGIN_FALHA'}),e=>e.status===502));
  await test('cursor não repete limite anterior',()=>assert.throws(()=>contract.validarPaginaAcessos(page,{tamanho:30,antesDe:item.id}),e=>e.status===502));
  global.fetch=async(url,init)=>{forwarded++;assert.equal(new URL(url).pathname,endpoint);assert.equal(init.method,'GET');assert.equal(init.headers.get('cookie'),'WCSESSION=teste');assert.equal(init.headers.get('authorization'),null);assert.equal(init.redirect,'manual');assert.equal(init.cache,'no-store');return Response.json(page);};
  await test('proxy legítimo GET, sem cache, sessão única',async()=>{
    const r=await forwardAuditoriaAcessos(request({path:endpoint+'?tipo=LOGIN_SUCESSO',headers:{Authorization:'privado'}}));assert.equal(r.status,200);assert.deepEqual(await r.json(),page);assert.equal(r.headers.get('cache-control'),'private, no-store');assert.equal(forwarded,1);
  });
  for(const [label,opts,status] of [
    ['POST',{method:'POST'},405],['PUT',{method:'PUT'},405],['DELETE',{method:'DELETE'},405],
    ['rota de operações',{path:'/api/v1/auditoria'},400],
    ['sem sessão',{headers:{Cookie:''}},401],['cookie vazio',{headers:{Cookie:'WCSESSION='}},401],
    ['cookie duplicado',{headers:{Cookie:'WCSESSION=a; WCSESSION=b'}},401],
    ['origem externa',{headers:{Origin:'https://example.invalid'}},403],
    ['cross-site',{headers:{'Sec-Fetch-Site':'cross-site'}},403],
    ['same-site',{headers:{'Sec-Fetch-Site':'same-site'}},403],
    ['filtro extra',{path:endpoint+'?autor=teste'},400],['tipo duplicado',{path:endpoint+'?tipo=LOGOUT&tipo=LOGIN_FALHA'},400],
    ['tipo inválido',{path:endpoint+'?tipo=OUTRO'},400],['tamanho 101',{path:endpoint+'?tamanho=101'},400],
    ['cursor inválido',{path:endpoint+'?antesDe=-1'},400],
  ])await test('proxy rejeita '+label,async()=>{const before=forwarded;assert.equal((await forwardAuditoriaAcessos(request(opts))).status,status);assert.equal(forwarded,before);});
  for(const status of [401,403,503,504,302,500])await test('proxy sanitiza HTTP '+status,async()=>{
    global.fetch=async()=>new Response('segredo-ficticio',{status});
    const r=await forwardAuditoriaAcessos(request());assert.equal(r.status,[401,403,503,504].includes(status)?status:502);assert.ok(!(await r.text()).includes('segredo-ficticio'));
  });
  await test('proxy rejeita corpo com dados privados adicionais',async()=>{
    global.fetch=async()=>Response.json({registros:[{...item,senha:'ficticia'}],proximoAntesDe:null});
    const r=await forwardAuditoriaAcessos(request());assert.equal(r.status,502);assert.ok(!(await r.text()).includes('ficticia'));
  });
  await test('cliente usa GET sem cache e mantém tipo',async()=>{
    global.fetch=async(url,init)=>{assert.equal(url,endpoint+'?tamanho=30&tipo=LOGIN_SUCESSO');assert.equal(init.method,'GET');assert.equal(init.cache,'no-store');assert.equal(init.credentials,'same-origin');return Response.json(page);};
    assert.deepEqual(await listarAcessos({tamanho:30,tipo:'LOGIN_SUCESSO'}),page);
  });
  await test('cliente propaga sessão expirada',async()=>{global.fetch=async()=>new Response(null,{status:401});await assert.rejects(()=>listarAcessos(filtros),e=>e.status===401);});
  await test('painel preserva alterações e oferece nova aba',()=>{
    const html=renderToStaticMarkup(React.createElement(AuditoriaModule,{onSessionExpired(){}}));
    assert.match(html,/Alterações do sistema/);assert.match(html,/Acessos ao sistema/);assert.match(html,/Todos os módulos/);assert.match(html,/Somente leitura/);
  });
  await test('painel acessos contém filtro e carregamento',()=>{
    const html=renderToStaticMarkup(React.createElement(AuditoriaAcessos,{onSessionExpired(){}}));
    assert.match(html,/Histórico de acessos/);assert.match(html,/Todos os acessos/);assert.match(html,/Bloqueio temporário/);assert.match(html,/Carregando histórico de acessos/);assert.doesNotMatch(html,/Salvar|Excluir registro/);
  });
  await test('lista renderiza login, falha, bloqueio, logout e fuso Brasília',()=>{
    const registros=[item,...['LOGIN_FALHA','LOGIN_LIMITADO','LOGOUT'].map((tipo,i)=>({...item,id:String(3-i),tipo,ator:tipo==='LOGOUT'?'comandante':null}))];
    const html=renderToStaticMarkup(React.createElement(AcessosLista,{registros}));
    assert.match(html,/Login bem-sucedido/);assert.match(html,/Tentativa malsucedida/);assert.match(html,/Bloqueio temporário/);assert.match(html,/Saída do sistema/);assert.match(html,/Não identificado/);assert.match(html,/18\/12\/2026/);
  });
  await test('estado vazio real',()=>assert.match(renderToStaticMarkup(React.createElement(AcessosLista,{registros:[]})),/Nenhum acesso registrado/));
  console.log(passed+'/'+passed+' PASS — HISTÓRICO DE ACESSOS (BACKEND SIMULADO)');
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{global.fetch=orig;});
