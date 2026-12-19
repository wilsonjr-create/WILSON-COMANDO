export const DOC_MAX_BYTES = 3 * 1024 * 1024;
export const DOC_TOTAL_BYTES = 64 * 1024 * 1024;
export const DOC_MAX_COUNT = 200;
export const DOC_CATEGORIES = {
  ADMINISTRATIVO:'Administrativo', PEDAGOGICO:'Pedagógico', ATAS:'Atas e reuniões',
  NORMAS:'Normas e orientações', OUTROS:'Outros',
} as const;
export type DocCategory = keyof typeof DOC_CATEGORIES;
export type DocFormat = 'pdf'|'docx'|'xlsx';
export type Doc = {id:string;titulo:string;categoria:DocCategory;nomeArquivo:string;formato:DocFormat;tamanho:number;criadoEm:string};
export const docFormat = (name:string) => /\.(pdf|docx|xlsx)$/i.exec(name)?.[1].toLowerCase() as DocFormat|undefined;
export const docCategory = (s:unknown):s is DocCategory => typeof s==='string' && Object.hasOwn(DOC_CATEGORIES,s);
export const docId = (s:string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
export const docText = (s:string,max:number) => s.length>0 && s.length<=max && s.trim()===s && !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(s);
export const docFilename = (s:string) => docText(s,180) && !/[\\/:*?"<>|]/.test(s) && !!docFormat(s);
export function sizeLabel(bytes:number) {
  return bytes>=1048576?(bytes/1048576).toLocaleString('pt-BR',{maximumFractionDigits:1})+' MB':Math.ceil(bytes/1024)+' KB';
}
