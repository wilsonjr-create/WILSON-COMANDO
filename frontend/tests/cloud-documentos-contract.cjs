const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const {PGlite}=require(path.resolve(process.argv[2]));
const loaded=new Map();
function load(file){
 const full=path.resolve(__dirname,'../src',file+'.ts');
 if(loaded.has(full))return loaded.get(full).exports;
 const out=ts.transpileModule(fs.readFileSync(full,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const mod={exports:{}};loaded.set(full,mod);
 new Function('exports','module','require',out)(mod.exports,mod,x=>x.startsWith('.')?load(path.relative(path.resolve(__dirname,'../src'),path.resolve(path.dirname(full),x))):require(x));return mod.exports;
}
const {documentosRoute,validateFile}=load('server/cloud/documentos'),{business}=load('server/cloud/business');
const {validarPagina}=load('lib/auditoria-contract');
const {DOC_MAX_BYTES,DOC_TOTAL_BYTES}=load('lib/documentos-contract');
const {configuredDestination,EXTERNAL_SYSTEMS}=load('lib/external');
const origin='http://localhost:13011',session='a'.repeat(64),csrf='b'.repeat(64),actor='comandante';
const profile={id:'00000000-0000-4000-8000-000000000001',login:actor,nome:'Demo',perfil:'COMANDANTE',ativo:true,email:'fake@example.test'};
let db,groups=0,active=true;
const pdf=Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');
const cookie='WCSESSION='+session+'; WCCSRF='+csrf;
const h={cookie,origin,'x-csrf-token':csrf,'content-type':'application/octet-stream','x-wc-title':encodeURIComponent('Documento fictício'),'x-wc-filename':encodeURIComponent('Arquivo fictício.pdf'),'x-wc-category':'ADMINISTRATIVO'};
const check=async(name,fn)=>{await fn();groups++;console.log('PASS | '+name);};
async function tx(fn){await db.exec('BEGIN');try{const out=await fn(db);await db.exec('COMMIT');return out;}catch(e){await db.exec('ROLLBACK');throw e;}}
const req=(method,headers={},body)=>new Request(origin+'/api/v1/documentos',{method,headers,body});
const ctx=(p=[])=>({params:Promise.resolve({path:p})});
function zip(names){
 let chunks=[],central=[],offset=0;
 for(const s of names){const n=Buffer.from(s),data=Buffer.from('<xml/>'),l=Buffer.alloc(30),c=Buffer.alloc(46);
   l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt32LE(data.length,18);l.writeUInt32LE(data.length,22);l.writeUInt16LE(n.length,26);
   c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt32LE(data.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);
   chunks.push(l,n,data);central.push(c,n);offset+=l.length+n.length+data.length;
 }
 const cd=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(names.length,8);end.writeUInt16LE(names.length,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...chunks,cd,end]);
}
(async()=>{
 db=new PGlite();try{
 await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid primary key);');
 await db.exec(fs.readFileSync(path.join(__dirname,'cloud-fixtures/schema-16.2a.sql'),'utf8'));
 await db.exec(fs.readFileSync(path.join(__dirname,'cloud-fixtures/documentos-16.2d.sql'),'utf8'));
 await db.exec('SET ROLE wc_cloud_app');
 const handle=documentosRoute({auth:{session:async()=>({...profile,ativo:active})},config:()=>({origin,secure:false}),db:()=>db,transaction:tx});
 let document;
 await check('Anonymous, foreign origin, CSRF and disabled account blocked',async()=>{
  assert.equal((await handle(req('GET'),ctx())).status,401);
  assert.equal((await handle(req('POST',{...h,origin:'https://evil.example'},pdf),ctx())).status,403);
  assert.equal((await handle(req('POST',{...h,'x-csrf-token':'c'.repeat(64)},pdf),ctx())).status,403);
  active=false;assert.equal((await handle(req('GET',{cookie}),ctx())).status,401);active=true;
 });
 await check('Empty list, validated PDF upload and metadata-only listing',async()=>{
  assert.deepEqual((await(await handle(req('GET',{cookie}),ctx())).json()).documentos,[]);
  const result=await handle(req('POST',h,pdf),ctx());assert.equal(result.status,201);document=await result.json();
  assert.equal(document.nomeArquivo,'Arquivo fictício.pdf');assert.equal(document.tamanho,pdf.length);
  const list=await(await handle(req('GET',{cookie}),ctx())).json();assert.equal(list.documentos.length,1);
  assert(!Object.hasOwn(list.documentos[0],'conteudo'));assert(!Object.hasOwn(list.documentos[0],'sha256'));
 });
 await check('Private binary download, integrity, attachment and cache restriction',async()=>{
  assert.equal((await handle(req('GET'),ctx([document.id]))).status,401);
  const res=await handle(req('GET',{cookie}),ctx([document.id]));assert.equal(res.status,200);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()),pdf);assert.match(res.headers.get('content-disposition'),/^attachment;/);assert.match(res.headers.get('cache-control'),/no-store/);
  assert.equal(res.headers.get('content-type'),'application/octet-stream');
  assert.equal((await handle(req('GET',{cookie}),ctx(['00000000-0000-4000-8000-000000000002']))).status,404);
 });
 await check('Word/Excel structural validation and format, macro, traversal and oversize rejection',async()=>{
  const word=zip(['[Content_Types].xml','word/document.xml']),excel=zip(['[Content_Types].xml','xl/workbook.xml']);
  assert.equal(validateFile('test.docx',word),'docx');assert.equal(validateFile('test.xlsx',excel),'xlsx');
  for(const [name,data] of [['test.xlsx',word],['test.docx',zip(['[Content_Types].xml','word/document.xml','word/vbaProject.bin'])],['test.docx',zip(['[Content_Types].xml','word/document.xml','../foo'])],['test.pdf',Buffer.from('<html>')],['test.exe',pdf],['../test.pdf',pdf]]){
    assert.throws(()=>validateFile(name,data));
  }
  assert.equal((await handle(req('POST',h,Buffer.alloc(DOC_MAX_BYTES+1)),ctx())).status,413);
  assert.equal((await handle(req('POST',{...h,'x-wc-category':'INVALID'},pdf),ctx())).status,400);
  assert.equal((await handle(req('POST',{...h,'content-type':'text/html'},pdf),ctx())).status,415);
 });
 await check('Restricted roles, immutable files, quota state and audit',async()=>{
  await assert.rejects(db.query("UPDATE wc.documentos SET titulo='x'"),e=>e.code==='42501');
  await assert.rejects(db.query("UPDATE wc.documentos_quota SET arquivos=0"),e=>e.code==='42501');
  await assert.rejects(db.query("DELETE FROM wc.auditoria"),e=>e.code==='42501');
  let audit=await business(db,'auditoria','GET',[],{modulo:'DOCUMENTOS'},{},actor);
  audit=JSON.parse(JSON.stringify(audit));assert.equal(validarPagina(audit,{modulo:'DOCUMENTOS',tamanho:30}).registros[0].acao,'CADASTRAR');
  await db.exec('RESET ROLE');assert.deepEqual((await db.query('SELECT arquivos,bytes FROM wc.documentos_quota')).rows,[{arquivos:1,bytes:pdf.length}]);
  for(const role of ['anon','authenticated','service_role']){await db.exec('SET ROLE '+role);await assert.rejects(db.query('SELECT * FROM wc.documentos'),e=>e.code==='42501');await db.exec('RESET ROLE');}
  await db.exec('SET ROLE wc_cloud_app');
 });
 await check('Database quota guard rejects overflow atomically',async()=>{
   await db.exec('RESET ROLE');await db.query('UPDATE wc.documentos_quota SET bytes=$1',[DOC_TOTAL_BYTES]);await db.exec('SET ROLE wc_cloud_app');
   const over=await handle(req('POST',h,pdf),ctx());assert.equal(over.status,409);
   assert.equal((await db.query('SELECT count(*)::int AS n FROM wc.documentos')).rows[0].n,1);
   await db.exec('RESET ROLE');await db.query('UPDATE wc.documentos_quota SET bytes=$1',[pdf.length]);await db.exec('SET ROLE wc_cloud_app');
 });
 await check('Delete requires CSRF, frees quota and records immutable audit',async()=>{
   assert.equal((await handle(req('DELETE',{cookie,origin}),ctx([document.id]))).status,403);
   assert.equal((await handle(req('DELETE',h),ctx([document.id]))).status,204);
   assert.equal((await handle(req('GET',{cookie}),ctx([document.id]))).status,404);
   const audit=await business(db,'auditoria','GET',[],{modulo:'DOCUMENTOS'},{},actor);
   assert.deepEqual(audit.registros.map(x=>x.acao),['EXCLUIR','CADASTRAR']);
   await db.exec('RESET ROLE');assert.deepEqual((await db.query('SELECT arquivos,bytes FROM wc.documentos_quota')).rows,[{arquivos:0,bytes:0}]);
 });
 await check('Generic portal labels, HTTPS destinations and unsafe URL exclusion',async()=>{
   assert.equal(EXTERNAL_SYSTEMS.admin.name,'Portal administrativo');assert.equal(EXTERNAL_SYSTEMS.education.name,'Portal educacional');
   assert.equal(configuredDestination('https://portal.example.test/login').host,'portal.example.test');
   for(const input of ['http://portal.example.test','javascript:alert(1)','https://a:b@portal.example.test','https://portal.example.test/?token=x','https://portal.example.test/#x'])assert.equal(configuredDestination(input).url,null);
 });
 console.log(groups+'/'+groups+' PASS | isolated document integration groups');
 }finally{await db.close();}
})().catch(e=>{console.error('FAIL | '+(e.code||e.stack||e.message));process.exitCode=1;});
