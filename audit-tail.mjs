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
  const sums={zaks:0,vyks:0,zaksRep:0,vykr:0,kom:0,perem:0,dost:0,hran:0,nalog:0,komp:0,rek:0,post:0,shtraf:0,acr:0};
  for(const r of rows)for(const k of Object.keys(sums))sums[k]+=Number(r[k])||0;
  Object.keys(sums).forEach(k=>sums[k]=Math.round(sums[k]));
  sums.pribOper=sums.vykr-sums.kom-sums.perem-sums.dost-sums.hran-sums.nalog+sums.komp;
  sums.pribFact=sums.pribOper-sums.post-sums.rek-sums.shtraf-sums.acr;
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
  result.highShareCandidates=near.filter(a=>a.share>=50).sort((a,b)=>b.share-a.share);
  result.nearDuplicates=near.sort((a,b)=>b.common-a.common).slice(0,30);
  result.unparsedDateFiles=out.filter(f=>!f.period).length;
  for(const company of Object.values(result.rawMonthly))for(const m of Object.values(company))m.vykr=Math.round(m.vykr);
  const seen=new Set(), removeIds=new Set();
  for(const f of out){
    const key=f.reportId&&f.rows?f.co+'|'+f.reportId+'|'+f.fingerprintHash:null;
    if(key&&seen.has(key))removeIds.add(f.id);else if(key)seen.add(key);
    delete f.fingerprint;
  }
  result.removedDuringSimulation=out.filter(f=>removeIds.has(f.id)).map(fileOut);
  const oldModel=await runModel({...texts});
  const filtered=files.filter(f=>!removeIds.has(f.id));
  const dedupTexts={...texts,wbfin_ef:await buildWbfin(filtered,'EF'),wbfin_ezfr:await buildWbfin(filtered,'EZFR')};
  const fixedModel=await runModel(dedupTexts);
  const reportModel=(model)=>{
    const summary={};
    for(const co of ['EF','EZFR','OZON','CONS']){
      const ob=model.co[co]?.ob||[];
      const years={};const months={};
      for(const [k,rs] of group(ob,r=>String(r.y))){years[k]=summarize(rs);}
      for(const [k,rs] of group(ob,r=>r.y+'-'+String(r.m).padStart(2,'0'))){if(Number(k.slice(0,4))>=2025)months[k]=summarize(rs);}
      summary[co]={all:summarize(ob),years,months};
      // Model accrual rows have the same source as M.acruals; assert the sums match.
      const acr=(model.co[co]?.acr||[]).reduce((a,r)=>a+(Number(r.acr)||0),0);
      if(Math.round(acr)!==summary[co].all.acr)throw Error('Accrual comparison mismatch');
    }
    return summary;
  };
  result.errors=(fixedModel.diag||[]).filter(d=>d.status==='err');
  result.before=reportModel(oldModel);result.after=reportModel(fixedModel);
  result.diagnostics=(fixedModel.diag||[]).filter(d=>/источник заказов|Финотчёт: потери выкупов|Сверка выкупов|report: охват|Выкупы: добор из report|финотчёт WB/.test(d.name));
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
