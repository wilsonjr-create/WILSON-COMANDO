// Testes da interface e do contrato HTTP com backend simulado. Nenhuma chamada ao Ollama.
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
const contract = load('src/lib/assistente-contract.ts');
const { forwardAssistente } = load('src/lib/assistente-proxy.ts');
const { proporEvento } = load('src/lib/assistente.ts');
const agenda = load('src/lib/agenda.ts');
const { default: AssistenteModule } = load('src/components/AssistenteModule.tsx');
const endpoint = '/api/v1/assistente/proposta-evento';
const valid = { situacao: 'PROPOSTA', mensagem: 'Confira os dados.', proposta: {
  titulo: 'Reunião pedagógica', categoria: 'PEDAGOGICA', inicio: '2027-01-03T12:00:00Z',
  fim: '2027-01-03T13:00:00Z', local: 'Sala de reuniões'
}};
const clone = () => structuredClone(valid);
const reqLocal = (opts = {}) => new Request('http://localhost:3010' + (opts.path || endpoint), {
  method: opts.method || 'POST',
  headers: { 'Content-Type': 'application/json', Cookie: 'other=ignore; WCSESSION=teste', 'X-CSRF-TOKEN': 'csrf-test',
    Origin: 'http://localhost:3010', ...opts.headers },
  ...((opts.method || 'POST') === 'POST' ? { body: opts.body ?? '{"mensagem":"Agende um evento"}' } : {})
});
let count = 0, forwarded = 0;
async function test(label, check) { await check(); count++; console.log('PASS:', label); }
function invalidChange(fn) { const v = clone(); fn(v); assert.throws(() => contract.validarResposta(v), e => e.status === 502); }
const fetchOriginal = global.fetch;
async function main() {
  await test('contrato de proposta válida', () => assert.deepEqual(contract.validarResposta(valid), valid));
  await test('conversão UTC para horário de Brasília', () => {
    const f = contract.propostaParaFormulario(valid.proposta);
    assert.equal(f.date,'2027-01-03'); assert.equal(f.time,'09:00'); assert.equal(f.endTime,'10:00');
    assert.equal(agenda.payload(f).inicio,'2027-01-03T12:00:00.000Z');
  });
  await test('cruzamento de data no fuso de Brasília', () => {
    const f = contract.propostaParaFormulario({...valid.proposta,inicio:'2027-01-04T01:00:00Z',fim:null});
    assert.equal(f.date,'2027-01-03'); assert.equal(f.time,'22:00');
  });
  await test('campos opcionais ausentes', () => {
    const p = {...valid.proposta,fim:null,local:null};
    assert.equal(contract.validarResposta({...valid,proposta:p}).proposta.fim,null);
    const f = contract.propostaParaFormulario(p); assert.equal(f.endDate,''); assert.equal(f.place,''); assert.equal(f.description,'');
  });
  await test('esclarecimento sem proposta', () => assert.equal(contract.validarResposta({situacao:'PRECISA_ESCLARECER',mensagem:'Informe a data.',proposta:null}).proposta,null));
  await test('fora do escopo sem proposta', () => assert.equal(contract.validarResposta({situacao:'FORA_ESCOPO',mensagem:'Fora do escopo.',proposta:null}).proposta,null));
  for (const [label,change] of [
    ['situação desconhecida', v=>v.situacao='EXECUTADO'],['proposta faltante',v=>v.proposta=null],
    ['proposta em resposta fora do escopo',v=>v.situacao='FORA_ESCOPO'], ['categoria inválida',v=>v.proposta.categoria='OUTRO'],
    ['categoria herdada do protótipo',v=>v.proposta.categoria='constructor'],['título vazio',v=>v.proposta.titulo=' '],
    ['título excede limite',v=>v.proposta.titulo='x'.repeat(161)],['caractere de controle',v=>v.proposta.titulo='a\nb'],
    ['data inexistente',v=>v.proposta.inicio='2027-02-30T12:00:00Z'],['segundos inesperados',v=>v.proposta.inicio='2027-01-03T12:00:01Z'],
    ['hora inválida',v=>v.proposta.inicio='2027-01-03T25:00:00Z'],['fim anterior',v=>v.proposta.fim='2027-01-03T11:00:00Z'],
    ['local inválido',v=>v.proposta.local=1],['mensagem inválida',v=>v.mensagem=''],
  ]) await test('rejeita '+label, () => invalidChange(change));
  global.fetch = async (target, init) => {
    forwarded++; assert.equal(new URL(target).pathname,endpoint);
    assert.equal(init.method,'POST'); assert.equal(init.headers.get('cookie'),'WCSESSION=teste');
    assert.equal(init.headers.get('x-csrf-token'),'csrf-test');
    assert.equal(init.headers.get('authorization'),null); assert.equal(init.redirect,'manual'); assert.equal(init.cache,'no-store');
    assert.deepEqual(JSON.parse(init.body),{mensagem:'Agende um evento'});
    return Response.json(valid);
  };
  await test('proxy legítimo com sessão e CSRF; somente rota de proposta', async () => {
    const r=await forwardAssistente(reqLocal()); assert.equal(r.status,200); assert.deepEqual(await r.json(),valid);
    assert.equal(r.headers.get('cache-control'),'private, no-store'); assert.equal(forwarded,1);
  });
  for (const [label,opts,status] of [
    ['anônimo',{headers:{Cookie:''}},401],['cookie duplicado',{headers:{Cookie:'WCSESSION=x; WCSESSION=y'}},401],
    ['sem CSRF',{headers:{'X-CSRF-TOKEN':''}},403],['origem externa',{headers:{Origin:'https://example.invalid'}},403],
    ['cross-site',{headers:{'Sec-Fetch-Site':'cross-site'}},403],['método GET',{method:'GET'},405],
    ['parâmetro extra',{path:endpoint+'?url=example'},400],['formato não JSON',{headers:{'Content-Type':'text/plain'}},415],
    ['pedido vazio',{body:'{"mensagem":" "}'},400],['pedido com campo extra',{body:'{"mensagem":"evento","acao":"salvar"}'},400],
    ['pedido >600 caracteres',{body:JSON.stringify({mensagem:'a'.repeat(601)})},400],
    ['body >4096 bytes',{body:JSON.stringify({mensagem:'a'.repeat(5000)})},413],
    ['JSON inválido',{body:'{invalid'},400]
  ]) await test('proxy bloqueia '+label, async()=>{const before=forwarded; assert.equal((await forwardAssistente(reqLocal(opts))).status,status); assert.equal(forwarded,before);});
  for (const status of [401,403,429,503,504,302]) await test('proxy trata HTTP '+status,async()=>{
    global.fetch=async()=>new Response('dado restrito',{status});
    const r=await forwardAssistente(reqLocal()); assert.equal(r.status,status===302?502:status);
    assert(!(await r.text()).includes('dado restrito'));
  });
  await test('proxy rejeita saída inválida',async()=>{
    global.fetch=async()=>Response.json({situacao:'PROPOSTA'});
    assert.equal((await forwardAssistente(reqLocal())).status,502);
  });
  await test('proxy rejeita saída gigantesca',async()=>{
    global.fetch=async()=>Response.json({mensagem:'x'.repeat(17000)});
    assert.equal((await forwardAssistente(reqLocal())).status,502);
  });
  await test('proxy trata backend offline',async()=>{
    global.fetch=async()=>{throw new Error('offline');};
    assert.equal((await forwardAssistente(reqLocal())).status,503);
  });
  await test('cliente solicita CSRF e somente interpreta evento, sem gravar',async()=>{
    const calls=[];
    global.fetch=async(url,init)=>{
      calls.push([url,init]);
      return url.endsWith('/csrf')?Response.json({headerName:'X-CSRF-TOKEN',token:'token'}):Response.json(valid);
    };
    assert.deepEqual(await proporEvento(' Agende um evento '),valid);
    assert.deepEqual(calls.map(c=>c[0]),['/api/v1/auth/csrf',endpoint]);
    assert.equal(calls[1][1].headers['X-CSRF-TOKEN'],'token');
    assert.deepEqual(JSON.parse(calls[1][1].body),{mensagem:'Agende um evento'});
  });
  await test('cliente bloqueia pedido vazio antes da rede',async()=>{
    global.fetch=async()=>{assert.fail('não deveria solicitar rede');};
    await assert.rejects(()=>proporEvento(' '),e=>e.status===400);
  });
  await test('cliente rejeita CSRF inválido',async()=>{
    global.fetch=async()=>Response.json({headerName:'Authorization',token:'x'});
    await assert.rejects(()=>proporEvento('evento'),e=>e.status===502);
  });
  await test('cliente comunica indisponibilidade sem expor detalhe bruto',async()=>{
    global.fetch=async(url)=>url.endsWith('/csrf')?Response.json({headerName:'X-CSRF-TOKEN',token:'token'}):new Response('segredo',{status:503});
    await assert.rejects(()=>proporEvento('evento'),e=>e.status===503&&!e.message.includes('segredo'));
  });
  await test('cliente comunica sessão expirada',async()=>{
    global.fetch=async()=>new Response(null,{status:401});
    await assert.rejects(()=>proporEvento('evento'),e=>e.status===401);
  });
  const markup=renderToStaticMarkup(React.createElement(AssistenteModule,{onClose(){},onReview(){},onManual(){},onSessionExpired(){}}));
  await test('tela em português com identidade existente e campo identificado',()=>{
    for(const s of ['Assistente do Comandante','Às ordens, Comandante!','/brand/assistente.png','O que deseja agendar?','aria-labelledby="assistente-title"','maxlength="600"']) assert(decodeURIComponent(markup).toLowerCase().includes(s.toLowerCase()),s);
  });
  await test('tela oferece exemplos e cadastro manual, não usa armazenamento persistente',()=>{
    assert(markup.includes('Cadastrar evento manualmente')); assert(markup.includes('Agende uma reunião pedagógica'));
    const s=fs.readFileSync(path.join(frontend,'src/components/AssistenteModule.tsx'),'utf8');
    assert(!/localStorage|sessionStorage|saveEvent\(/.test(s));
  });
  await test('dashboard preserva os módulos e usa formulário normal para revisão',()=>{
    const s=fs.readFileSync(path.join(frontend,'src/components/Dashboard.tsx'),'utf8');
    for(const a of ['<AssistenteModule','onReview={reviewAssistantForm}', "setForm(draft); setModal('event')", 'await saveEvent(form, editing || undefined)', '<PautasModule','<EscalasModule','<PedagogicoModule','<ExternalAccess/>']) assert(s.includes(a),a);
  });
  console.log(count+'/'+count+' PASS — frontend, proxy e contrato com backend simulado');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>global.fetch=fetchOriginal);
