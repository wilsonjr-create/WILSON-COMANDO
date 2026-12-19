'use client';
import { useEffect,useMemo,useState,type FormEvent } from 'react';
import Icon from './Icon';
import { DOC_CATEGORIES,DOC_MAX_BYTES,DOC_MAX_COUNT,DOC_TOTAL_BYTES,docFilename,docText,sizeLabel,type Doc,type DocCategory } from '../lib/documentos-contract';
import { DocError,listDocs,uploadDoc,removeDoc,downloadDoc } from '../lib/documentos';
import './documentos.css';

type Props={onSessionExpired:()=>void;onBusyChange:(busy:boolean)=>void;onDirtyChange:(dirty:boolean)=>void};
const dateFormat=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeZone:'America/Sao_Paulo'});
const normalized=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
export default function DocumentosModule({onSessionExpired,onBusyChange,onDirtyChange}:Props){
  const [docs,setDocs]=useState<Doc[]|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [revision,setRevision]=useState(0),[busy,setBusy]=useState(false),[show,setShow]=useState(false);
  const [title,setTitle]=useState(''),[category,setCategory]=useState<DocCategory>('ADMINISTRATIVO'),[file,setFile]=useState<File|null>(null);
  const [search,setSearch]=useState(''),[filter,setFilter]=useState<DocCategory|''>('');
  const used=(docs??[]).reduce((value,doc)=>value+doc.tamanho,0),atLimit=!!docs&&(docs.length>=DOC_MAX_COUNT||used>=DOC_TOTAL_BYTES);
  useEffect(()=>{onDirtyChange(show&&!!(file||title));return()=>onDirtyChange(false);},[show,file,title,onDirtyChange]);
  useEffect(()=>{onBusyChange(busy);return()=>onBusyChange(false);},[busy,onBusyChange]);
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setError('');
    listDocs(controller.signal).then(items=>{if(!controller.signal.aborted)setDocs(items);}).catch(e=>{
      if(controller.signal.aborted)return;
      setDocs(null);if(e instanceof DocError&&e.status===401)onSessionExpired();else setError(e instanceof Error?e.message:'Documentos indisponíveis.');
    }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[revision,onSessionExpired]);
  const filtered=useMemo(()=>{const q=normalized(search.trim());return (docs??[]).filter(d=>(!filter||filter===d.categoria)&&(!q||normalized(d.titulo+' '+d.nomeArquivo).includes(q)));},[docs,search,filter]);
  function resetForm(){setShow(false);setFile(null);setTitle('');setCategory('ADMINISTRATIVO');}
  async function act(action:()=>Promise<unknown>,message:string,refresh=true){
    if(busy)return;setBusy(true);setError('');setNotice('');
    try{await action();setNotice(message);if(refresh)setRevision(r=>r+1);}
    catch(e){if(e instanceof DocError&&e.status===401)onSessionExpired();else setError(e instanceof Error?e.message:'Operação não confirmada.');}
    finally{setBusy(false);}
  }
  async function submit(e:FormEvent){
    e.preventDefault();if(!file||!docText(title.trim(),160)||!docFilename(file.name)||file.size<=0||file.size>DOC_MAX_BYTES){setError('Confira o título e selecione um PDF, DOCX ou XLSX de até 3 MB.');return;}
    if(atLimit||file.size+used>DOC_TOTAL_BYTES){setError('Limite de armazenamento atingido.');return;}
    await act(async()=>{await uploadDoc(file,title,category);resetForm();},'Documento cadastrado.');
  }
  return <div className="docs-module">
    <div className="page-heading"><div><h1>Documentos</h1><p>Organize e consulte os arquivos da unidade escolar.</p></div>
      <button type="button" className="primary" disabled={busy||loading||!docs||atLimit||show} onClick={()=>{setError('');setNotice('');setShow(true);}}><Icon name="plus"/> Novo documento</button>
    </div>
    <section className="panel docs-capacity"><div><Icon name="shield" size={24}/><span><strong>Arquivo privado da unidade</strong><small>Somente o comandante autenticado tem acesso.</small></span></div>
      <div><strong>{docs?sizeLabel(used):'—'} / 64 MB</strong><progress max={DOC_TOTAL_BYTES} value={used} aria-label="Armazenamento utilizado"/><small>{docs?.length??'—'} / 200 documentos</small></div>
    </section>
    {error&&<p className="auth-feedback error docs-feedback" role="alert">{error}</p>}
    {notice&&<p className="docs-success" role="status"><Icon name="check" size={19}/>{notice}</p>}
    {show&&<section className="panel docs-form"><h2 className="panel-title"><Icon name="file"/>Cadastrar documento</h2>
      <form onSubmit={submit}>
        <label>Título do documento<input required maxLength={160} value={title} onChange={e=>setTitle(e.target.value)} disabled={busy} placeholder="Ex.: Calendário escolar"/></label>
        <label>Categoria<select value={category} onChange={e=>setCategory(e.target.value as DocCategory)} disabled={busy}>{Object.entries(DOC_CATEGORIES).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label>
        <label className="docs-file">Arquivo<input type="file" accept=".pdf,.docx,.xlsx" required disabled={busy} onChange={e=>{const f=e.target.files?.[0]??null;setFile(f);if(f&&!title)setTitle(f.name.replace(/\.[^.]+$/,'').slice(0,160));}}/><small>PDF, Word (.docx) ou Excel (.xlsx), até 3 MB. Envie apenas arquivos confiáveis.</small></label>
        <div className="docs-actions"><button type="submit" className="primary" disabled={busy}>{busy?'Enviando...':'Salvar documento'}</button><button type="button" className="secondary" disabled={busy} onClick={resetForm}>Cancelar</button></div>
      </form>
    </section>}
    <section className="panel docs-list"><div className="docs-heading"><h2 className="panel-title"><Icon name="file"/>Arquivos cadastrados</h2><button className="secondary" type="button" disabled={loading||busy} onClick={()=>setRevision(r=>r+1)}>Atualizar lista</button></div>
      <div className="docs-filters"><label>Pesquisar<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Título ou nome do arquivo"/></label>
        <label>Categoria<select value={filter} onChange={e=>setFilter(e.target.value as DocCategory|'')}><option value="">Todas as categorias</option>{Object.entries(DOC_CATEGORIES).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label></div>
      {loading?<p className="empty" role="status">Carregando documentos...</p>:!docs?<p className="empty">Atualize a lista para consultar os arquivos.</p>:!filtered.length?<div className="docs-empty"><span><Icon name="file" size={30}/></span><strong>{docs.length?'Nenhum documento encontrado.':'Nenhum documento cadastrado.'}</strong><p>{docs.length?'Altere a pesquisa ou categoria.':'Use Novo documento para adicionar o primeiro arquivo.'}</p></div>:<ul className="docs-rows">{filtered.map(doc=><li key={doc.id}>
        <span className="docs-format">{doc.formato.toUpperCase()}</span><div className="docs-info"><strong>{doc.titulo}</strong><span>{doc.nomeArquivo}</span><small>{DOC_CATEGORIES[doc.categoria]} · {sizeLabel(doc.tamanho)} · {dateFormat.format(new Date(doc.criadoEm))}</small></div>
        <div className="docs-row-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>act(()=>downloadDoc(doc),'Download solicitado.',false)}>Baixar</button><button type="button" className="docs-delete" disabled={busy} onClick={()=>{if(window.confirm('Excluir permanentemente o documento "'+doc.titulo+'"? O arquivo não poderá ser recuperado pelo painel.'))void act(()=>removeDoc(doc.id),'Documento excluído.');}}>Excluir</button></div>
      </li>)}</ul>}
    </section>
  </div>;
}
