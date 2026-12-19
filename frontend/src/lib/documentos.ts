import { DOC_MAX_BYTES, DOC_TOTAL_BYTES, DOC_MAX_COUNT, docCategory, docId, docFilename, docFormat, docText, type Doc, type DocCategory } from './documentos-contract';
const endpoint='/api/v1/documentos';
const base={cache:'no-store' as const,credentials:'same-origin' as const};
export class DocError extends Error {constructor(readonly status:number,message:string){super(message);}}
async function request(url:string,init:RequestInit={}) {
  let response:Response;
  try{response=await fetch(url,{...base,...init});}
  catch(e){if(e instanceof Error&&e.name==='AbortError')throw e;throw new DocError(503,'Não foi possível confirmar a operação. Atualize a lista.');}
  if(!response.ok){let msg=response.status===401?'Sua sessão expirou. Entre novamente.':'Não foi possível concluir a operação.';
    try {const data=await response.json();if(typeof data.message==='string')msg=data.message;}catch{}
    throw new DocError(response.status,msg);
  }
  return response;
}
async function csrf(){
  const c=await (await request('/api/v1/auth/csrf')).json();
  if(c.headerName!=='X-CSRF-TOKEN'||typeof c.token!=='string'||!c.token)throw new DocError(502,'Token de segurança indisponível.');
  return c.token as string;
}
function validDoc(value:unknown):value is Doc{
  if(!value||typeof value!=='object')return false;
  const d=value as Doc;
  return typeof d.id==='string'&&docId(d.id)&&typeof d.titulo==='string'&&docText(d.titulo,160)&&docCategory(d.categoria)&&typeof d.nomeArquivo==='string'&&docFilename(d.nomeArquivo)&&docFormat(d.nomeArquivo)===d.formato&&Number.isInteger(d.tamanho)&&d.tamanho>0&&d.tamanho<=DOC_MAX_BYTES&&typeof d.criadoEm==='string'&&Number.isFinite(Date.parse(d.criadoEm));
}
export async function listDocs(signal?:AbortSignal){
  const d=await(await request(endpoint,{signal})).json();
  if(!Array.isArray(d.documentos)||d.documentos.length>DOC_MAX_COUNT||!d.documentos.every(validDoc)||d.limiteBytes!==DOC_TOTAL_BYTES||d.limiteArquivos!==DOC_MAX_COUNT)throw new DocError(502,'Resposta inválida do servidor.');
  return d.documentos as Doc[];
}
export async function uploadDoc(file:File,titulo:string,categoria:DocCategory){
  const r=await request(endpoint,{method:'POST',headers:{'Content-Type':'application/octet-stream','X-CSRF-TOKEN':await csrf(),'X-WC-Title':encodeURIComponent(titulo.trim()),'X-WC-Filename':encodeURIComponent(file.name),'X-WC-Category':categoria},body:file});
  const data=await r.json();if(!validDoc(data))throw new DocError(502,'Cadastro não confirmado. Atualize a lista.');
  return data;
}
export async function removeDoc(id:string){await request(endpoint+'/'+encodeURIComponent(id),{method:'DELETE',headers:{'X-CSRF-TOKEN':await csrf()}});}
export async function downloadDoc(doc:Doc){
  const r=await request(endpoint+'/'+encodeURIComponent(doc.id));
  const blob=await r.blob();
  if(blob.size!==doc.tamanho)throw new DocError(502,'Tamanho do arquivo não conferido.');
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=doc.nomeArquivo;document.body.appendChild(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
