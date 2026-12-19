'use strict';
// Local verification of the public source edition. Never connects to an existing application database.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {spawnSync,spawn}=require('node:child_process'),assert=require('node:assert/strict'),net=require('node:net');
const ROOT=path.resolve(__dirname,'..'), IMAGE='postgres:17';
const ID=/^[a-f0-9]{64}$/, TOKEN=/^[a-f0-9]{24}$/;
const pause=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);
const hex=()=>crypto.randomBytes(32).toString('hex');
const ensure=(v,msg)=>{if(!v)throw Error(msg);};
const tests=['agenda-contract.cjs','assistente-contract.cjs','auditoria-acessos-contract.cjs','auditoria-contract.cjs','auth-rate-contract.cjs','escalas-contract.cjs','external-contract.cjs','pautas-contract.cjs','pedagogico-contract.cjs'];
function cleanEnv(extra={}){
  const env={...process.env};
  for(const key of Object.keys(env))if(/^(WC_|SPRING_|DB_|POSTGRES_|PG(?:PASSWORD|HOST|PORT|USER|DATABASE|SERVICE|PASSFILE)$|NEXT_PUBLIC_|JAVA_TOOL_OPTIONS$|JDK_JAVA_OPTIONS$|_JAVA_OPTIONS$|MAVEN_OPTS$|MAVEN_ARGS$|NODE_OPTIONS$|PORT$|HOSTNAME$)/i.test(key))delete env[key];
  return {...env,...extra};
}
function docker(args,stage,{env,input,timeout=60000}={}){
  const r=spawnSync('docker',args,{encoding:'utf8',windowsHide:true,timeout,maxBuffer:8*1024*1024,env:env||cleanEnv(),input});
  if(r.error||r.status!==0)throw Error(stage+' failed ('+(r.status??r.error?.code??'unknown')+').');
  return (r.stdout||'').trim();
}
function checkCreds(c){
  ensure(c&&['admin','app','migrator'].every(k=>ID.test(c[k]??''))&&new Set([c.admin,c.app,c.migrator]).size===3,'Invalid ephemeral credentials');
}
function dbSql(c){
  checkCreds(c);
  return `BEGIN;
CREATE ROLE wc_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '${c.migrator}';
CREATE ROLE wc_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '${c.app}';
REVOKE ALL ON DATABASE wilson_comando FROM PUBLIC;
GRANT CONNECT ON DATABASE wilson_comando TO wc_migrator, wc_app;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA wc AUTHORIZATION wc_migrator;
GRANT USAGE ON SCHEMA wc TO wc_app;
COMMIT;`;
}
function dbQuery(id,sql,run=docker){
  ensure(ID.test(id),'Invalid disposable PostgreSQL ID');
  return run(['exec',id,'psql','-X','-qAt','-F','|','--no-password','-v','ON_ERROR_STOP=1','-U','wc_admin','-d','wilson_comando','-c',sql],'PostgreSQL verification');
}
function newName(token){ensure(TOKEN.test(token),'Invalid verification token');return 'wc-public-check-'+token;}
function verifyIdentity(r,run=docker){
  ensure(r&&ID.test(r.id)&&TOKEN.test(r.token)&&r.name===newName(r.token),'Invalid disposable resource identity');
  const meta=run(['inspect','--type','container','--format','{{.Name}}|{{.Config.Image}}|{{index .Config.Labels "com.wilsoncomando.public-check"}}',r.id],'Check disposable container identity');
  ensure(meta==='/'+r.name+'|'+IMAGE+'|'+r.token,'Ownership verification failed; no removal attempted');
}
function localEndpoint(endpoint){
  return endpoint.startsWith('npipe:////./pipe/') || endpoint.startsWith('unix:///');
}
function dbCreate(c,{token=crypto.randomBytes(12).toString('hex'),run=docker,delay=pause,onCreated=()=>{}}={}){
  checkCreds(c);const name=newName(token);
  if(process.env.DOCKER_HOST)ensure(localEndpoint(process.env.DOCKER_HOST),'Remote Docker endpoint refused');
  const endpoint=run(['context','inspect','--format','{{.Endpoints.docker.Host}}'],'Docker context');
  ensure(localEndpoint(endpoint),'Remote or unknown Docker context refused');
  run(['info','--format','{{.ServerVersion}}'],'Docker engine');
  run(['image','inspect','--format','{{.Id}}',IMAGE],'Local postgres:17 image (pull it first if missing)');
  const id=run(['run','-d','--name',name,'--label','com.wilsoncomando.public-check='+token,'--pull','never','-p','127.0.0.1::5432','-e','POSTGRES_USER=wc_admin','-e','POSTGRES_DB=wilson_comando','-e','POSTGRES_PASSWORD',IMAGE],
    'Create disposable database',{env:cleanEnv({POSTGRES_PASSWORD:c.admin}),timeout:120000});
  ensure(ID.test(id),'Unexpected container ID');
  const r={id,name,token};onCreated(r);verifyIdentity(r,run);
  let ready=false;
  for(let i=0;i<90;i++){
    try{run(['exec',id,'pg_isready','-h','127.0.0.1','-p','5432','-U','wc_admin','-d','wilson_comando'],'Wait for disposable database',{timeout:5000});ready=true;break;}
    catch{delay(1000);}
  }
  ensure(ready,'Disposable PostgreSQL not ready');
  ensure(dbQuery(id,"SELECT count(*) FROM pg_tables WHERE schemaname='wc'",run)==='0','Unexpected application data in disposable database');
  run(['exec','-i',id,'psql','-X','-q','--no-password','-v','ON_ERROR_STOP=1','-U','wc_admin','-d','wilson_comando'],'Provision isolated roles and schema',{input:dbSql(c)});
  ensure(dbQuery(id,"SELECT pg_get_userbyid(datdba), (SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname='wc'), (SELECT rolcanlogin FROM pg_roles WHERE rolname='wc_app'), (SELECT rolsuper FROM pg_roles WHERE rolname='wc_app'), has_schema_privilege('wc_app','wc','USAGE'),has_schema_privilege('wc_app','wc','CREATE') FROM pg_database WHERE datname=current_database()",run)==='wc_admin|wc_migrator|t|f|t|f','Role or schema verification failed');
  const mapping=run(['port',id,'5432/tcp'],'Read isolated port');
  const m=/^127\.0\.0\.1:(\d+)$/.exec(mapping);
  ensure(m && Number(m[1])>0 && Number(m[1])!==5544,'Unexpected database port; existing development port refused');
  return {...r,port:Number(m[1])};
}
function dbRemove(r,run=docker){
  verifyIdentity(r,run);
  run(['rm','-f','-v',r.id],'Remove only the disposable container and its anonymous volume');
}
function backendEnv(c,port){
  checkCreds(c);
  ensure(Number.isInteger(port)&&port>0&&port!==5544,'Refusing the original database port');
  const url='jdbc:postgresql://127.0.0.1:'+port+'/wilson_comando';
  return cleanEnv({WC_DB_PORT:String(port),WC_APP_DB_PASSWORD:c.app,WC_MIGRATOR_DB_PASSWORD:c.migrator,WC_COOKIE_SECURE:'false',SPRING_DATASOURCE_URL:url,SPRING_DATASOURCE_USERNAME:'wc_app',SPRING_DATASOURCE_PASSWORD:c.app,SPRING_FLYWAY_URL:url,SPRING_FLYWAY_USER:'wc_migrator',SPRING_FLYWAY_PASSWORD:c.migrator,WC_BOOTSTRAP_ENABLED:'false',WC_ASSISTENTE_ENABLED:'false'});
}
function logs(){
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'wc-public-validation-'));
  console.log('Private validation logs (do not commit): '+folder);
  return folder;
}
function logged(logDir,name,exe,args,cwd,env,timeout=900000){
  const target=path.join(logDir,name+'.log');
  const fd=fs.openSync(target,'wx');
  let r;
  try{r=spawnSync(exe,args,{cwd,env,windowsHide:true,timeout,stdio:['ignore',fd,fd]});}
  finally{fs.closeSync(fd);}
  ensure(!r.error&&r.status===0,name+' failed ('+(r.status??r.error?.code??'unknown')+'); see private '+name+'.log');
  return fs.readFileSync(target,'utf8');
}
function command(logDir,name,windows,unixExe,unixArgs,cwd,env){
  return process.platform==='win32'
    ?logged(logDir,name,process.env.ComSpec||'cmd.exe',['/d','/s','/c',windows],cwd,env)
    :logged(logDir,name,unixExe,unixArgs,cwd,env);
}
function requireCleanSource(){
  ensure(fs.existsSync(path.join(ROOT,'backend','pom.xml'))&&fs.existsSync(path.join(ROOT,'frontend','package-lock.json')),'Run from the public source repository');
  const code=fs.readFileSync(path.join(ROOT,'frontend','src','lib','external.ts'),'utf8');
  ensure(code.includes('NEXT_PUBLIC_WC_ADMIN_PORTAL_URL')&&code.includes('configuredDestination'),'This verifier is for the anonymized public source edition');
  for(const dir of [ROOT,path.join(ROOT,'backend'),path.join(ROOT,'frontend')]){
    for(const n of fs.readdirSync(dir)){
      if(/^\.env(?:\.|$)/i.test(n)&&!/^\.env\.(?:example|sample|template)$/i.test(n))throw Error('Local environment file detected; verify a clean copy instead of loading existing configuration');
    }
  }
}
function frontendCheck(logDir){
  const front=path.join(ROOT,'frontend'),env=cleanEnv({WC_BACKEND_URL:'http://127.0.0.1:1',NEXT_TELEMETRY_DISABLED:'1'});
  command(logDir,'npm-ci','npm.cmd ci --prefer-offline --no-audit --no-fund','npm',['ci','--prefer-offline','--no-audit','--no-fund'],front,env);
  console.log('PASS | Frontend dependencies installed from lockfile');
  command(logDir,'next-build','npm.cmd run build','npm',['run','build'],front,env);
  console.log('PASS | Next.js production build and TypeScript');
  let passed=0;
  for(const name of tests){
    const output=logged(logDir,name,process.execPath,['-e','globalThis.fetch=()=>Promise.reject(new Error("Real network disabled"));require(process.argv[1]);',path.join(ROOT,'tests',name)],ROOT,cleanEnv());
    const matches=[...output.matchAll(/(\d+)\s*\/\s*(\d+)\s+PASS/g)];
    ensure(matches.length&&Number(matches.at(-1)[1])===Number(matches.at(-1)[2]),'Contract summary missing or incomplete: '+name);
    console.log('PASS | '+name+' ('+matches.at(-1)[1]+'/'+matches.at(-1)[2]+')');passed++;
  }
  ensure(passed===tests.length,'Missing frontend contract suites');
}
function backendCheck(logDir){
  let record=null;
  const c={admin:hex(),app:hex(),migrator:hex()};let failure=null;
  try{
    const db=dbCreate(c,{onCreated:r=>{record=r;}});
    console.log('PASS | Disposable PostgreSQL 17, separate credentials, restricted roles, random local port');
    const output=command(logDir,'maven-test','mvnw.cmd -B test','bash',['./mvnw','-B','test'],path.join(ROOT,'backend'),backendEnv(c,db.port));
    const matches=[...output.matchAll(/Tests run:\s*(\d+),\s*Failures:\s*(\d+),\s*Errors:\s*(\d+),\s*Skipped:\s*(\d+)/g)];
    const m=matches.at(-1);
    ensure(m&&Number(m[1])>=150&&Number(m[2])===0&&Number(m[3])===0&&Number(m[4])===0,'Backend test count or outcomes do not match the verified baseline');
    ensure(dbQuery(db.id,'SELECT count(*) FROM wc.flyway_schema_history WHERE success AND version IN (\'1\',\'2\',\'3\',\'4\',\'5\',\'6\',\'7\')')==='7','Missing V1-V7 migrations in disposable test database');
    console.log('PASS | Backend Maven tests: '+m[1]+'; failures 0; errors 0; skipped 0');
    console.log('PASS | Migrations V1-V7 applied in disposable database');
  }catch(e){failure=e;}
  finally{
    if(record){
      try{dbRemove(record);console.log('PASS | Disposable test container and anonymous volume removed');}
      catch(e){console.error('PENDING | Disposable resource cleanup not confirmed; original database not touched.');failure ||= e;}
    }
  }
  if(failure)throw failure;
}

