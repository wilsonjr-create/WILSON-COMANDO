/** Cloud business contract. SQL is fixed/parameterized; all writes run in one authenticated transaction. */
type Row = Record<string, unknown>;
export interface Db { query(sql:string, values?: unknown[]): Promise<{rows:Row[]}> }
export type Module = 'eventos'|'militares'|'escalas'|'pautas'|'pedagogico'|'auditoria'|'acessos';
export class Rule extends Error { constructor(readonly status:number, message:string){ super(message); } }
function bad(message='Parâmetros inválidos.'): never { throw new Rule(400,message); }
function clash(message='Registro alterado. Atualize antes de repetir.'): never { throw new Rule(409,message); }
function absent(): never { throw new Rule(404,'Registro não encontrado.'); }
const one = async (db:Db,sql:string,args:unknown[]=[]) => (await db.query(sql,args)).rows[0] || absent();
const run = (db:Db,sql:string,args:unknown[]=[]) => db.query(sql,args);
const keys = (b:Row, allowed:string[]) => { if(Object.keys(b).some(k=>!allowed.includes(k))) bad(); };
function str(v:unknown,max:number,required=false):string|null {
  if(v==null&&!required) return null;
  if(typeof v!=='string'||v.includes('\0')||v.length>max) bad('Texto inválido ou acima do limite.');
  const s=v.trim(); if(!s&&required) bad('Preencha os campos obrigatórios.'); return s||null;
}
function choice(v:unknown,opts:string[]) { if(typeof v!=='string'||!opts.includes(v)) bad('Opção inválida.'); return v; }
function uuid(v:unknown) { if(typeof v!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) bad('Identificador inválido.'); return v.toLowerCase(); }
function integer(v:unknown,min:number,max:number) {
  if(typeof v==='string'&&/^\d+$/.test(v)) v=Number(v);
  if(typeof v!=='number'||!Number.isSafeInteger(v)||v<min||v>max) bad('Número inválido.'); return v;
}
function version(v:unknown) { return integer(v,0,Number.MAX_SAFE_INTEGER-1); }
function checkVersion(r:Row,v:unknown) { if(Number(r.versao)!==version(v)) clash(); }
function newVersion(v:unknown) { if(v!=null) bad('Não informe versão no cadastro.'); }
function date(v:unknown) {
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v) bad('Data inválida.');
  return v;
}
function instant(v:unknown) {
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(v)||!Number.isFinite(Date.parse(v))) bad('Horário inválido.');
  date(v.slice(0,10)); if(+v.slice(11,13)>23||+v.slice(14,16)>59||+v.slice(17,19)>59) bad('Horário inválido.');
  const utc=new Date(v).toISOString(); if(!/^\d{4}-/.test(utc)||utc.startsWith('0000-')) bad('Horário inválido.'); return utc;
}
function range(q:Row) { const a=instant(q.de),b=instant(q.ate),ms=Date.parse(b)-Date.parse(a); if(ms<=0||ms>367*86400000) bad('Período inválido.'); return [a,b]; }
function bool(v:unknown) { if(typeof v!=='boolean') bad('Situação inválida.'); return v; }
const record = (r:Row):Row => ({...r,...('versao' in r ? {versao:version(r.versao)}:{})});
async function page(db:Db,key:string,select:string,from:string,where:string,args:unknown[],order:string,q:Row) {
  const pagina=integer(q.pagina??0,0,21474836),tamanho=integer(q.tamanho??50,1,100);
  // One statement provides an internally consistent count and page even during concurrent writes.
  const r=await one(db, `WITH filtered AS (SELECT ${select} FROM ${from} WHERE ${where}),
    paged AS (SELECT * FROM filtered ORDER BY ${order} LIMIT $${args.length+1} OFFSET $${args.length+2})
    SELECT (SELECT count(*)::int FROM filtered) AS total,
      COALESCE((SELECT json_agg(p ORDER BY ${order}) FROM paged p),'[]'::json) AS items`,[...args,tamanho,pagina*tamanho]);
  const total=Number(r.total);
  return {[key]:(r.items as Row[]).map(record),pagina,tamanho,total,totalPaginas:Math.ceil(total/tamanho)};
}
const ev='id,titulo,descricao,categoria,inicio,fim,local,situacao,versao,criado_em AS "criadoEm",atualizado_em AS "atualizadoEm"';
const mil='id,nome,posto_graduacao AS "postoGraduacao",ativo,versao,criado_em AS "criadoEm",atualizado_em AS "atualizadoEm"';
const esc='s.id,s.militar_id AS "militarId",m.nome,m.posto_graduacao AS "postoGraduacao",m.ativo AS "militarAtivo",s.funcao,s.inicio,s.fim,s.observacao,s.situacao,s.versao,s.criado_em AS "criadoEm",s.atualizado_em AS "atualizadoEm",s.cancelado_em AS "canceladoEm"';
const escFrom='wc.escalas s JOIN wc.militares m ON m.id=s.militar_id';
const ped='id,titulo,categoria,data_inicio::text AS "dataInicio",data_fim::text AS "dataFim",responsavel,turma,local,descricao,situacao,versao,criado_em AS "criadoEm",atualizado_em AS "atualizadoEm",encerrado_em AS "encerradoEm"';
const meetings=['PEDAGOGICA','DISCIPLINAR','PROFESSORES'];
const pfields=['pauta','participantes','ata','decisoes','encaminhamentos'];
const pautaSelect='p.evento_id AS "eventoId",'+['titulo','categoria','inicio','fim','local'].map(k=>`CASE WHEN p.situacao='FINALIZADA' THEN p.${k}_snapshot ELSE e.${k} END AS ${k}`).join(',')+',e.situacao AS "eventoSituacao",p.pauta,p.participantes,p.ata,p.decisoes,p.encaminhamentos,p.situacao,p.versao,p.criado_em AS "criadoEm",p.atualizado_em AS "atualizadoEm",p.criado_por AS "criadoPor",p.atualizado_por AS "atualizadoPor",p.finalizada_em AS "finalizadaEm",p.finalizada_por AS "finalizadaPor"';
const pautaSummary='p.evento_id AS "eventoId",'+['titulo','categoria','inicio'].map(k=>`CASE WHEN p.situacao='FINALIZADA' THEN p.${k}_snapshot ELSE e.${k} END AS ${k}`).join(',')+',e.situacao AS "eventoSituacao",p.situacao,p.versao,p.atualizado_em AS "atualizadoEm"';
const pautaFrom='wc.pautas p JOIN wc.eventos e ON e.id=p.evento_id';
const paging=['pagina','tamanho'];
function pathRule(ok:boolean) { if(!ok) absent(); }
export async function business(db:Db,module:Module,method:string,path:string[],q:Row,b:Row,actor:string):Promise<unknown> {
  const [id,action]=path; const root=path.length===0, item=path.length===1, op=path.length===2;
  if(module==='auditoria'||module==='acessos') {
    pathRule(root&&method==='GET'); const access=module==='acessos';
    keys(q,access?['tipo','antesDe','tamanho']:['modulo','registroId','antesDe','tamanho']);
    const filters:string[]=['true'],args:unknown[]=[];
    const add=(field:string,val:unknown,operator='=')=>{args.push(val);filters.push(field+operator+'$'+args.length);};
    if(q.tipo!==undefined) add('tipo',choice(q.tipo,['LOGIN_SUCESSO','LOGIN_FALHA','LOGIN_LIMITADO','LOGOUT']));
    if(q.modulo!==undefined) add('modulo',choice(q.modulo,['AGENDA','PAUTAS','MILITARES','ESCALAS','PEDAGOGICO','DOCUMENTOS']));
    if(q.registroId!==undefined) add('registro_id',uuid(q.registroId));
    if(q.antesDe!==undefined) { const s=q.antesDe; if(typeof s!=='string'||!/^\d{1,19}$/.test(s)||BigInt(s)<BigInt(1)||BigInt(s)>BigInt("9223372036854775807")) bad(); add('id',s,'<'); }
    const size=integer(q.tamanho??30,1,100); args.push(size+1);
    const {rows}=await run(db,`SELECT id::text,ocorrido_em AS "ocorridoEm",ator,${access?'tipo':'modulo,acao,registro_id AS "registroId",versao'} FROM wc.${access?'auditoria_acessos':'auditoria'} WHERE ${filters.join(' AND ')} ORDER BY wc.${access?'auditoria_acessos':'auditoria'}.id DESC LIMIT $${args.length}`,args);
    const records=rows.slice(0,size).map(record);
    return {registros:records,proximoAntesDe:rows.length>size?records[records.length-1].id:null};
  }
  if(module==='eventos') {
    if(method==='GET') {
      if(root||item&&id==='alertas') {
        keys(q,root?[...paging,'de','ate']:paging);
        return page(db,'eventos',ev,'wc.eventos',root?'inicio >= $1 AND inicio < $2':"situacao='AGENDADO' AND inicio>=CURRENT_TIMESTAMP AND inicio<=CURRENT_TIMESTAMP+interval '48 hours'",root?range(q):[],'inicio,id',q);
      }
      pathRule(item); keys(q,[]); return record(await one(db,'SELECT '+ev+' FROM wc.eventos WHERE id=$1',[uuid(id)]));
    }
    if(method==='POST'&&op&&action==='cancelar') {
      keys(q,['versao']);keys(b,[]);const r=await one(db,'SELECT '+ev+' FROM wc.eventos WHERE id=$1 FOR UPDATE',[uuid(id)]);
      checkVersion(r,q.versao); if(r.situacao==='CANCELADO') return record(r); if(r.situacao!=='AGENDADO') clash('Evento não está agendado.');
      return record(await one(db,"UPDATE wc.eventos SET situacao='CANCELADO',versao=versao+1,atualizado_em=now() WHERE id=$1 RETURNING "+ev,[id]));
    }
    pathRule(method==='POST'&&root||method==='PUT'&&item); keys(q,[]); keys(b,['titulo','descricao','categoria','inicio','fim','local','versao']);
    const start=instant(b.inicio),end=b.fim==null?null:instant(b.fim);if(end&&end<=start) bad('O término deve ser posterior ao início.');
    const vals=[str(b.titulo,160,true),str(b.descricao,5000),choice(b.categoria,['EVENTO',...meetings]),start,end,str(b.local,160)];
    if(root){newVersion(b.versao);return record(await one(db,'INSERT INTO wc.eventos(titulo,descricao,categoria,inicio,fim,local) VALUES($1,$2,$3,$4,$5,$6) RETURNING '+ev,vals));}
    const r=await one(db,'SELECT situacao,versao FROM wc.eventos WHERE id=$1 FOR UPDATE',[uuid(id)]);checkVersion(r,b.versao);if(r.situacao!=='AGENDADO') clash('Evento não está agendado.');
    return record(await one(db,'UPDATE wc.eventos SET titulo=$1,descricao=$2,categoria=$3,inicio=$4,fim=$5,local=$6,versao=versao+1,atualizado_em=now() WHERE id=$7 RETURNING '+ev,[...vals,id]));
  }
  if(module==='militares') {
    if(method==='GET'){
      if(root){keys(q,[...paging,'somenteAtivos']);const active=choice(q.somenteAtivos??'false',['true','false']);return page(db,'militares',mil,'wc.militares',active==='true'?'ativo':'true',[],'nome,id',q);}
      pathRule(item);keys(q,[]);return record(await one(db,'SELECT '+mil+' FROM wc.militares WHERE id=$1',[uuid(id)]));
    }
    pathRule(method==='POST'&&root||method==='PUT'&&item);keys(q,[]);keys(b,['nome','postoGraduacao','ativo','versao']);
    const vals=[str(b.nome,120,true),str(b.postoGraduacao,60,true),root&&b.ativo==null?true:bool(b.ativo),actor];
    if(root){newVersion(b.versao);return record(await one(db,'INSERT INTO wc.militares(nome,posto_graduacao,ativo,criado_por,atualizado_por) VALUES($1,$2,$3,$4,$4) RETURNING '+mil,vals));}
    const r=await one(db,'SELECT versao FROM wc.militares WHERE id=$1 FOR UPDATE',[uuid(id)]);checkVersion(r,b.versao);
    if(vals[2]===false&&(await run(db,"SELECT 1 FROM wc.escalas WHERE militar_id=$1 AND situacao='AGENDADA' AND fim>now() LIMIT 1",[id])).rows.length) clash('Existem escalas em andamento ou futuras.');
    return record(await one(db,'UPDATE wc.militares SET nome=$1,posto_graduacao=$2,ativo=$3,atualizado_por=$4,atualizado_em=now(),versao=versao+1 WHERE id=$5 RETURNING '+mil,[...vals,id]));
  }
  if(module==='escalas'){
    const get=async(i:string)=>record(await one(db,'SELECT '+esc+' FROM '+escFrom+' WHERE s.id=$1',[i]));
    if(method==='GET'){
      if(root){keys(q,[...paging,'de','ate']);return page(db,'escalas',esc,escFrom,'s.inicio<$2 AND s.fim>$1',range(q),'inicio,id',q);}
      if(item&&id==='hoje'){keys(q,[]);return one(db,`WITH bounds AS (SELECT now() AS agora,(now() AT TIME ZONE 'America/Sao_Paulo')::date AS dia)
        SELECT dia::text AS data,agora,(SELECT count(DISTINCT militar_id)::int FROM wc.escalas s WHERE situacao='AGENDADA' AND inicio<=agora AND fim>agora) AS "militaresEmServico",
        (SELECT count(*)::int FROM wc.escalas WHERE situacao='AGENDADA' AND inicio<((dia+1)::timestamp AT TIME ZONE 'America/Sao_Paulo') AND fim>(dia::timestamp AT TIME ZONE 'America/Sao_Paulo')) AS "turnosHoje" FROM bounds`);}
      pathRule(item);keys(q,[]);return get(uuid(id));
    }
    keys(q,[]);
    const lock=async(i:string)=>one(db,'SELECT id,ativo FROM wc.militares WHERE id=$1 FOR UPDATE',[i]);
    if(method==='POST'&&op&&action==='cancelar'){
      keys(b,['versao']);const first=await one(db,'SELECT militar_id FROM wc.escalas WHERE id=$1',[uuid(id)]);await lock(String(first.militar_id));
      const r=await one(db,'SELECT situacao,versao FROM wc.escalas WHERE id=$1 FOR UPDATE',[id]);checkVersion(r,b.versao);
      if(r.situacao!=='CANCELADA') await run(db,"UPDATE wc.escalas SET situacao='CANCELADA',cancelado_em=now(),cancelado_por=$2,atualizado_em=now(),atualizado_por=$2,versao=versao+1 WHERE id=$1",[id,actor]);
      return get(id);
    }
    pathRule(method==='POST'&&root||method==='PUT'&&item);keys(b,['militarId','funcao','inicio','fim','observacao','versao']);
    const m=uuid(b.militarId),start=instant(b.inicio),end=instant(b.fim),ms=Date.parse(end)-Date.parse(start);
    if(ms<=0||ms>48*3600000)bad('O turno deve ter duração de até 48 horas.');
    const vals=[m,str(b.funcao,120,true),start,end,str(b.observacao,2000),actor];
    if(!root){const first=await one(db,'SELECT militar_id FROM wc.escalas WHERE id=$1',[uuid(id)]);if(first.militar_id!==m)bad('Não é possível trocar o militar da escala.');}
    else newVersion(b.versao);
    const mr=await lock(m);if(!mr.ativo)clash('Militar inativo.');
    if(!root){const r=await one(db,'SELECT situacao,versao FROM wc.escalas WHERE id=$1 FOR UPDATE',[id]);checkVersion(r,b.versao);if(r.situacao!=='AGENDADA')clash('Escala cancelada.');}
    if((await run(db,"SELECT id FROM wc.escalas WHERE militar_id=$1 AND situacao='AGENDADA' AND inicio<$2 AND fim>$3 AND ($4::uuid IS NULL OR id<>$4) LIMIT 1",[m,end,start,root?null:id])).rows.length)clash('Já existe escala nesse horário.');
    if(root){const r=await one(db,'INSERT INTO wc.escalas(militar_id,funcao,inicio,fim,observacao,criado_por,atualizado_por) VALUES($1,$2,$3,$4,$5,$6,$6) RETURNING id',vals);return get(String(r.id));}
    await run(db,'UPDATE wc.escalas SET funcao=$2,inicio=$3,fim=$4,observacao=$5,atualizado_por=$6,atualizado_em=now(),versao=versao+1 WHERE id=$7 AND militar_id=$1',[...vals,id]);return get(id);
  }
  if(module==='pautas'){
    const get=async(i:string)=>record(await one(db,'SELECT '+pautaSelect+' FROM '+pautaFrom+' WHERE p.evento_id=$1',[i]));
    if(method==='GET'){if(root){keys(q,paging);return page(db,'pautas',pautaSummary,pautaFrom,'true',[],'"atualizadoEm" DESC,"eventoId"',q);}
      pathRule(item);keys(q,[]);return get(uuid(id));}
    keys(q,[]); pathRule(item&&(method==='POST'||method==='PUT')||op&&method==='POST'&&action==='finalizar');
    const e=await one(db,'SELECT *,inicio<=now() AS iniciada FROM wc.eventos WHERE id=$1 FOR UPDATE',[uuid(id)]);
    if(!meetings.includes(String(e.categoria))) bad('Escolha uma reunião.');
    if(e.situacao==='CANCELADO') clash('A reunião não permite alterações.');
    if(item&&method==='POST'){
      keys(b,[...pfields,'versao']);newVersion(b.versao);
      const vals=pfields.map((f,i)=>str(b[f],[10000,6000,20000,10000,10000][i],i===0));
      if((await run(db,'SELECT 1 FROM wc.pautas WHERE evento_id=$1',[id])).rows.length)clash('Já existe pauta para essa reunião.');
      await run(db,'INSERT INTO wc.pautas(evento_id,pauta,participantes,ata,decisoes,encaminhamentos,criado_por,atualizado_por) VALUES($1,$2,$3,$4,$5,$6,$7,$7)',[id,...vals,actor]);return get(id);
    }
    const r=await one(db,'SELECT * FROM wc.pautas WHERE evento_id=$1 FOR UPDATE',[id]);checkVersion(r,b.versao);if(r.situacao!=='RASCUNHO')clash('Ata finalizada.');
    if(op){keys(b,['versao']);if(!e.iniciada)clash('A reunião deve ter iniciado.');if(!String(r.participantes??'').trim()||!String(r.ata??'').trim())bad('Preencha a ata e os participantes.');
      await run(db,`UPDATE wc.pautas SET situacao='FINALIZADA',finalizada_em=now(),finalizada_por=$2,atualizado_em=now(),atualizado_por=$2,versao=versao+1,
        titulo_snapshot=$3,categoria_snapshot=$4,inicio_snapshot=$5,fim_snapshot=$6,local_snapshot=$7 WHERE evento_id=$1`,[id,actor,e.titulo,e.categoria,e.inicio,e.fim,e.local]);return get(id);}
    keys(b,[...pfields,'versao']);const vals=pfields.map((f,i)=>str(b[f],[10000,6000,20000,10000,10000][i],i===0));
    await run(db,'UPDATE wc.pautas SET pauta=$2,participantes=$3,ata=$4,decisoes=$5,encaminhamentos=$6,atualizado_por=$7,atualizado_em=now(),versao=versao+1 WHERE evento_id=$1',[id,...vals,actor]);return get(id);
  }
  if(module==='pedagogico') {
    const statuses=['PLANEJADA','CONCLUIDA','CANCELADA'];
    if(method==='GET'){
      if(root||item&&id==='resumo'){
        keys(q,root?[...paging,'ano','mes','situacao']:['ano']);const year=integer(q.ano,1900,2199);
        const month=q.mes===undefined?null:integer(q.mes,1,12);
        const start=year+'-'+(month?String(month).padStart(2,'0'):'01')+'-01';
        const end=month?new Date(Date.UTC(year,month,0)).toISOString().slice(0,10):year+'-12-31';
        if(!root){return {ano:year,...await one(db,`SELECT count(*)::int AS total,count(*) FILTER(WHERE situacao='PLANEJADA')::int AS planejadas,count(*) FILTER(WHERE situacao='CONCLUIDA')::int AS concluidas,count(*) FILTER(WHERE situacao='CANCELADA')::int AS canceladas FROM wc.atividades_pedagogicas WHERE data_inicio<=$2 AND data_fim>=$1`,[start,end])};}
        return page(db,'atividades',ped,'wc.atividades_pedagogicas','data_inicio<=$2 AND data_fim>=$1'+(q.situacao===undefined?'':' AND situacao=$3'),[start,end,...(q.situacao===undefined?[]:[choice(q.situacao,statuses)])],'"dataInicio","dataFim",id',q);
      }
      pathRule(item);keys(q,[]);return record(await one(db,'SELECT '+ped+' FROM wc.atividades_pedagogicas WHERE id=$1',[uuid(id)]));
    }
    keys(q,[]);
    if(op&&method==='POST'&&['concluir','cancelar'].includes(action)){
      keys(b,['versao']);const r=await one(db,'SELECT '+ped+' FROM wc.atividades_pedagogicas WHERE id=$1 FOR UPDATE',[uuid(id)]);checkVersion(r,b.versao);
      const target=action==='concluir'?'CONCLUIDA':'CANCELADA';if(r.situacao===target)return record(r);if(r.situacao!=='PLANEJADA')clash('Atividade encerrada.');
      return record(await one(db,'UPDATE wc.atividades_pedagogicas SET situacao=$2,encerrado_em=now(),encerrado_por=$3,atualizado_em=now(),atualizado_por=$3,versao=versao+1 WHERE id=$1 RETURNING '+ped,[id,target,actor]));
    }
    pathRule(method==='POST'&&root||method==='PUT'&&item);keys(b,['titulo','categoria','dataInicio','dataFim','responsavel','turma','local','descricao','versao']);
    const start=date(b.dataInicio),end=date(b.dataFim);if(start<'1900-01-01'||end>'2199-12-31'||end<start||Date.parse(end)-Date.parse(start)>365*86400000)bad('Período inválido.');
    const vals=[str(b.titulo,160,true),choice(b.categoria,['PERIODO_LETIVO','AVALIACAO','CONSELHO_DE_CLASSE','FORMACAO','PROJETO','RECESSO','FERIADO','OUTRA']),start,end,str(b.responsavel,160),str(b.turma,120),str(b.local,160),str(b.descricao,5000),actor];
    if(root){newVersion(b.versao);return record(await one(db,'INSERT INTO wc.atividades_pedagogicas(titulo,categoria,data_inicio,data_fim,responsavel,turma,local,descricao,criado_por,atualizado_por) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$9) RETURNING '+ped,vals));}
    const r=await one(db,'SELECT situacao,versao FROM wc.atividades_pedagogicas WHERE id=$1 FOR UPDATE',[uuid(id)]);checkVersion(r,b.versao);if(r.situacao!=='PLANEJADA')clash('Atividade encerrada.');
    return record(await one(db,'UPDATE wc.atividades_pedagogicas SET titulo=$1,categoria=$2,data_inicio=$3,data_fim=$4,responsavel=$5,turma=$6,local=$7,descricao=$8,atualizado_por=$9,atualizado_em=now(),versao=versao+1 WHERE id=$10 RETURNING '+ped,[...vals,id]));
  }
  return absent();
}
