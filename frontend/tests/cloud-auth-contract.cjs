const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const ts = require('typescript');
const filename = path.join(__dirname,'../src/server/cloud/auth-core.ts');
const out = ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const mod={exports:{}};
new Function('exports','module','require',out)(mod.exports,mod,require);
const {authHandler,requireCommander,sessionHash} = mod.exports;
const origin='https://cloud.example.test';
const user={id:'00000000-0000-4000-8000-000000000001',login:'comandante',nome:'Comandante',perfil:'COMANDANTE',email:'private@example.test',ativo:true};
let p, state;
function reset(){
  state={sessions:new Map(),audit:[],attempt:0,verify:0,active:true,kind:'ok',uid:user.id};
  p={
    reserveAttempt: async()=>Math.min(++state.attempt,7),
    profileByLogin:async(login)=>login===user.login?{...user,ativo:state.active}:null,
    verify:async()=>{state.verify++;return {kind:state.kind,id:state.uid};},
    openSession:async(id,hash,old)=>{if(old)state.sessions.delete(old);state.sessions.set(hash,id);state.audit.push('LOGIN_SUCESSO');return user;},
    session:async(hash)=>state.sessions.has(hash)&&state.active?user:null,
    closeSession:async(hash)=>{if(!state.sessions.delete(hash))return false;state.audit.push('LOGOUT');return true;},
    audit:async(type)=>state.audit.push(type),
  };
}
const handler=(req,action)=>authHandler(p,{origin,secure:true})(req,action);
const get=(action,cookie='',headers={})=>handler(new Request(origin+'/api/v1/auth/'+action,{headers:{cookie,...headers}}),action);
function post(action,cookie,csrf,body='username=comandante&password=fictional-password',headers={}){
  return handler(new Request(origin+'/api/v1/auth/'+action,{method:'POST',headers:{origin,cookie,'x-csrf-token':csrf,'content-type':'application/x-www-form-urlencoded',...headers},body}),action);
}
const value=(res,name)=>res.headers.getSetCookie().find(s=>s.startsWith(name+'='))?.split(';')[0].slice(name.length+1);
async function csrf(){const r=await get('csrf');const data=await r.json();assert.equal(data.headerName,'X-CSRF-TOKEN');assert.match(data.token,/^[a-f0-9]{64}$/);assert.equal(value(r,'WCCSRF'),data.token);assert.match(r.headers.get('set-cookie'),/HttpOnly/);assert.match(r.headers.get('set-cookie'),/Secure/);assert.match(r.headers.get('set-cookie'),/SameSite=Strict/);return data.token;}
async function login(token){const r=await post('login','WCCSRF='+token,token);assert.equal(r.status,204);return {session:value(r,'WCSESSION'),csrf:value(r,'WCCSRF'),r};}
let count=0;
async function test(name,fn){reset();await fn();count++;console.log('PASS | '+name);}
(async()=>{
await test('Anonymous session denied',async()=>assert.equal((await get('me')).status,401));
await test('CSRF generation, secure cookies and no-cache',async()=>{await csrf();assert.match((await get('csrf')).headers.get('cache-control'),/no-store/);});
await test('Cross-site CSRF request denied',async()=>assert.equal((await get('csrf','',{'sec-fetch-site':'cross-site'})).status,403));
await test('Foreign origin rejected before verification',async()=>{const t=await csrf();assert.equal((await post('login','WCCSRF='+t,t,undefined,{origin:'https://evil.example'})).status,403);assert.equal(state.verify,0);});
await test('Missing Origin rejected',async()=>{const t=await csrf();const r=await post('login','WCCSRF='+t,t,undefined,{origin:''});assert.equal(r.status,403);});
await test('Invalid CSRF denied',async()=>{const t=await csrf();assert.equal((await post('login','WCCSRF='+t,'a'.repeat(64))).status,403);assert.equal(state.verify,0);});
await test('Duplicated CSRF cookie denied',async()=>{const t=await csrf();assert.equal((await post('login','WCCSRF='+t+'; WCCSRF='+t,t)).status,403);});
await test('Malformed form denied',async()=>{const t=await csrf();assert.equal((await post('login','WCCSRF='+t,t,'username=comandante&password=x&extra=y')).status,400);});
await test('Oversized streaming form denied',async()=>{const t=await csrf();assert.equal((await post('login','WCCSRF='+t,t,'username=comandante&password='+'x'.repeat(5000))).status,413);});
await test('Wrong content type denied',async()=>{const t=await csrf();assert.equal((await post('login','WCCSRF='+t,t,'{}',{'content-type':'application/json'})).status,415);});
await test('Invalid password audited without identity',async()=>{const t=await csrf();state.kind='invalid';assert.equal((await post('login','WCCSRF='+t,t)).status,401);assert.deepEqual(state.audit,['LOGIN_FALHA']);});
await test('Unknown user audited and not sent to provider',async()=>{const t=await csrf();assert.equal((await post('login','WCCSRF='+t,t,'username=unknown&password=x')).status,401);assert.equal(state.verify,0);assert.deepEqual(state.audit,['LOGIN_FALHA']);});
await test('Disabled user denied',async()=>{const t=await csrf();state.active=false;assert.equal((await post('login','WCCSRF='+t,t)).status,401);assert.equal(state.verify,0);});
await test('Supabase UUID mismatch denied',async()=>{const t=await csrf();state.uid='other';assert.equal((await post('login','WCCSRF='+t,t)).status,401);assert.equal(state.sessions.size,0);});
await test('Distributed throttle contract, limited audit once',async()=>{const t=await csrf();state.kind='invalid';for(let i=0;i<5;i++)assert.equal((await post('login','WCCSRF='+t,t)).status,401);for(let i=0;i<3;i++){const r=await post('login','WCCSRF='+t,t);assert.equal(r.status,429);assert.equal(r.headers.get('retry-after'),'60');}assert.equal(state.verify,5);assert.equal(state.audit.filter(x=>x==='LOGIN_LIMITADO').length,1);});
await test('Provider unavailable fails closed',async()=>{const t=await csrf();state.kind='unavailable';assert.equal((await post('login','WCCSRF='+t,t)).status,503);assert.equal(state.sessions.size,0);});
await test('Provider rate limit propagated',async()=>{const t=await csrf();state.kind='limited';assert.equal((await post('login','WCCSRF='+t,t)).status,429);});
await test('Login rotates CSRF, stores hash only, profile omits UUID/email',async()=>{const t=await csrf(),a=await login(t);assert.notEqual(a.csrf,t);assert.match(a.session,/^[a-f0-9]{64}$/);assert.equal(state.sessions.has(a.session),false);assert.equal(state.sessions.has(createHash('sha256').update(a.session).digest('hex')),true);assert.deepEqual(await (await get('me','WCSESSION='+a.session)).json(),{login:user.login,nome:user.nome,perfil:user.perfil});assert.match(a.r.headers.get('set-cookie'),/Max-Age=1800/);});
await test('Login rotates previous session',async()=>{const t=await csrf(),a=await login(t);const r=await post('login','WCSESSION='+a.session+'; WCCSRF='+a.csrf,a.csrf);assert.equal(r.status,204);assert.notEqual(value(r,'WCSESSION'),a.session);assert.equal((await get('me','WCSESSION='+a.session)).status,401);});
await test('Logout invalidates previous session and clears cookies',async()=>{const t=await csrf(),a=await login(t);const r=await post('logout','WCSESSION='+a.session+'; WCCSRF='+a.csrf,a.csrf,'');assert.equal(r.status,204);assert.match(r.headers.get('set-cookie'),/Max-Age=0/);assert.equal((await get('me','WCSESSION='+a.session)).status,401);assert.deepEqual(state.audit,['LOGIN_SUCESSO','LOGOUT']);});
await test('Old login CSRF cannot log out fresh session',async()=>{const t=await csrf(),a=await login(t);assert.equal((await post('logout','WCSESSION='+a.session+'; WCCSRF='+a.csrf,t,'')).status,403);});
await test('Deactivated profile blocks valid session',async()=>{const t=await csrf(),a=await login(t);state.active=false;assert.equal((await get('me','WCSESSION='+a.session)).status,401);});
await test('Duplicate session cookie rejected',async()=>{const t=await csrf(),a=await login(t);assert.equal((await get('me','WCSESSION='+a.session+'; WCSESSION='+a.session)).status,401);});
await test('Protected write requires CSRF and valid session',async()=>{const t=await csrf(),a=await login(t);const make=(csrf)=>new Request(origin+'/api/v1/eventos',{method:'POST',headers:{origin,cookie:'WCSESSION='+a.session+'; WCCSRF='+a.csrf,'x-csrf-token':csrf}});assert.equal((await requireCommander(make(t),p,{origin,secure:true},true)).status,403);assert.equal((await requireCommander(make(a.csrf),p,{origin,secure:true},true)).login,user.login);});
await test('Database failures stay generic',async()=>{p.session=async()=>{throw new Error('private data');};const r=await get('me','WCSESSION='+'a'.repeat(64));assert.equal(r.status,503);assert.doesNotMatch(await r.text(),/private data/);});
await test('Unknown action and mismatched method rejected',async()=>{assert.equal((await get('constructor')).status,404);assert.equal((await get('login')).status,405);});
console.log(count+'/'+count+' PASS | Auth contract (simulated dependencies)');
})().catch(e=>{console.error(e);process.exitCode=1;});
