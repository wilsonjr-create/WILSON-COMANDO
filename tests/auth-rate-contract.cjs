// Contrato de autenticação com backend simulado, nenhum acesso real.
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
const { entrar }=load('src/lib/auth.ts');
const { POST }=load('src/app/api/v1/auth/[action]/route.ts');
let passed=0;
async function test(name,f){await f();passed++;console.log('PASS:',name);}
const original=global.fetch;
const csrf={headerName:'X-CSRF-TOKEN',token:'ficticio'};
const perfil={login:'comandante',nome:'Teste',perfil:'COMANDANTE'};
function cliente(status,retry,expected){
  global.fetch=async(path)=>{
    if(path.endsWith('/csrf'))return Response.json(csrf);
    if(path.endsWith('/login'))return new Response(null,{status,headers:retry===undefined?{}:{'Retry-After':retry}});
    if(path.endsWith('/me'))return Response.json(perfil);
    throw Error('rota inesperada');
  };
  return assert.rejects(()=>entrar('comandante','senha-ficticia'),e=>e.status===status&&e.message.includes(expected));
}
async function run(){
  for(const [label,status,retry,expected] of [
    ['bloqueio temporário',429,'43','43 segundo(s)'],
    ['aguarda prazo mínimo',429,'1','1 segundo(s)'],
    ['sem cabeçalho usa um minuto',429,undefined,'60 segundo(s)'],
    ['prazo inválido controlado',429,'999','60 segundo(s)'],
    ['credenciais incorretas',401,undefined,'Usuário ou senha incorretos'],
    ['CSRF negado',403,undefined,'A sessão expirou'],
  ])await test(label,()=>cliente(status,retry,expected));
  await test('login legítimo preservado',async()=>{
    let count=0;
    global.fetch=async path=>{count++;return path.endsWith('/csrf')?Response.json(csrf):path.endsWith('/login')?new Response(null,{status:204}):Response.json(perfil);};
    assert.deepEqual(await entrar('comandante','senha-ficticia'),perfil);assert.equal(count,3);
  });
  const reqLocal=()=>new Request('http://localhost:3010/api/v1/auth/login',{method:'POST',headers:{
    'Content-Type':'application/x-www-form-urlencoded','Origin':'http://localhost:3010','X-CSRF-TOKEN':'ficticio',
    Cookie:'WCSESSION=ficticio'},body:'username=comandante&password=senha-ficticia'});
  for(const [label,status,retry,esperado] of [
    ['proxy encaminha prazo válido',429,'60','60'],
    ['proxy encaminha espera de 1 segundo',429,'1','1'],
    ['proxy elimina prazo inválido',429,'61',null],
    ['proxy elimina prazo textual',429,'abc',null],
    ['proxy não encaminha fora de 429',401,'30',null],
  ])await test(label,async()=>{
    global.fetch=async(url,init)=>{assert.equal(new URL(url).pathname,'/api/v1/auth/login');assert.equal(init.redirect,'manual');assert.equal(init.cache,'no-store');return new Response(null,{status,headers:{'Retry-After':retry}});};
    const r=await POST(reqLocal(),{params:Promise.resolve({action:'login'})});
    assert.equal(r.status,status);assert.equal(r.headers.get('Retry-After'),esperado);assert.match(r.headers.get('Cache-Control'),/no-store/);
  });
  console.log(passed+'/'+passed+' PASS — CONTRATO DE LOGIN (BACKEND SIMULADO)');
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{global.fetch=original;});
