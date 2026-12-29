import { createHash as hashBook } from 'node:crypto';

// Only fingerprint matching books visible to the service account. No public URLs.
const books = [
  "3812bc1f3300b6ec4c8f541bbe9aabd22a3781130d6990f031dd5e309bff7bc4",
  "6aaeb8516c3a4ebaf59cf3dd47ad1b46af780ae3e1e767d611b6806a6f2f6694",
  "9da85f92cba44dc9d25db19fbc8a3dd5ff770fe4027c30d84d6582dd67373a7b",
  "933af17953cdf99b1e1330147671167ce0d64d916e15e17a1f4daaf7e6246b48",
  "486abea61e4d09f6b279d185d2b20330085592b239593f576ba78feb28c4bc0f",
  "26c0fb3d25807da4494b9b17705e97ebb7fa9ecc3b8e5c2f2fce902b6443d82e",
  "d55fd4fff9d666224e8f74bc142667c2e4dc10ae4006e5873880607cbd77f443"
];
const sources = {
  report:[0,1646776592], report2:[0,2136621481],
  rashod:[1,103296320], rashod2:[2,103296320], ekon:[1,1189729527],
  // Accounting depth mapping and commercial nomenclature are different sheets.
  art:[1,1840530356], art2:[2,1840530356],
  nomen:[3,612792464], nomen2:[4,612792464],
  log:[1,432952907], sht:[1,1547817269], sht2:[2,1547817269],
  acr:[5,1878612282], ozon:[6,1390059923]
};
const labels=['Report','ИП1','ИП2','номенклатура EF','номенклатура EZFR','Акруалс / OZ (1)','Акруалс / OZ (2)'];
export async function privateSheets(google,sa,format){
  const auth=new google.auth.GoogleAuth({credentials:sa,scopes:[
    'https://www.googleapis.com/auth/drive.readonly','https://www.googleapis.com/auth/spreadsheets.readonly'
  ]});
  const drive=google.drive({version:'v3',auth});
  const sheets=google.sheets({version:'v4',auth});
  const found=new Map();
  let pageToken;
  do {
    const {data}=await drive.files.list({q:"trashed=false and mimeType='application/vnd.google-apps.spreadsheet'",
      pageToken,pageSize:1000,fields:'nextPageToken,files(id)',supportsAllDrives:true,includeItemsFromAllDrives:true});
    for(const f of data.files){
      const i=books.indexOf(hashBook('sha256').update(f.id).digest('hex'));
      if(i>=0) found.set(i,f.id);
    }
    pageToken=data.nextPageToken;
  }while(pageToken);
  const missing=labels.filter((_,i)=>!found.has(i));
  if(missing.length) throw Error('Нет доступа Читатель: '+missing.join(', '));
  console.log('Доступны все семь книг P&L');
  const tabs=new Map();
  for(const [i,spreadsheetId] of found){
    const {data}=await sheets.spreadsheets.get({spreadsheetId,fields:'sheets(properties(sheetId,title))'});
    tabs.set(i,new Map(data.sheets.map(x=>[x.properties.sheetId,x.properties.title])));
  }
  const texts={};
  for(const [name,[index,gid]] of Object.entries(sources)){
    const tab=tabs.get(index).get(gid);
    if(!tab) throw Error('Нет вкладки '+name);
    const range="'"+tab.replaceAll("'","''")+"'";
    const {data}=await sheets.spreadsheets.values.get({spreadsheetId:found.get(index),range,valueRenderOption:'FORMATTED_VALUE'});
    const rows=data.values;
    if(!rows || rows.length<2)throw Error('Пустая вкладка '+name);
    // Never silently accept a catalogue or a pivot table instead of accounting input.
    const header=new Set(rows[0].map(h=>String(h??'').trim().toLowerCase().replace(/[^а-яёa-z0-9]/g,'')));
    const requireHeaders=(...keys)=>{if(keys.some(k=>!header.has(k)))throw Error('Нет вкладки '+name+': неверные колонки');};
    if(name==='art'||name==='art2')requireHeaders('предмет','артикулпоставщика','артикулглубина','сцепка');
    if(name==='nomen'||name==='nomen2')requireHeaders('артикулпоставщика','кратко');
    if(name==='acr')requireHeaders('дата','предметартикулглубина','акруалс');
    const width=rows.reduce((n,r)=>Math.max(n,r.length),0);
    texts[name]=format(rows.map(r=>Array.from({length:width},(_,i)=>r[i]??'')));
    console.log('OK '+name);
  }
  return texts;
}