function portAvailable(port){
  return new Promise(resolve=>{
    const server=net.createServer();
    server.once('error',()=>resolve(false));
    server.listen(port,'127.0.0.1',()=>server.close(()=>resolve(true)));
  });
}
async function readyHttp(uri,children,seconds=100,validate=()=>true){
  for(let i=0;i<seconds;i++){
    ensure(children.every(p=>p.exitCode===null&&p.signalCode===null&&!p.startError),'A process owned by the demo stopped unexpectedly');
    try{
      const r=await fetch(uri,{signal:AbortSignal.timeout(1200),redirect:'manual'});
      if(r.ok&&await validate(r))return;
    }catch{}
    await new Promise(resolve=>setTimeout(resolve,1000));
  }
  throw Error('Local demo did not become ready');
}
function startChild(logDir,name,exe,args,cwd,env){
  const fd=fs.openSync(path.join(logDir,name+'.log'),'wx');
  let p;
  try{p=spawn(exe,args,{cwd,env,windowsHide:true,stdio:['ignore',fd,fd]});}
  finally{fs.closeSync(fd);}
  p.on('error',e=>{p.startError=e;});
  return p;
}
async function stopChild(p){
  if(!p||p.exitCode!==null||p.signalCode!==null||p.startError)return;
  await new Promise(resolve=>{
    const timeout=setTimeout(()=>{if(p.exitCode===null&&p.signalCode===null)p.kill('SIGKILL');resolve();},5000);
    p.once('exit',()=>{clearTimeout(timeout);resolve();});p.kill();
  });
}
async function demo(logDir){
  const front=13010,back=18085;
  ensure(await portAvailable(front)&&await portAvailable(back),'Demo ports 13010/18085 must be free. No existing process will be stopped.');
  const c={admin:hex(),app:hex(),migrator:hex()},children=[];let record,finish=null;
  const done=new Promise(resolve=>{finish=resolve;});
  const signal=()=>finish('stop');
  process.on('SIGINT',signal);process.on('SIGTERM',signal);
  let failure;
  try{
    const db=dbCreate(c,{onCreated:r=>{record=r;}});
    console.log('PASS | Disposable demo database: '+db.name);
    const source=path.join(ROOT,'backend'),frontDir=path.join(ROOT,'frontend');
    const env=backendEnv(c,db.port);
    const frontEnv=cleanEnv({WC_BACKEND_URL:'http://127.0.0.1:'+back,NEXT_TELEMETRY_DISABLED:'1'});
    command(logDir,'demo-maven-package','mvnw.cmd -B -DskipTests package','bash',['./mvnw','-B','-DskipTests','package'],source,env);
    command(logDir,'demo-npm-ci','npm.cmd ci --prefer-offline --no-audit --no-fund','npm',['ci','--prefer-offline','--no-audit','--no-fund'],frontDir,frontEnv);
    command(logDir,'demo-next-build','npm.cmd run build','npm',['run','build'],frontDir,frontEnv);
    ensure(await portAvailable(front)&&await portAvailable(back),'Demo port became occupied; no existing process will be stopped.');
    const jars=fs.readdirSync(path.join(source,'target')).filter(n=>n.endsWith('.jar')&&!/-sources\.jar$|-javadoc\.jar$/.test(n));
    ensure(jars.length===1,'Exactly one application jar expected');
    const password=hex();
    const backend=startChild(logDir,'demo-backend','java',['-jar',path.join(source,'target',jars[0]),'--server.address=127.0.0.1','--server.port='+back],source,{...env,WC_BOOTSTRAP_ENABLED:'true',WC_BOOTSTRAP_LOGIN:'demo',WC_BOOTSTRAP_NOME:'Comandante Demo',WC_BOOTSTRAP_PASSWORD:password});
    children.push(backend);
    await readyHttp('http://127.0.0.1:'+back+'/actuator/health',children,120,async r=>(await r.json()).status==='UP'&&dbQuery(db.id,"SELECT count(*) FROM wc.usuarios WHERE login='demo' AND perfil='COMANDANTE' AND ativo")==='1');
    const frontend=startChild(logDir,'demo-frontend',process.execPath,[path.join(frontDir,'node_modules','next','dist','bin','next'),'start','--hostname','127.0.0.1','--port',String(front)],frontDir,frontEnv);children.push(frontend);
    await readyHttp('http://127.0.0.1:'+front,children,60);
    console.log('PASS | Fresh demo running at http://localhost:'+front);
    console.log('Disposable demo login: demo');
    console.log('Temporary demo password (valid only for this disposable database): '+password);
    console.log('Use fictional data only. Ctrl+C stops the demo and deletes its disposable database.');
    const stopped=await Promise.race([done,...children.map(p=>new Promise(resolve=>p.once('exit',()=>resolve('child exited'))))]);
    if(stopped!=='stop')throw Error('A demo process exited unexpectedly');
  }catch(e){failure=e;}
  finally{
    for(const p of children.reverse())await stopChild(p);
    if(record){try{dbRemove(record);console.log('PASS | Only the disposable demo container and volume removed');}catch(e){failure ||= e;console.error('PENDING | Demo cleanup not confirmed. No original container removed.');}}
    process.removeListener('SIGINT',signal);process.removeListener('SIGTERM',signal);
  }
  if(failure)throw failure;
}

