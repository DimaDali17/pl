/* One-off, read-only audit. No Cloudflare writes. Results encrypted before logging. */
import * as crypto from 'node:crypto';
import { gzipSync } from 'node:zlib';
const PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA0lNdUWo3G+Ytay7P1fnv
RJJ3klTFl4h2U+L0CxtUUfV2rPS6coO6TyRj7OHL/O7qx45a6y0V/MMwAsqLdXzZ
BuLRE7i0s7d09GRypaOD8m0M75etnJoWm30/VL/JGdOcdyH4TJdyB0JACMThMYYW
Fm5hYr/5MDMBkiL7FMGbgLkLcNtTKgq08u5xRHg0JJlvOzyAWeu4Rcqa9um1vM4N
NzWcdWMmgQaLsdEMZCl+bmh9b8py7oKTY3boOUAf0qRgZxY7s5z4dA8Iyk1jabln
8P6G0kESqyPmLHskBx2NiXuDRBkgtcAnLqX2DdujrXAOdFOD1K+rriOZCw1LBR11
FwIDAQAB
-----END PUBLIC KEY-----
`;
const say = console.log.bind(console);
const originalLog = console.log;
const started = Date.now();
const result = { version: 1, startedAt: new Date().toISOString(), source: [], fileDuplicates: [], duplicateNames: [], duplicateReportIds: [], nearDuplicates: [], summary: {}, diagnostics: [] };
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
const group = (xs, fn) => {const m=new Map();for(const x of xs){const k=fn(x);if(k!==null&&k!==undefined)(m.get(k)||m.set(k,[]).get(k)).push(x);}return [...m.entries()];};
const fdate = s => { const [d,m,y]=s.split('.').map(Number);return Date.UTC(y,m-1,d); };
const period = s => { const md=s.match(/\d{2}\.\d{2}\.\d{4}/g)||[]; return md.length>=2?[fdate(md[0]),fdate(md[1])]:null; };
function multisetIntersection(a,b){let i=0,j=0,n=0;while(i<a.length&&j<b.length){if(a[i]===b[j]){i++;j++;n++;}else if(a[i]<b[j])i++;else j++;}return n;}
const fileOut = f => ({co:f.co,name:f.name,reportId:f.reportId,rows:f.rows,stats:f.stats});
const summarize = rows => {
  const sums={zaks:0,vyks:0,zaksRep:0,vykr:0,kom:0,perem:0};
  for(const r of rows)for(const k of Object.keys(sums))sums[k]+=Number(r[k])||0;
  Object.keys(sums).forEach(k=>sums[k]=Math.round(sums[k]));
  return sums;
};
try {
  console.log=()=>{}; // avoid leaking any private report data into a public Actions log
  const files=await listSources();
  if(!files.length)throw Error('No reports');
  const texts=await fetchSheets();
  texts.wbfin_ezfr=await buildWbfin(files,'EZFR');
  if(process.env.WBFIN_EF==='0')throw Error('EF is disabled');
  texts.wbfin_ef=await buildWbfin(files,'EF');
  const parser=vm.createContext({console,Date,JSON,String,Number,Array,Object,isNaN,parseFloat,parseInt});
  vm.runInContext(fs.readFileSync(srcPath('parsers.js'),'utf8'),parser);
  const parse=vm.runInContext('parseCSV',parser);
  const num=vm.runInContext('num',parser);
  const pdate=vm.runInContext('pdate',parser);
  result.rawMonthly={EF:{},EZFR:{}};
  const I=Object.fromEntries(HEAD.map((x,i)=>[x,i]));
  const out=[];
  for(const f of files){
    const cp=path.join(CACHE_DIR,`${CACHE_VER}_${f.id}_${String(f.modifiedTime).replace(/[^0-9a-zA-Z]/g,'')}.csv`);
    const csv=fs.readFileSync(cp,'utf8');
    const arr=parse(csv);const hdr=arr.shift()||[];
    if(hdr.join('\u001f')!==HEAD.join('\u001f')) {result.source.push({co:f.co,name:f.name,skipped:'noncanonical header'});continue;}
    const rows=arr.filter(r=>!r.every(c=>String(c).trim()===''));
    const stats={sales:0,returns:0,orders:0,vykr:0};
    for(const r of rows){
      const reason=String(r[I['Обоснование для оплаты']]||'').trim();
      const type=String(r[I['Тип документа']]||'').trim();
      const q=Math.round(num(r[I['Кол-во']]));
      const d=pdate(r[I['Дата продажи']]);
      const art=String(r[I['Артикул поставщика']]||'').trim();
      const mo=d?d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'):null;
      const rawM=mo?(result.rawMonthly[f.co][mo]??={sales:0,returns:0,orders:0,vykr:0}):null;
      if(reason==='Продажа'||reason==='Возврат'){
        if(type==='Продажа')stats.sales+=q;else stats.returns+=q;
        stats.vykr+=(type==='Продажа'?1:-1)*num(r[I['Вайлдберриз реализовал Товар (Пр)']]);
        if(rawM&&art){if(type==='Продажа')rawM.sales+=q;else rawM.returns+=q;rawM.vykr+=(type==='Продажа'?1:-1)*num(r[I['Вайлдберриз реализовал Товар (Пр)']]);}
      }else if((reason==='Доставка'||reason==='Логистика')&&/К клиенту при (продаже|отмене)/i.test(r[I['Виды логистики, штрафов и корректировок ВВ']]||'')){
        stats.orders+=Math.round(num(r[I['Количество доставок']])); if(rawM&&art)rawM.orders+=Math.round(num(r[I['Количество доставок']]));
      }
    }
    const fingerprint=rows.map(r=>hash(JSON.stringify(r)).slice(0,32)).sort();
    const fingerprintHash=hash(fingerprint.join(''));
    const reportId=(f.name.match(/detail[_ -]?(\d+)/i)||[])[1]||null;
    out.push({co:f.co,name:f.name,id:f.id,reportId,period:period(f.name),rows:rows.length,stats:{...stats,vykr:Math.round(stats.vykr)},fingerprint,fingerprintHash});
  }
  result.fileCounts=Object.fromEntries(['EF','EZFR'].map(co=>[co,{files:out.filter(f=>f.co===co).length,rows:out.filter(f=>f.co===co).reduce((s,f)=>s+f.rows,0)}]));
  result.duplicateNames=group(out,f=>f.co+'|'+f.name.trim().toLowerCase()).filter(([k,a])=>a.length>1).map(([k,a])=>a.map(fileOut));
  result.duplicateReportIds=group(out,f=>f.reportId).filter(([k,a])=>a.length>1).map(([k,a])=>a.map(fileOut));
  result.duplicateDriveIds=group(out,f=>f.id).filter(([k,a])=>a.length>1).map(([k,a])=>a.map(fileOut));
  result.fileDuplicates=group(out,f=>f.rows?f.fingerprintHash:null).filter(([k,a])=>a.length>1).map(([k,a])=>a.map(fileOut));
  let pairCount=0,partialCount=0,anyOverlapCount=0;
  const near=[];
  for(let i=0;i<out.length;i++)for(let j=i+1;j<out.length;j++){
    const a=out[i],b=out[j];
    if(a.co!==b.co||a.fingerprintHash===b.fingerprintHash||!a.period||!b.period||a.period[0]>b.period[1]||b.period[0]>a.period[1])continue;
    pairCount++;
    const common=multisetIntersection(a.fingerprint,b.fingerprint),smaller=Math.min(a.rows,b.rows);
    if(common>0)anyOverlapCount++;if(common>=20&&common/smaller>=0.5)partialCount++;
    if(common>=20){near.push({a:fileOut(a),b:fileOut(b),common,smaller,share:Math.round(common/smaller*10000)/100});}
  }
  result.comparedOverlappingPeriodPairs=pairCount;
  result.possibleOverlapCount=partialCount;result.anyOverlapCount=anyOverlapCount;
  result.nearDuplicates=near.sort((a,b)=>b.common-a.common).slice(0,30);
  result.unparsedDateFiles=out.filter(f=>!f.period).length;
  for(const company of Object.values(result.rawMonthly))for(const m of Object.values(company))m.vykr=Math.round(m.vykr);
  // Audit raw reference IDs of the reports for the last two completed December weeks.
  // Srid is an order-item ID, not a row ID; duplicates of equal sale/return signatures
  // across different reports are candidates, not proof.
  const recent=files.filter(f=>{ const p=period(f.name); return p&&p[1]>=Date.UTC(2026,10,30); });
  const recentMeta={files:recent.length,read:0,withSrid:0,withRowId:0,events:0,repeatedSaleSignatures:0,duplicateRowIds:0,signatureExamples:[],rowIdExamples:[],unavailable:[]};
  const eventSeen=new Map(), idSeen=new Map();
  for(const f of recent){
    try{
      const wb=XLSX.read(await f.read(),{type:'buffer',cellDates:true});
      const a=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:true,blankrows:false});
      const h=(a.shift()||[]).map(norm);
      const ix=(...names)=>names.map(norm).map(n=>h.indexOf(n)).find(n=>n>=0)??-1;
      const srid=ix('Srid','srid','SRID'),rid=ix('rrd_id','rrdid','rrd id','ID строки отчёта','ID строки отчета','ID строки финансового отчета');
      recentMeta.read++;
      if(srid>=0)recentMeta.withSrid++;
      if(rid>=0)recentMeta.withRowId++;
      const ir=ix('Обоснование для оплаты'),it=ix('Тип документа'),id=ix('Дата продажи'),ia=ix('Артикул поставщика'),iq=ix('Кол-во'),iv=ix('Вайлдберриз реализовал Товар (Пр)'),ip=ix('К перечислению Продавцу за реализованный Товар');
      for(const row of a){
        if(rid>=0&&row[rid]!=null&&String(row[rid]).trim()&&String(row[rid]).trim()!=='0'){
          const key=f.co+'|'+String(row[rid]).trim(),old=idSeen.get(key);
          if(old&&old!==f.name){recentMeta.duplicateRowIds++;if(recentMeta.rowIdExamples.length<15)recentMeta.rowIdExamples.push([old,f.name]);}
          if(!old)idSeen.set(key,f.name);
        }
        if(srid<0||row[srid]==null||!String(row[srid]).trim())continue;
        if(!['Продажа','Возврат'].includes(String(row[ir]||'').trim()))continue;
        recentMeta.events++;
        const key=hash(JSON.stringify([f.co,cellToStr(row[srid]),...([ir,it,id,ia,iq,iv,ip].map(j=>cellToStr(row[j])))]));
        const old=eventSeen.get(key);
        if(old&&old!==f.name){recentMeta.repeatedSaleSignatures++;if(recentMeta.signatureExamples.length<15)recentMeta.signatureExamples.push([old,f.name]);}
        if(!old)eventSeen.set(key,f.name);
      }
    }catch(e){recentMeta.unavailable.push({name:f.name,error:e?.name||'Error'});}
  }
  result.recentRawIdAudit=recentMeta;
  // Do not keep hashes while executing the actual P&L model.
  for(const f of out)delete f.fingerprint;
  const model=await runModel(texts);
  result.errors=(model.diag||[]).filter(d=>d.status==='err');
  for(const co of ['EF','EZFR','OZON','CONS']){
    const ob=model.co[co]?.ob||[];
    const years={};const months={};
    for(const [k,rs] of group(ob,r=>String(r.y))){years[k]=summarize(rs);}
    for(const [k,rs] of group(ob,r=>r.y+'-'+String(r.m).padStart(2,'0'))){if(Number(k.slice(0,4))>=2025)months[k]=summarize(rs);}
    result.summary[co]={all:summarize(ob),years,months};
  }
  result.diagnostics=(model.diag||[]).filter(d=>/источник заказов|Финотчёт: потери выкупов|Сверка выкупов|report: охват|Выкупы: добор из report|финотчёт WB/.test(d.name));
  result.elapsedSec=Math.round((Date.now()-started)/1000);
  console.log=originalLog;
  const key=crypto.randomBytes(32),iv=crypto.randomBytes(12);
  const cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
  const encrypted=Buffer.concat([cipher.update(gzipSync(Buffer.from(JSON.stringify(result)))),cipher.final()]);
  const wrapped=crypto.publicEncrypt({key:PUBLIC_KEY,oaepHash:'sha256',padding:crypto.constants.RSA_PKCS1_OAEP_PADDING},key);
  say('PLAUDIT-KEY '+wrapped.toString('base64')+' '+iv.toString('base64')+' '+cipher.getAuthTag().toString('base64'));
  const b64=encrypted.toString('base64');
  for(let i=0;i<b64.length;i+=2000)say('PLAUDIT-DATA '+b64.slice(i,i+2000));
  say('PLAUDIT-END');
} catch(e) {console.log=originalLog;console.error('Audit failed: '+(e?.name||'Error')+(e?.code?' code '+String(e.code).replace(/[^A-Z0-9_]/gi,''):'') );process.exitCode=1;}
