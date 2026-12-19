// Uses an ephemeral in-memory PostgreSQL (PGlite), no Supabase or local Docker credentials.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const pgModule=process.argv[2];
if(!pgModule) throw Error('Provide the isolated PGlite module path.');
const {PGlite}=require(path.resolve(pgModule));
const loaded={};
function load(name,extra={}){
 const f=path.join(__dirname,'../src/server/cloud',name+'.ts');
 const out=ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const mod={exports:{}};
 new Function('exports','module','require',out)(mod.exports,mod,x=>Object.hasOwn(extra,x)?extra[x]:x.startsWith('./')?load(x.slice(2)):require(x));
 return mod.exports;
}
const {business,Rule}=load('business');
const actor='comandante',profile={id:'00000000-0000-4000-8000-000000000001',login:actor,nome:'Demo',perfil:'COMANDANTE',ativo:true,email:'fictional@example.test'};
const token='a'.repeat(64),csrf='b'.repeat(64),origin='http://localhost:13011';
let count=0,db;
async function check(name,fn){await fn();console.log('PASS | '+name);count++;}
async function tx(fn){await db.exec('BEGIN');try{await db.query("SELECT set_config('wc.audit_actor',$1,true)",[actor]);const r=await fn(db);await db.exec('COMMIT');return r;}catch(e){await db.exec('ROLLBACK');throw e;}}
const call=(module,method,path=[],q={},b={})=>method==='GET'?business(db,module,method,path,q,b,actor):tx(d=>business(d,module,method,path,q,b,actor));
const denied=(promise,status)=>assert.rejects(promise,e=>e instanceof Rule&&e.status===status);
const base={titulo:'Reuniao ficticia',categoria:'PEDAGOGICA',inicio:'2026-01-10T12:00:00.000Z',fim:'2026-01-10T13:00:00.000Z',local:'Sala ficticia'};
const period={de:'2026-01-01T00:00:00Z',ate:'2027-01-01T00:00:00Z'};
(async()=>{
 db=new PGlite();
 try {
  await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid primary key);');
  await db.exec(fs.readFileSync(path.join(__dirname,'cloud-fixtures/schema-16.2a.sql'),'utf8'));
  await db.exec('SET ROLE wc_cloud_app');
  console.log('Database engine: '+(await db.query('SHOW server_version')).rows[0].server_version+' | isolated in memory');
  let e,m,s,p,a;
  await check('Empty dashboard and paginated lists',async()=>{
    for(const [mod,key,q] of [['eventos','eventos',period],['militares','militares',{}],['escalas','escalas',period],['pautas','pautas',{}],['pedagogico','atividades',{ano:'2026'}]]){
      const r=await call(mod,'GET',[],q);assert.deepEqual(r[key],[]);assert.equal(r.total,0);assert.equal(r.totalPaginas,0);}
    assert.equal((await call('escalas','GET',['hoje'])).turnosHoje,0);
    assert.equal((await call('pedagogico','GET',['resumo'],{ano:'2026'})).total,0);
  });
  await check('Agenda create, get, list and version',async()=>{
    e=await call('eventos','POST',[],{},base);assert.equal(e.versao,0);
    assert.equal((await call('eventos','GET',[e.id])).titulo,base.titulo);
    assert.equal((await call('eventos','GET',[],period)).eventos[0].id,e.id);
    e=await call('eventos','PUT',[e.id],{},{...base,titulo:'Editada',versao:0});assert.equal(e.versao,1);
    await denied(call('eventos','PUT',[e.id],{},{...base,versao:0}),409);
    await denied(call('eventos','POST',[],{},{...base,versao:0}),400);
    await denied(call('eventos','POST',[],{},{...base,inicio:'2026-02-30T12:00:00Z'}),400);
    await denied(call('eventos','GET',[],{...period,tamanho:'101'}),400);
  });
  await check('Agenda alert and idempotent cancel',async()=>{
    const future=new Date(Date.now()+3600000).toISOString();
    let f=await call('eventos','POST',[],{},{...base,inicio:future,fim:null});
    assert((await call('eventos','GET',['alertas'])).eventos.some(x=>x.id===f.id));
    f=await call('eventos','POST',[f.id,'cancelar'],{versao:'0'});assert.equal(f.situacao,'CANCELADO');assert.equal(f.versao,1);
    assert.equal((await call('eventos','POST',[f.id,'cancelar'],{versao:'1'})).versao,1);
    await denied(call('eventos','PUT',[f.id],{},{...base,versao:1}),409);
  });
  await check('Pauta create, edit, finalize, snapshot and immutability',async()=>{
    p=await call('pautas','POST',[e.id],{},{pauta:'Topico'});assert.equal(p.situacao,'RASCUNHO');
    await denied(call('pautas','POST',[e.id],{},{pauta:'Duplicada'}),409);
    assert.equal((await call('pautas','GET',[],{})).pautas[0].eventoId,e.id);
    p=await call('pautas','PUT',[e.id],{},{pauta:'Topico',participantes:'Pessoa ficticia',ata:'Ata ficticia',versao:0});
    p=await call('pautas','POST',[e.id,'finalizar'],{},{versao:1});assert.equal(p.situacao,'FINALIZADA');
    e=await call('eventos','PUT',[e.id],{},{...base,titulo:'Novo titulo',versao:1});
    assert.equal((await call('pautas','GET',[e.id])).titulo,'Editada');
    await denied(call('pautas','PUT',[e.id],{},{pauta:'Alteracao indevida',versao:2}),409);
    await assert.rejects(tx(d=>d.query("UPDATE wc.pautas SET pauta='x' WHERE evento_id=$1",[e.id])),x=>x.code==='23514');
  });
  await check('Military and shifts, overlap, today, version and inactivation',async()=>{
    m=await call('militares','POST',[],{},{nome:'Pessoa ficticia',postoGraduacao:'Teste'});assert.equal(m.ativo,true);
    const shift={militarId:m.id,funcao:'Teste',inicio:new Date(Date.now()-1800000).toISOString(),fim:new Date(Date.now()+3600000).toISOString()};
    s=await call('escalas','POST',[],{},shift);assert.equal(s.versao,0);assert.equal(s.nome,m.nome);
    await denied(call('escalas','POST',[],{},shift),409);
    assert.equal((await call('escalas','GET',['hoje'])).militaresEmServico,1);
    const window={de:new Date(Date.now()-86400000).toISOString(),ate:new Date(Date.now()+86400000).toISOString()};
    assert.equal((await call('escalas','GET',[],window)).escalas[0].id,s.id);
    s=await call('escalas','PUT',[s.id],{},{...shift,funcao:'Revisada',versao:0});assert.equal(s.versao,1);
    await denied(call('militares','PUT',[m.id],{},{nome:m.nome,postoGraduacao:m.postoGraduacao,ativo:false,versao:0}),409);
    s=await call('escalas','POST',[s.id,'cancelar'],{},{versao:1});assert.equal(s.situacao,'CANCELADA');
    assert.equal((await call('escalas','POST',[s.id,'cancelar'],{},{versao:2})).versao,2);
    m=await call('militares','PUT',[m.id],{},{nome:m.nome,postoGraduacao:m.postoGraduacao,ativo:false,versao:0});
    assert.equal((await call('militares','GET',[],{somenteAtivos:'true'})).total,0);
    await denied(call('escalas','POST',[],{},shift),409);
  });
  await check('Pedagogical activity, date filters, summary and immutable closure',async()=>{
    const input={titulo:'Projeto ficticio',categoria:'PROJETO',dataInicio:'2026-02-28',dataFim:'2026-03-02'};
    a=await call('pedagogico','POST',[],{},input);assert.equal(a.dataInicio,input.dataInicio);
    assert.equal((await call('pedagogico','GET',[],{ano:'2026',mes:'3'})).atividades[0].id,a.id);
    await denied(call('pedagogico','POST',[],{},{...input,dataInicio:'2026-02-30'}),400);
    a=await call('pedagogico','PUT',[a.id],{},{...input,titulo:'Revisado',versao:0});assert.equal(a.versao,1);
    a=await call('pedagogico','POST',[a.id,'concluir'],{},{versao:1});assert.equal(a.situacao,'CONCLUIDA');
    assert.equal((await call('pedagogico','GET',['resumo'],{ano:'2026'})).concluidas,1);
    await denied(call('pedagogico','POST',[a.id,'cancelar'],{},{versao:2}),409);
    await assert.rejects(tx(d=>d.query("UPDATE wc.atividades_pedagogicas SET titulo='x' WHERE id=$1",[a.id])),x=>x.code==='23514');
  });
  await check('Audit actor, cursor, ordering and restricted permissions',async()=>{
    const first=await call('auditoria','GET',[],{tamanho:'2'});assert.equal(first.registros.length,2);assert(first.proximoAntesDe);assert(first.registros.every(x=>x.ator===actor));
    const second=await call('auditoria','GET',[],{tamanho:'2',antesDe:first.proximoAntesDe});assert(BigInt(second.registros[0].id)<BigInt(first.proximoAntesDe));
    assert((await call('auditoria','GET',[],{modulo:'AGENDA',registroId:e.id})).registros.every(x=>x.registroId===e.id));
    await db.query("SELECT wc.registrar_auditoria_acesso('LOGIN_SUCESSO',$1)",[actor]);
    assert.equal((await call('acessos','GET',[],{tipo:'LOGIN_SUCESSO'})).registros[0].ator,actor);
    await assert.rejects(db.query("DELETE FROM wc.eventos"),x=>x.code==='42501');
    await assert.rejects(db.query("DELETE FROM wc.auditoria"),x=>x.code==='42501');
    await assert.rejects(db.query("UPDATE wc.usuarios SET ativo=false"),x=>x.code==='42501');
  });
  await check('Actual route wrapper, auth session, CSRF, origin and input boundaries',async()=>{
    const {route}=load('business-route',{
      './business':{business,Rule},'./auth-core':load('auth-core'),
      './auth-port':{cloudPort:{session:async()=>profile},database:()=>db,transaction:tx},
      './config':{config:()=>({auth:{origin,secure:false}})}
    });
    const cookie='WCSESSION='+token+'; WCCSRF='+csrf;
    const req=(method,url,headers={},body)=>new Request(origin+url,{method,headers,body});
    const r=route('eventos'),ctx={params:Promise.resolve({path:[]})};
    assert.equal((await r(req('GET','/api/v1/eventos?de=x&ate=y'),ctx)).status,401);
    assert.equal((await r(req('POST','/api/v1/eventos',{cookie,origin:'https://evil.example','x-csrf-token':csrf},'{}'),ctx)).status,403);
    assert.equal((await r(req('POST','/api/v1/eventos',{cookie,origin},'{}'),ctx)).status,403);
    const h={cookie,origin,'x-csrf-token':csrf,'content-type':'application/json'};
    assert.equal((await r(req('POST','/api/v1/eventos',h,'{'),ctx)).status,400);
    assert.equal((await r(req('POST','/api/v1/eventos',h,'x'.repeat(400000)),ctx)).status,413);
    assert.equal((await r(req('GET','/api/v1/eventos?de=x&de=y',{cookie}),ctx)).status,400);
    const ok=await r(req('POST','/api/v1/eventos',h,JSON.stringify(base)),ctx);assert.equal(ok.status,201);assert.match(ok.headers.get('cache-control'),/no-store/);
    assert.equal((await ok.json()).versao,0);
  });
  console.log(count+'/'+count+' PASS | isolated business integration groups; no production database contacted');
 }finally{await db.close();}
})().catch(e=>{console.error('FAIL | '+(e.code||e.message));process.exitCode=1;});
