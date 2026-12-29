import fs from 'node:fs';
import {google} from 'googleapis';
import {createHash,randomBytes,createCipheriv,publicEncrypt,constants} from 'node:crypto';
async function main(){
const sa=JSON.parse(process.env.PL_SHEETS_SA_JSON||process.env.GDRIVE_SA_JSON);
const auth=new google.auth.GoogleAuth({credentials:sa,scopes:['https://www.googleapis.com/auth/drive.readonly','https://www.googleapis.com/auth/spreadsheets.readonly']});
const drive=google.drive({version:'v3',auth}),sheets=google.sheets({version:'v4',auth});
const fingerprint=JSON.parse(fs.readFileSync('private-sheets.mjs','utf8').match(/const books\s*=\s*(\[[\s\S]*?\]);/)[1]);
let pageToken;const found=new Map();
do {
 const {data}=await drive.files.list({q:"trashed=false and mimeType='application/vnd.google-apps.spreadsheet'",pageToken,pageSize:1000,fields:'nextPageToken,files(id)',supportsAllDrives:true,includeItemsFromAllDrives:true});
 for(const f of data.files){const i=fingerprint.indexOf(createHash('sha256').update(f.id).digest('hex'));if(i>=0)found.set(i,f.id);}
 pageToken=data.nextPageToken;
}while(pageToken);
const result={books:[],oldGids:{}};
try{for(const [k,v] of Object.entries(JSON.parse(process.env.SHEET_CSV_URLS||'{}'))){const g=String(v).match(/[?&#]gid=(\d+)/);if(g)result.oldGids[k]=Number(g[1]);}}catch{}
for(const [i,spreadsheetId] of found){
 const {data}=await sheets.spreadsheets.get({spreadsheetId,fields:'sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)))'});
 const tabs=data.sheets.map(t=>({gid:t.properties.sheetId,title:t.properties.title,rows:t.properties.gridProperties?.rowCount}));
 // Only first row, and only tabs in already-authorized P&L books. No row data or links.
 const wanted=tabs.filter(t=>/артик|номен|эконом|справ|мапп|сцеп|глуб|товар|расход/i.test(t.title)||Object.values(result.oldGids).includes(t.gid));
 const ranges=wanted.map(t=>"'"+t.title.replaceAll("'","''")+"'!1:1");
 if(ranges.length){
  const res=await sheets.spreadsheets.values.batchGet({spreadsheetId,ranges,valueRenderOption:'FORMATTED_VALUE'});
  wanted.forEach((t,j)=>{t.headers=(res.data.valueRanges[j]?.values?.[0]||[]).slice(0,50);});
 }
 result.books.push({book:i,tabs});
}
const publicKey=Buffer.from('LS0tLS1CRUdJTiBQVUJMSUMgS0VZLS0tLS0KTUlJQklqQU5CZ2txaGtpRzl3MEJBUUVGQUFPQ0FROEFNSUlCQ2dLQ0FRRUFsYnhnNkNNVTRjbVg0WTNJQnd2ZQplT3luTDl3ZXVaTHJ4c2x4RmF5d0wraHF1OXlGc1lzbzk3R2grWkJYUW5CVTY0QTdDVGRXbG94UC9lMk5mb0NZClc2cG9mUGx6KzE0M3ZZUUZXd3p3RGlrandHNitpYzBxWHMwVnFkVHlwSUlGTTdhYnRiUWo0b3NWc3hJbHdZbEkKTVJNSGFWQ1Q3b2RIUFNIRmZVd21CK3Y1a1RRdTJtdVpjVDlSSGhGaDV2eElYU0piVmxGZ1g3TW9EeGwwMEloTApnYjU1VzZTUEZGUUNZRFB6SG80dkQ3THF6T0hzVXUvTU0zNUxKKzFjd2lHQnNqbHpyMG0rQ2dOL2g2eGdXQTNWCmo3N0NweEROWXdnUUVTNXJ3NFlKYkVZaGc5VVRKM2tva1FCSTRXc0NyVko3WGx1UWJDUlcrbUY4NHZMQUZGTk0KK1FJREFRQUIKLS0tLS1FTkQgUFVCTElDIEtFWS0tLS0tCg==','base64'),key=randomBytes(32),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
const encrypted=Buffer.concat([cipher.update(JSON.stringify(result),'utf8'),cipher.final()]);
const wrapped=publicEncrypt({key:publicKey,oaepHash:'sha256',padding:constants.RSA_PKCS1_OAEP_PADDING},key);
fs.writeFileSync('depth-inventory.enc.json',JSON.stringify({key:wrapped.toString('base64'),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:encrypted.toString('base64')}));
console.log('Encrypted tab inventory ready');

}
main().catch(e=>{console.error('Inventory failed: HTTP '+(Number(e.response?.status)||'unknown'));process.exit(1);});
