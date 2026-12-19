import { createHash } from 'node:crypto';
import { DOC_MAX_BYTES, DOC_TOTAL_BYTES, DOC_MAX_COUNT, docFormat, docFilename, docText, docCategory, docId, type DocFormat } from '../../lib/documentos-contract';
import { Rule, type Db } from './business';
import { requireCommander, type AuthPort, type AuthConfig } from './auth-core';

const fail = (status:number,msg:string):never => {throw new Rule(status,msg);};
const invalidFile = ():never => fail(400,'Arquivo incompatível. Use PDF, Word (.docx) ou Excel (.xlsx) sem macros.');
const headers={'Cache-Control':'private, no-store, max-age=0','Vary':'Cookie','X-Content-Type-Options':'nosniff'};
const json=(status:number,data:unknown)=>Response.json(data,{status,headers});
const fields='id,titulo,categoria,nome_arquivo AS "nomeArquivo",formato,tamanho,criado_em AS "criadoEm"';

// Bounded ZIP central-directory inspection only. Never decompress or execute uploaded files.
function officeArchive(buf:Buffer,format:DocFormat) {
  if(buf.length<22||buf.readUInt32LE(0)!==0x04034b50) invalidFile();
  let end=-1;
  for(let i=buf.length-22;i>=Math.max(0,buf.length-65557);i--) {
    if(buf.readUInt32LE(i)===0x06054b50&&i+22+buf.readUInt16LE(i+20)===buf.length){end=i;break;}
  }
  if(end<0||buf.readUInt16LE(end+4)!==0||buf.readUInt16LE(end+6)!==0) invalidFile();
  const count=buf.readUInt16LE(end+10),offset=buf.readUInt32LE(end+16),length=buf.readUInt32LE(end+12);
  if(count===0||count>2048||buf.readUInt16LE(end+8)!==count||offset+length!==end) invalidFile();
  const names=new Set<string>();let expanded=0,p=offset;
  for(let n=0;n<count;n++) {
    if(p+46>end||buf.readUInt32LE(p)!==0x02014b50) invalidFile();
    const flags=buf.readUInt16LE(p+8),method=buf.readUInt16LE(p+10),compressed=buf.readUInt32LE(p+20),size=buf.readUInt32LE(p+24),
      nameLength=buf.readUInt16LE(p+28),extra=buf.readUInt16LE(p+30),comment=buf.readUInt16LE(p+32),local=buf.readUInt32LE(p+42);
    if(!nameLength||p+46+nameLength+extra+comment>end||(flags&1)!==0||![0,8].includes(method)||local+30>offset||buf.readUInt32LE(local)!==0x04034b50) invalidFile();
    const name=buf.subarray(p+46,p+46+nameLength).toString('utf8');
    const localNameLength=buf.readUInt16LE(local+26),localExtra=buf.readUInt16LE(local+28);
    if(local+30+localNameLength+localExtra+compressed>offset||buf.subarray(local+30,local+30+localNameLength).toString('utf8')!==name||
      names.has(name)||name.startsWith('/')||/[\\\x00-\x1f]/.test(name)||name.split('/').includes('..')||/vbaproject|activex|embeddings\//i.test(name)) invalidFile();
    names.add(name);expanded+=size;if(expanded>64*1024*1024)invalidFile();
    p+=46+nameLength+extra+comment;
  }
  if(p!==end||!names.has('[Content_Types].xml')||!names.has(format==='docx'?'word/document.xml':'xl/workbook.xml'))invalidFile();
}
export function validateFile(name:string,buf:Buffer) {
  if(!docFilename(name)) fail(400,'Nome ou extensão inválidos.');
  if(!buf.length||buf.length>DOC_MAX_BYTES) fail(413,'O arquivo deve ter até 3 MB.');
  const format=docFormat(name)!;
  if(format==='pdf') {
    if(!/^%PDF-[12]\.\d/.test(buf.subarray(0,8).toString('ascii'))||!buf.subarray(-2048).includes(Buffer.from('%%EOF'))) invalidFile();
  }else officeArchive(buf,format);
  return format;
}
function headerText(request:Request,key:string,max:number) {
  try {const s=decodeURIComponent(request.headers.get(key)||'');if(docText(s,max))return s;} catch {}
  return fail(400,'Título ou nome do arquivo inválido.');
}
async function uploadBytes(request:Request) {
  if(request.headers.get('content-type')!=='application/octet-stream')fail(415,'Formato de envio inválido.');
  if(!request.body||Number(request.headers.get('content-length')||0)>DOC_MAX_BYTES)fail(413,'O arquivo deve ter até 3 MB.');
  const reader=request.body!.getReader(),chunks:Uint8Array[]=[];let size=0;
  try {for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>DOC_MAX_BYTES){await reader.cancel();fail(413,'O arquivo deve ter até 3 MB.');}chunks.push(value);}}
  finally {reader.releaseLock();}
  return Buffer.concat(chunks);
}
export type DocDeps={auth:AuthPort;config:()=>AuthConfig;db:()=>Db;transaction:<T>(fn:(db:Db)=>Promise<T>)=>Promise<T>};
export function documentosRoute(deps:DocDeps) {
  return async (request:Request,context?:{params:Promise<{path?:string[]}>})=>{
    try {
      const write=request.method!=='GET';
      const profile=await requireCommander(request,deps.auth,deps.config(),write);
      if(profile instanceof Response)return profile;
      const path=(await context?.params)?.path??[];
      if(new URL(request.url).search)fail(400,'Parâmetros inválidos.');
      if(request.method==='GET'&&path.length===0){
        const r=await deps.db().query('SELECT '+fields+' FROM wc.documentos ORDER BY criado_em DESC,id DESC LIMIT 200');
        return json(200,{documentos:r.rows,limiteBytes:DOC_TOTAL_BYTES,limiteArquivos:DOC_MAX_COUNT});
      }
      if(request.method==='POST'&&path.length===0){
        const titulo=headerText(request,'x-wc-title',160),nome=headerText(request,'x-wc-filename',180);
        const categoria=request.headers.get('x-wc-category');if(!docCategory(categoria))fail(400,'Categoria inválida.');
        const bytes=await uploadBytes(request),formato=validateFile(nome,bytes),sha=createHash('sha256').update(bytes).digest('hex');
        const r=await deps.transaction(async db=>{
          await db.query("SELECT set_config('wc.audit_actor',$1,true)",[profile.login]);
          return db.query('INSERT INTO wc.documentos(titulo,categoria,nome_arquivo,formato,conteudo,sha256) VALUES($1,$2,$3,$4,$5,$6) RETURNING '+fields,[titulo,categoria,nome,formato,bytes,sha]);
        });
        return json(201,r.rows[0]);
      }
      if(path.length!==1||!docId(path[0]))fail(404,'Documento não encontrado.');
      const id=path[0];
      if(request.method==='GET'){
        const r=await deps.db().query('SELECT nome_arquivo,formato,conteudo,sha256 FROM wc.documentos WHERE id=$1',[id]);
        if(!r.rows[0])fail(404,'Documento não encontrado.');
        const row=r.rows[0],bytes=Buffer.from(row.conteudo as Uint8Array);
        if(createHash('sha256').update(bytes).digest('hex')!==row.sha256)fail(503,'Integridade do arquivo não confirmada.');
        const name=String(row.nome_arquivo),format=String(row.formato);
        const encoded=encodeURIComponent(name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16));
        return new Response(new Uint8Array(bytes),{headers:{...headers,'Content-Type':'application/octet-stream','Content-Length':String(bytes.length),
          'Content-Disposition':`attachment; filename="documento.${format}"; filename*=UTF-8''${encoded}`,'Content-Security-Policy':"default-src 'none'; sandbox"}});
      }
      if(request.method==='DELETE'){
        if(request.body)fail(400,'Solicitação inválida.');
        const r=await deps.transaction(async db=>{
          await db.query("SELECT set_config('wc.audit_actor',$1,true)",[profile.login]);
          return db.query('DELETE FROM wc.documentos WHERE id=$1 RETURNING id',[id]);
        });
        if(!r.rows.length)fail(404,'Documento não encontrado.');
        return new Response(null,{status:204,headers});
      }
      return json(405,{message:'Operação não permitida.'});
    }catch(e){
      if(e instanceof Rule)return json(e.status,{message:e.message});
      if((e as {code?:string})?.code==='23514')return json(409,{message:'Limite de documentos atingido ou arquivo inválido.'});
      return json(503,{message:'Não foi possível confirmar a operação. Atualize a lista antes de tentar novamente.'});
    }
  };
}
