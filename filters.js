/* Общие фильтры товара для всех вкладок. Группа = «Кратко» из номенклатуры
   монитора. Финансовая модель остаётся на уровне paG (предмет + глубина). */
const NOMEN_URLS=["https://docs.google.com/spreadsheets/d/e/2PACX-1vRv2VuvAbmweu5Q_5cj-zoss2s3RoFMwKfK2z6tp22oG7FFfNGvoR8LYAyv56tvnvdJc6wouLBaYpph/pub?gid=612792464&single=true&output=csv","https://docs.google.com/spreadsheets/d/e/2PACX-1vS4upRNoJpKgaEClkUgzfEBePMDEIYNBNHGO-iV5wqa0lzZPh1wLKuRw-fC2XDyc-kixxFbq4nPbKh9/pub?gid=612792464&single=true&output=csv"];
const FILTER_TYPES=['subject','group','article'];
const FILTER_LABELS={subject:'Предмет',group:'Группа',article:'Артикул'};
const FILTER_EMPTY={subject:'Все предметы',group:'Все группы',article:'Все артикулы'};
const FILTER_NOGROUP='(без группы)';
const FILTER_AMBIGUOUS='(несколько групп)';
const filterState=new Map();
let nomenGroups=new Map(), nomenStatus='loading', filterCatalog=new Map(), nomenLoading=null;
const filterNorm=s=>String(s??'').trim().toLowerCase();
const filterArtNorm=s=>filterNorm(s).replace(/[авеёкмнорстух]/g,c=>({'а':'a','в':'b','е':'e','ё':'e','к':'k','м':'m','н':'h','о':'o','р':'p','с':'c','т':'t','у':'y','х':'x'})[c]);
function selections(){
  if(!filterState.has(curCo))filterState.set(curCo,{subject:new Set(),group:new Set(),article:new Set()});
  return filterState.get(curCo);
}
function anyProductFilter(){return FILTER_TYPES.some(k=>selections()[k].size);}
function parseNomenGroups(csv){
  const rows=parseCSV(csv); if(!rows.length)throw Error('Пустой справочник');
  const headers=rows[0].map(h=>filterNorm(h.replace(/^\uFEFF/,'')));
  const find=(...names)=>names.map(n=>headers.indexOf(n)).find(i=>i>=0)??-1;
  const ai=find('артикул поставщика','артикул продавца','артикул'),gi=find('кратко','группа');
  if(ai<0||gi<0)throw Error('Нет колонок «Артикул» / «Кратко»');
  const map=new Map();
  for(const r of rows.slice(1)){
    const a=filterArtNorm(r[ai]),g=String(r[gi]||'').trim();
    if(a&&g&&!map.has(a))map.set(a,g); // как в мониторе: первая непустая группа
  }
  return map;
}
function buildFilterCatalog(){
  const aliases=new Map();
  const add=(k,a)=>{
    if(!k||!a)return;
    if(!aliases.has(k))aliases.set(k,new Set());
    aliases.get(k).add(a);
  };
  for(const a of Object.values(M.artByPaG||{})){
    if(!a)continue;
    for(const k of [a.paG,a.paP]){
      add(k,a.post);add(k,a.glub);
    }
  }
  filterCatalog=new Map();
  const keys=new Set((M.obshiy||[]).map(r=>r.paG).filter(Boolean));
  for(const r of M.acruals||[])if(r.paG)keys.add(r.paG);
  for(const key of keys){
    const d=M.artByPaG?.[key], names=aliases.get(key)||new Set();
    if(d?.post)names.add(d.post);
    if(d?.glub)names.add(d.glub);
    if(!names.size)names.add(String(key).replace(/^#/,''));
    const groups=new Set([...names].map(a=>nomenGroups.get(filterArtNorm(a))).filter(Boolean));
    const subject=d?.pnew||d?.predmet||'(без предмета)';
    const group=groups.size===1?[...groups][0]:groups.size>1?FILTER_AMBIGUOUS:FILTER_NOGROUP;
    const article=(d?.paP===key&&d.paP!==d.paG?d.post:d?.glub)||d?.post||String(key);
    filterCatalog.set(key,{subject,group,article:key,label:article,search:[key,...names].join(' ')});
  }
}
function filterMatches(meta,skip){
  const selected=selections();
  return FILTER_TYPES.every(k=>k===skip||!selected[k].size||selected[k].has(meta[k]));
}
function productFilter(){
  // Снимок набора paG: один быстрый lookup на строку, без перестройки
  // справочника внутри каждой финансовой меры.
  const allowed=anyProductFilter()?new Set([...filterCatalog].filter(([,m])=>filterMatches(m)).map(([k])=>k)):null;
  const fn=r=>!allowed||allowed.has(r.paG);
  fn.agg=true;
  return fn;
}
function productFilterSummary(){
  const selected=selections();
  return FILTER_TYPES.flatMap(k=>[...selected[k]].map(v=>k==='article'?(filterCatalog.get(v)?.label||v):v)).join(', ');
}
function filterOptions(kind){
  const map=new Map();
  for(const m of filterCatalog.values()){
    if(!filterMatches(m,kind))continue;
    if(kind==='article'){
      map.set(m.article,{v:m.article,label:m.label,detail:m.subject,search:m.search});
    }else{
      const v=m[kind];
      map.set(v,{v,label:v,detail:'',search:v});
    }
  }
  return [...map.values()].sort((a,b)=>a.label.localeCompare(b.label,'ru')||a.v.localeCompare(b.v,'ru'));
}
function updateFilterInfo(){
  const el=document.getElementById('fInfo');
  if(!el)return;
  const n=M.obshiy.length;
  el.textContent=(curCo==='CONS'?'Ozon без баллов · ':'')+(anyProductFilter()?'Строк: '+M.obshiy.filter(productFilter()).length+' из '+n:'Строк: '+n);
}
function closeFilterLists(except){
  document.querySelectorAll('.product-field').forEach(f=>{
    if(f.dataset.kind===except)return;
    f.querySelector('.product-options').hidden=true;
    f.querySelector('input').setAttribute('aria-expanded','false');
  });
}
function showFilterOptions(kind){
  const field=document.querySelector('.product-field[data-kind="'+kind+'"]');
  if(!field)return;
  const input=field.querySelector('input'), list=field.querySelector('.product-options');
  closeFilterLists(kind);list.replaceChildren();
  const q=filterNorm(input.value), selected=selections()[kind];
  const options=filterOptions(kind).filter(o=>!selected.has(o.v)&&(filterNorm(o.search+' '+o.label).includes(q)||(kind==='article'&&filterArtNorm(o.search).includes(filterArtNorm(q))))).slice(0,40);
  if(!options.length){
    const n=document.createElement('div');n.className='product-empty';
    n.textContent=kind==='group'&&nomenStatus==='loading'?'Загружаем справочник…':'Нет совпадений';
    list.append(n);
  }
  for(const o of options){
    const b=document.createElement('button');b.type='button';b.className='product-option';
    b.textContent=o.label;
    if(o.detail){const d=document.createElement('small');d.textContent=o.detail;b.append(d);}
    b.addEventListener('click',()=>{selected.add(o.v);input.value='';applyProductFilters();document.querySelector('.product-field[data-kind="'+kind+'"] input')?.focus();});
    list.append(b);
  }
  list.hidden=false;input.setAttribute('aria-expanded','true');
}
function renderProductFilters(){
  const host=document.getElementById('productFilters');if(!host)return;
  host.replaceChildren();
  const selected=selections();
  for(const kind of FILTER_TYPES){
    const field=document.createElement('div');field.className='product-field';field.dataset.kind=kind;
    const label=document.createElement('label');label.htmlFor='filter-'+kind;label.textContent=FILTER_LABELS[kind];field.append(label);
    const box=document.createElement('div');box.className='product-picker';
    for(const v of selected[kind]){
      const chip=document.createElement('button');chip.type='button';chip.className='product-chip';
      chip.textContent=(kind==='article'?(filterCatalog.get(v)?.label||v):v)+' ×';
      chip.title='Убрать: '+v;chip.addEventListener('click',()=>{selected[kind].delete(v);applyProductFilters();});
      box.append(chip);
    }
    const input=document.createElement('input');input.id='filter-'+kind;input.autocomplete='off';
    input.placeholder=selected[kind].size?'+ ещё':(kind==='group'&&nomenStatus==='loading'?'Загрузка групп…':FILTER_EMPTY[kind]);
    if(kind==='group'&&nomenStatus==='loading')input.disabled=true;
    input.setAttribute('aria-expanded','false');input.setAttribute('aria-controls','options-'+kind);
    input.addEventListener('focus',()=>showFilterOptions(kind));input.addEventListener('input',()=>showFilterOptions(kind));
    input.addEventListener('keydown',e=>{
      if(e.key==='Escape'){closeFilterLists();input.blur();}
      if(e.key==='ArrowDown'){e.preventDefault();showFilterOptions(kind);field.querySelector('.product-option')?.focus();}
      if(e.key==='Enter'){e.preventDefault();field.querySelector('.product-option')?.click();}
    });
    box.append(input);field.append(box);
    const list=document.createElement('div');list.id='options-'+kind;list.className='product-options';list.hidden=true;list.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();input.focus();closeFilterLists();}if(e.key==='ArrowDown'){e.preventDefault();e.target.nextElementSibling?.focus();}if(e.key==='ArrowUp'){e.preventDefault();if(e.target.previousElementSibling)e.target.previousElementSibling.focus();else input.focus();}});field.append(list);
    host.append(field);
  }
  const reset=document.createElement('button');reset.type='button';reset.className='b filter-reset';reset.textContent='Сбросить';
  reset.disabled=!anyProductFilter();reset.addEventListener('click',()=>{FILTER_TYPES.forEach(k=>selected[k].clear());applyProductFilters();});host.append(reset);
  if(nomenStatus==='partial'||nomenStatus==='error'){
    const warning=document.createElement('span');warning.className='filter-note';
    warning.textContent=nomenStatus==='partial'?'Справочник групп загружен частично':'Группы недоступны';
    warning.title='Номенклатура монитора не загрузилась полностью. Обновите страницу для повторной попытки.';host.append(warning);
  }
  updateFilterInfo();
}
function applyProductFilters(){renderProductFilters();render();}
function refreshProductFilters(){buildFilterCatalog();renderProductFilters();}
async function loadProductGroups(){
  if(nomenLoading)return nomenLoading;
  nomenLoading=(async()=>{
    const result=await Promise.allSettled(NOMEN_URLS.map(async url=>{
      const r=await fetch(url,{signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('HTTP '+r.status);
      return parseNomenGroups(await r.text());
    }));
    nomenGroups=new Map();
    for(const x of result)if(x.status==='fulfilled')for(const [a,g] of x.value)if(!nomenGroups.has(a))nomenGroups.set(a,g);
    const ok=result.filter(x=>x.status==='fulfilled').length;
    nomenStatus=ok===result.length?'ready':ok?'partial':'error';
    if(M.loaded){refreshProductFilters();if(anyProductFilter())render();}
  })();
  return nomenLoading;
}
document.addEventListener('click',e=>{if(!e.target.closest('.product-field'))closeFilterLists();});
