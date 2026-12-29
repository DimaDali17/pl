import fs from 'node:fs';
import vm from 'node:vm';
import {google} from 'googleapis';
import {privateSheets} from './private-sheets.mjs';
import {randomBytes,createCipheriv,publicEncrypt,constants} from 'node:crypto';
const escape=x=>'"'+String(x??'').replaceAll('"','""')+'"';
const texts=await privateSheets(google,JSON.parse(process.env.PL_SHEETS_SA_JSON||process.env.GDRIVE_SA_JSON),rows=>rows.map(r=>r.map(escape).join(',')).join('\n'));
const ctx=vm.createContext({console,fetch,URL,TextDecoder,Promise,Math,Date,JSON,Set,Map,Object,Array,String,Number,Boolean,isNaN,isFinite,parseFloat,parseInt,Error,setTimeout,clearTimeout,localStorage:{getItem:()=>null},document:{getElementById:()=>null,querySelectorAll:()=>[]}});
ctx.globalThis=ctx;
for(const f of ['config.js','parsers.js','model.js']){
 let content=fs.readFileSync(f,'utf8');
 if(f==='model.js'){
  // Add private labels to this isolated diagnostic only, no deployed model mutation.
  content=content.replace('peremMissing:rate.missing?1:0','peremMissing:rate.missing?1:0, auditSku:o.art, auditSource:rate.source, auditAliases:o.aliases');
 }
 vm.runInContext(content,ctx,{filename:f});
}
ctx.__texts=texts;await vm.runInContext('buildModel(__texts)',ctx);
const report=vm.runInContext(`(()=>{
  const estimates=M.co.OZON.ob.filter(r=>r.y===2026&&r.vyks>0&&r.peremEst);
  const skus=new Map();
  for(const r of estimates){
    const k=r.auditSku,e=skus.get(k)||{sku:k,paG:r.paG,source:r.auditSource,qty:0,perem:0,aliases:r.auditAliases,dim:M.artByPaG[r.paG]||null};
    e.qty+=r.vyks;e.perem+=r.perem;skus.set(k,e);
  }
  const rows=parseCSV(__texts.ekon);
  const hh=rows.shift().map(h=>nk(h));
  const ix=n=>hh.indexOf(nk(n));const fields=['Артикул поставщика','Артикул продавца','Артикул','Предмет;Артикул поставщика','Предмет;Артикул.Глубина','Сцепка','Код латиница','Расход-ШТ'];
  const cols=fields.map(f=>[f,ix(f)]).filter(x=>x[1]>=0);
  const distinct=[...skus.values()];
  const relevant=[];
  for(const r of rows){
    const rec=Object.fromEntries(cols.map(([f,i])=>[f,r[i]||'']));
    const values=Object.entries(rec).filter(([f])=>f!=='Расход-ШТ').map(([,v])=>nk(v)).filter(Boolean);
    let yes=false;
    for(const o of distinct){
      const candidates=[o.sku,o.paG,o.dim?.post,o.dim?.glub,...o.aliases].map(nk).filter(x=>x.length>=5);
      if(values.some(v=>candidates.some(k=>v===k||v.includes(k)||k.includes(v)||(v.length>=7&&k.length>=7&&v.slice(0,7)===k.slice(0,7))))){yes=true;break;}
    }
    if(yes)relevant.push(rec);
  }
  return {estimates:distinct,ekonHeaders:cols.map(x=>x[0]),possibleEkon:relevant.slice(0,200),diag:M.diag.filter(d=>d.name==='Справочник: колонки'||d.name==='Артикул (справочник)'||d.name==='Ozon: себестоимость по артикулам')};
})()`,ctx);
const publicKey=Buffer.from('LS0tLS1CRUdJTiBQVUJMSUMgS0VZLS0tLS0KTUlJQklqQU5CZ2txaGtpRzl3MEJBUUVGQUFPQ0FROEFNSUlCQ2dLQ0FRRUFsYnhnNkNNVTRjbVg0WTNJQnd2ZQplT3luTDl3ZXVaTHJ4c2x4RmF5d0wraHF1OXlGc1lzbzk3R2grWkJYUW5CVTY0QTdDVGRXbG94UC9lMk5mb0NZClc2cG9mUGx6KzE0M3ZZUUZXd3p3RGlrandHNitpYzBxWHMwVnFkVHlwSUlGTTdhYnRiUWo0b3NWc3hJbHdZbEkKTVJNSGFWQ1Q3b2RIUFNIRmZVd21CK3Y1a1RRdTJtdVpjVDlSSGhGaDV2eElYU0piVmxGZ1g3TW9EeGwwMEloTApnYjU1VzZTUEZGUUNZRFB6SG80dkQ3THF6T0hzVXUvTU0zNUxKKzFjd2lHQnNqbHpyMG0rQ2dOL2g2eGdXQTNWCmo3N0NweEROWXdnUUVTNXJ3NFlKYkVZaGc5VVRKM2tva1FCSTRXc0NyVko3WGx1UWJDUlcrbUY4NHZMQUZGTk0KK1FJREFRQUIKLS0tLS1FTkQgUFVCTElDIEtFWS0tLS0tCg==','base64');
const key=randomBytes(32),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
const encrypted=Buffer.concat([cipher.update(JSON.stringify(report),'utf8'),cipher.final()]);
const wrapped=publicEncrypt({key:publicKey,oaepHash:'sha256',padding:constants.RSA_PKCS1_OAEP_PADDING},key);
fs.writeFileSync('depth-read.enc.json',JSON.stringify({key:wrapped.toString('base64'),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:encrypted.toString('base64')}));
console.log('Encrypted diagnostic ready');