function selfTest(){
  let n=0;const test=(label,fn)=>{fn();n++;console.log('PASS | '+label);};
  const c={admin:'a'.repeat(64),app:'b'.repeat(64),migrator:'c'.repeat(64)}, token='d'.repeat(24), id='e'.repeat(64);
  test('Roles constrained, distinct secrets required',()=>{assert(dbSql(c).includes('NOSUPERUSER NOCREATEDB NOCREATEROLE'));assert.throws(()=>dbSql({...c,app:c.admin}));});
  test('Remote Docker endpoints refused',()=>{assert(localEndpoint('npipe:////./pipe/docker_engine'));assert(localEndpoint('unix:///var/run/docker.sock'));assert(!localEndpoint('tcp://remote:2375'));assert(!localEndpoint('ssh://remote'));});
  test('Original port refused',()=>assert.throws(()=>backendEnv(c,5544)));
  test('Both connection URLs forced to disposable port',()=>{const e=backendEnv(c,15544);assert(e.SPRING_DATASOURCE_URL.includes(':15544/'));assert.equal(e.SPRING_FLYWAY_URL,e.SPRING_DATASOURCE_URL);assert.equal(e.WC_BOOTSTRAP_ENABLED,'false');});
  test('Unknown container identity refused',()=>assert.throws(()=>dbRemove({id,token,name:'wilson-comando-db-1'},()=>{throw Error('unexpected');})));
  const calls=[];
  const runner=(args,stage,opts={})=>{
    calls.push(args);
    if(args[0]==='context')return 'npipe:////./pipe/docker_engine';
    if(args[0]==='run'){assert(args.includes('127.0.0.1::5432'));assert(!args.includes(c.admin));assert.equal(opts.env.POSTGRES_PASSWORD,c.admin);return id;}
    if(args[0]==='inspect')return '/'+newName(token)+'|'+IMAGE+'|'+token;
    if(args[0]==='port')return '127.0.0.1:15544';
    if(args.includes('SELECT count(*) FROM pg_tables WHERE schemaname=\'wc\''))return '0';
    if(args.some(x=>x.includes('pg_get_userbyid(datdba)')))return 'wc_admin|wc_migrator|t|f|t|f';
    if(args[0]==='exec'&&args.includes('-i'))assert(opts.input.includes('CREATE SCHEMA wc'));
    return '';
  };
  test('Disposable container provisioned and removed by exact owned ID',()=>{const d=dbCreate(c,{token,run:runner,delay:()=>{}});assert.equal(d.port,15544);dbRemove(d,runner);assert.deepEqual(calls.at(-1),['rm','-f','-v',id]);});
  test('Mismatched label prevents cleanup',()=>assert.throws(()=>dbRemove({id,token,name:newName(token)},()=>'/unknown')));
  console.log(n+'/'+n+' PASS - local command contracts (no Docker access)');
}
if(require.main===module){
  (async()=>{
    const args=process.argv.slice(2);
    if(args.length===1&&args[0]==='--self-test'){selfTest();return;}
    ensure(!args.length||(args.length===1&&['--frontend-only','--demo'].includes(args[0])),'Usage: node scripts/verify-local.cjs [--frontend-only | --demo | --self-test]');
    requireCleanSource();
    const logDir=logs();
    if(args[0]==='--demo'){await demo(logDir);return;}
    frontendCheck(logDir);
    if(!args.length)backendCheck(logDir);
    console.log(args.length?'PUBLIC FRONTEND VERIFICATION PASSED':'PUBLIC SOURCE VERIFICATION PASSED');
  })().catch(e=>{console.error('FAIL | '+e.message);process.exitCode=1;});
}
