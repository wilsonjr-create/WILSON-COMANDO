import { business, Rule, type Module, type Db } from './business';
import { requireCommander } from './auth-core';
import { cloudPort, database, transaction } from './auth-port';
import { config } from './config';

const headers={'Cache-Control':'private, no-store, max-age=0','Vary':'Cookie','X-Content-Type-Options':'nosniff'};
const json=(status:number,data:unknown)=>Response.json(data,{status,headers});
export async function body(request:Request) {
  if(!request.body) return {};
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||'')) throw new Rule(415,'Formato inválido.');
  const max=384*1024;
  if(Number(request.headers.get('content-length')||0)>max) throw new Rule(413,'Solicitação muito grande.');
  const reader=request.body.getReader(),chunks:Uint8Array[]=[];let size=0;
  try { for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw new Rule(413,'Solicitação muito grande.');}chunks.push(value);} }
  finally {reader.releaseLock();}
  try {const parsed:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error();return parsed as Record<string,unknown>;}
  catch {throw new Rule(400,'JSON inválido.');}
}
export function route(module:Module) {
  return async (request:Request,context?:{params:Promise<{path?:string[]}>}) => {
    try {
      const write=request.method!=='GET';
      const profile=await requireCommander(request,cloudPort,config().auth,write);
      if(profile instanceof Response)return profile;
      const q:Record<string,unknown>=Object.create(null);
      for(const [k,v] of new URL(request.url).searchParams){if(Object.hasOwn(q,k))throw new Rule(400,'Parâmetro repetido.');q[k]=v;}
      const path=(await context?.params)?.path??[];
      const b=write?await body(request):{};
      const execute=(db:Db)=>business(db,module,request.method,path,q,b,profile.login);
      const result=write?await transaction(async tx=>{await tx.query("SELECT set_config('wc.audit_actor',$1,true)",[profile.login]);return execute(tx);}):await execute(database());
      return json(request.method==='POST'&&((module==='pautas'&&path.length===1)||path.length===0)?201:200,result);
    } catch(e) {
      if(e instanceof Rule)return json(e.status,{detail:e.message,message:e.message});
      const code=(e as {code?:string})?.code;
      if(['23505','23514','23503','40001','40P01','23P01'].includes(code||''))return json(409,{detail:'Conflito no registro. Atualize antes de repetir.'});
      return json(503,{message:'Servidor indisponível. Atualize antes de repetir.'});
    }
  };
}
