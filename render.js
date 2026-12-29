/* ═══════════ РЕНДЕР P&L ═══════════ */
/* ── Месяцы: мультивыбор + завершённость ── */
function monthCompleted(y,m){
  if(!y)return true;   /* «за всё время» — все месяцы полные */
  const n=new Date(), ny=n.getFullYear(), nm=n.getMonth()+1;
  return (y<ny)||(y===ny&&m<nm);
}
function monthsWithData(y){
  const s=new Set();
  /* в срезе «Всё время» год не фильтруем — иначе чипсы гаснут без причины */
  const anyY=(typeof grpMode!=='undefined'&&grpMode==='ym');
  for(const r of M.obshiy){ if((anyY||!y||r.y===y)&&(r.vyks||r.zaks||r.vykr||r.dost||r.hran||r.rek||r.perem)) s.add(r.m); }
  return s;
}
function renderMonthChips(){
  const y=+document.getElementById('fYear').value;
  const has=monthsWithData(y);
  const box=document.getElementById('fMonths'); if(!box)return;
  let h='';
  for(let m=1;m<=12;m++){
    const done=monthCompleted(y,m), on=selMonths.has(m), dim=!done;
    const cls=['mchip']; if(on)cls.push('on'); if(dim)cls.push('dim'); if(!has.has(m))cls.push('nodata');
    h+=`<button class="${cls.join(' ')}" onclick="toggleMonth(${m})" title="${dim?'месяц не завершён':''}">${MONTHS[m-1].slice(0,3)}</button>`;
  }
  box.innerHTML=h;
}
function toggleMonth(m){ if(selMonths.has(m))selMonths.delete(m); else selMonths.add(m); renderMonthChips(); render(); }
function monthsDone(){ const y=+document.getElementById('fYear').value; selMonths=new Set(); for(let m=1;m<=12;m++) if(monthCompleted(y,m)) selMonths.add(m); renderMonthChips(); render(); }
function monthsAll(){ selMonths=new Set(); renderMonthChips(); render(); }


let _t; function debouncedRender(){clearTimeout(_t);_t=setTimeout(render,250);}
function setGrp(g){grpMode=g;document.querySelectorAll('#grp button').forEach(b=>b.classList.toggle('on',b.dataset.g===g));renderMonthChips();render();}
/* Кнопка среза «Всё время»: строки = год-месяц по всей истории, в одном листе */
function ensureAllBtn(){
  const box=document.getElementById('grp'); if(!box)return;
  if(box.querySelector('[data-g="ym"]'))return;
  const proto=box.querySelector('button'); if(!proto)return;
  const b=document.createElement('button');
  b.className=proto.className.replace(/\bon\b/,'').trim();
  b.dataset.g='ym'; b.textContent='Всё время';
  b.title='Все месяцы всех лет одним списком, без фильтра по году';
  b.onclick=()=>setGrp('ym');
  box.appendChild(b);
}
function togglePY(){pyOn=!pyOn;document.getElementById('pyBtn').classList.toggle('act',pyOn);document.getElementById('pyBtn').textContent=pyOn?'✓ прошлый год':'＋ прошлый год';render();}

/* Кнопка «реальные цифры» — только для Ozon и Консолида.
   Создаётся рядом с «＋ прошлый год», разметку в index.html править не нужно. */
/* Светло-золотая прозрачная заливка для колонок «без Баллов» */
function ensureNbStyle(){
  if(document.getElementById('nbStyle'))return;
  const st=document.createElement('style'); st.id='nbStyle';
  st.textContent=`
    #matrix th.nb, #matrix td.nb{ background:rgba(212,175,55,.13); }
    #matrix tr:hover td.nb{ background:rgba(212,175,55,.20); }
    #matrix tr.total td.nb{ background:rgba(212,175,55,.24); }
    #matrix th.nb{ background:rgba(212,175,55,.20); }
    #matrix th.nb.hl, #matrix td.nb.hl{ background:rgba(212,175,55,.26); }`;
  document.head.appendChild(st);
}

function ensureOrdBtn(){
  /* Кнопка «＋ по дате заказа» убрана полностью (по запросу).
     Режим byOrder остаётся выключенным и недоступным из UI. */
  const b=document.getElementById('ordBtn'); if(b)b.remove();
}

function ensureOzBtn(){
  const py=document.getElementById('pyBtn'); if(!py)return;
  let b=document.getElementById('ozBtn');
  const need=(curCo==='OZON');   /* только Ozon: у Консолид база без баллов неоднозначна */
  if(!b&&need){
    b=document.createElement('button');
    b.id='ozBtn'; b.className=py.className;
    b.title='Пересчитывает те же колонки на «выручку без баллов» Ozon '
      +'(Выручка + Возврат + Программы партнёров, баллы за скидки исключены): '
      +'выручка, Ср.Чек, Ком%, ДРЛ%, ДРР%, Оп%, Ф%. Комиссия показывается реальной '
      +'(Вознаграждение − Баллы). Прибыль в ₽ не меняется. Отдельные колонки не добавляются.';
    b.textContent='＋ без Баллов';
    b.onclick=toggleNoBonus;
    py.parentNode.insertBefore(b,py.nextSibling);
  }
  if(b){ b.style.display=need?'':'none';
         b.classList.toggle('act',need&&typeof noBonus!=='undefined'&&noBonus);
         b.textContent=(need&&noBonus)?'✓ без Баллов':'＋ без Баллов'; }
}

/* Колонки: всегда основной набор. Режим «без Баллов» больше НЕ добавляет
   парные ᴮᴮ-колонки — вместо этого значения в тех же колонках пересчитываются
   на «выручку без баллов» (см. nbAdjustOz в render()). Только для Ozon. */
function activeCols(){ return COLS; }

/* Пересчёт одной строки P&L на «выручку без баллов» для Ozon.
   База R = Выручка с баллами − Баллы (партнёры остаются).
   Комиссия показывается реальной = Вознаграждение − Баллы (партнёры остаются в
   выручке, поэтому из комиссии их НЕ вычитаем). Суммы в ₽ (Пр.Опер, Пр.Факт и
   все расходы) не меняются: баллы уходят и из выручки, и из комиссии — прибыль
   та же, а таблица сходится. Меняются только выручка, комиссия и проценты. */
function nbAdjustOz(v){
  if(!v) return v;
  const R=v.vykr-v.bonus; // из одной округлённой суммы, как в Консолид
  const zakr=v.vyks?Math.round(R/v.vyks*v.zaks):0; /* заказ в той же базе без баллов */
  const kom=v.kom-v.bonus;                 /* реальная комиссия */
  return Object.assign({},v,{
    vykr:R, zakr, srchek:DIV(zakr,v.zaks),
    cena:DIV(R,v.vyks),
    kom:kom, komP:DIV(kom,R),
    drl:DIV(v.dost,R), drr:DIV(v.rek,R),
    dostP:DIV(v.dost,R), hranP:DIV(v.hran,R), drrSa:DIV(v.rek,R),
    pribOperP:DIV(v.pribOper,R), pribFactP:DIV(v.pribFact,R),
    bonusP:DIV(v.bonus,R)
    /* pribOper, pribFact, kom-как-число расходов и все ₽-суммы — без изменений */
  });
}
/* Универсальные подписи в навигации: «Комиссия ВБ» → «Комиссия», прочие ВБ → МП */
function fixNavLabels(){
  document.querySelectorAll('#tabs button, #tabs a, nav button, nav a').forEach(el=>{
    const t=(el.textContent||'').trim();
    if(/^Комиссия\s*(ВБ|WB)$/i.test(t)) el.textContent='Комиссия';
    else if(/\bВБ\b/.test(t)) el.textContent=t.replace(/\bВБ\b/g,'МП');
  });
}

function render(){
  if(!M.loaded)return;
  ensureNbStyle(); ensureOzBtn(); ensureOrdBtn(); ensureAllBtn(); ensureUnitTab(); ensureRevTab(); fixNavLabels();
  if(curTab!=='pl'){renderTab();return;}
  const y=+document.getElementById('fYear').value;
  const q=productFilterSummary();
  const slicerMonths=selMonths.size?[...selMonths].sort((a,b)=>a-b):[1,2,3,4,5,6,7,8,9,10,11,12];
  const searchOK=productFilter();

  /* строки в зависимости от среза */
  let rows=[];
  if(grpMode==='ym'){
    /* Строки = год-месяц по всей истории. Срез задаёт только РАЗБИВКУ:
       чипсы месяцев продолжают фильтровать, фильтр года — нет (в том и смысл среза). */
    const mset=new Set(slicerMonths);
    const seen=new Set();
    for(const r of M.obshiy){ if(!searchOK(r))continue; if(!mset.has(r.m))continue;
      if(r.vyks||r.zaks||r.vykr||r.dost||r.hran||r.rek||r.perem) seen.add(r.y+'-'+String(r.m).padStart(2,'0')); }
    rows=[...seen].sort().map(k=>{ const yy=+k.slice(0,4), mm=+k.slice(5);
      return {label:`${MONTHS[mm-1].slice(0,3)} ${yy}`,v:meas(yy,[mm],searchOK),py:null}; });
  } else if(grpMode==='month'){
    rows=slicerMonths.map(m=>({label:MONTHS[m-1],v:meas(y,[m],searchOK),py:(pyOn&&y)?meas(y-1,[m],searchOK):null}));
  } else {
    const dimOf = grpMode==='predmet'? (r=>predmetOf(r.paG)) : (r=>r.paG);
    const acc={},ord={}; const mset=new Set(slicerMonths);
    const ordMode=(typeof byOrder!=='undefined'&&byOrder);
    for(const r of M.obshiy){ if(!searchOK(r))continue;
      const d=dimOf(r);
      if(ordMode&&r.ordMs){ for(const kk in r.ordMs){ const om=r.ordMs[kk];
        if((!y||om.y===y)&&mset.has(om.m)){ acc[d]=(acc[d]||0)+om.vykr; } } }
      if((!y||r.y===y)&&mset.has(r.m)){ if(!ordMode)acc[d]=(acc[d]||0)+r.vykr; ord[d]=(ord[d]||0)+r.zaks; } }
    let dims=Object.keys(acc).sort((a,b)=>acc[b]-acc[a]);
    if(grpMode==='artikul'){
      /* Показываем ВСЕ артикулы. Схлопывание «<100 заказов → Прочее» убрано:
         оно прятало и мелочь, и артикулы с битым ключом, из-за чего проблемы
         в данных было не видно. */
      rows=dims.map(D=>({label:articleOf(D),v:meas(y,slicerMonths,r=>r.paG===D&&searchOK(r)),py:(pyOn&&y)?meas(y-1,slicerMonths,r=>r.paG===D&&searchOK(r)):null}));
    } else {
      rows=dims.map(D=>({label:D,v:meas(y,slicerMonths,r=>predmetOf(r.paG)===D&&searchOK(r)),py:(pyOn&&y)?meas(y-1,slicerMonths,r=>predmetOf(r.paG)===D&&searchOK(r)):null}));
    }
  }
  /* Итог повторяет выбранные месяцы. Кнопка «завершённые» уже
     исключает текущий месяц; вручную выбранный неполный месяц учитываем. */
  const totMonths=slicerMonths;
  const tot=(grpMode==='ym')
    ? {label:'Всего за всё время',v:meas(0,slicerMonths,searchOK),py:null}
    : {label:'Всего',v:meas(y,totMonths,searchOK),py:(pyOn&&y)?meas(y-1,totMonths,searchOK):null};

  /* Режим «без Баллов» (только Ozon): пересчитываем строки на выручку без баллов.
     Колонки не добавляются — меняются значения в тех же колонках. */
  if(typeof noBonus!=='undefined' && noBonus && curCo==='OZON'){
    rows.forEach(r=>{ r.v=nbAdjustOz(r.v); if(r.py)r.py=nbAdjustOz(r.py); });
    tot.v=nbAdjustOz(tot.v); if(tot.py)tot.py=nbAdjustOz(tot.py);
  }

  /* max для баров */
  const CL=activeCols();
  const mx={};CL.filter(c=>c.bar).forEach(c=>mx[c.k]=Math.max(1,...rows.map(r=>Math.abs(r.v[c.k]))));

  /* header */
  const firstCol = grpMode==='ym'?'Период':grpMode==='month'?'Месяц':grpMode==='predmet'?'Предмет':'Артикул';
  let h='<thead><tr><th>'+firstCol+'</th>';
  CL.forEach(c=>{ h+=`<th class="${(c.hl?'hl ':'')+(c.nb?'nb':'')}" title="${c.t||c.l}">${c.l}</th>`; if(pyOn)h+=`<th class="py${c.nb?' nb':''}" title="${c.l} за прошлый год">${c.l} ᴾʸ</th>`; });
  h+='</tr></thead><tbody>';

  const cell=(c,v,isPY)=>{
    const val=v[c.k]; let inner=c.f(val);
    let cls=(c.hl?'hl ':'')+(isPY?'py ':'')+(c.nb?'nb ':'');
    if((c.k==='pribFact'||c.k==='nbPribFact')&&!isPY)cls+=val>0?'pos ':val<0?'neg ':'';
    let bar='';
    if(c.bar&&!isPY){ const w=Math.abs(val)/mx[c.k]*100; const col=c.bar==='bl'?'bl':(val>=0?'g':'r'); bar=`<span class="bar ${col}" style="width:${w}%"></span>`; }
    return `<td class="${cls.trim()}">${bar}<span class="v">${inner}</span></td>`;
  };
  const y2=+document.getElementById('fYear').value;
  const rowHtml=(r,isTot)=>{
    const empty=!isTot&&r.v.vyks===0&&r.v.zaks===0&&r.v.vykr===0;
    const incomplete=!isTot&&grpMode==='month'&&(()=>{const mi=MONTHS.indexOf(r.label)+1;return mi>0&&!monthCompleted(y2,mi);})();
    let s=`<tr class="${isTot?'total':''} ${empty?'empty':''} ${incomplete?'incomplete':''}"><td title="${r.label}${incomplete?' — месяц не завершён, данные включены в итог':''}">${r.label}${incomplete?' <span class=\'inctag\'>идёт</span>':''}</td>`;
    CL.forEach(c=>{ s+=cell(c,r.v,false); if(pyOn)s+=cell(c,r.py,true); });
    return s+'</tr>';
  };
  rows.forEach(r=>h+=rowHtml(r,false)); h+=rowHtml(tot,true); h+='</tbody>';
  document.getElementById('matrix').innerHTML=h;
  if(typeof enableSort==='function')enableSort(document.getElementById('matrix').parentNode||document);
  renderOzLines();   /* построчные начисления Ozon под таблицей P&L */

  /* KPI: сравнение прибыли за тот же набор выбранных месяцев год к году.
     При неполном текущем месяце база прошлого года — его полный месяц. */
  const canCompare=!!y&&grpMode!=='ym';
  const prvPeriod=canCompare?meas(y-1,totMonths,searchOK).pribFact:0;
  const yoy2=prvPeriod?(tot.v.pribFact-prvPeriod)/Math.abs(prvPeriod):null;
  const monthShort=m=>MONTHS[m-1].slice(0,3).toLowerCase();
  const contiguous=totMonths.every((m,i)=>!i||m===totMonths[i-1]+1);
  const periodLabel=totMonths.length===1?monthShort(totMonths[0])
    :contiguous&&totMonths.length>1?monthShort(totMonths[0])+'–'+monthShort(totMonths.at(-1)):'выбранные месяцы';
  const perLabel=`к ${y-1} (${periodLabel})`;
  const incompleteComparison=canCompare&&totMonths.some(m=>!monthCompleted(y,m))
    ?'Текущий месяц неполный; сравнение с полным соответствующим месяцем прошлого года.':'';
  const kpi=[
    {l:'Выручка (Выкуп,руб)',v:fi(tot.v.vykr),c:'revenue-value'},
    {l:'Прибыль.Факт (асс.)',v:fi(tot.v.pribFact),c:tot.v.pribFact>=0?'g':'r',d:yoy2!=null?`<span title="${incompleteComparison}"><span class="${yoy2>=0?'du':'dd'}">${yoy2>=0?'▲':'▼'} ${fp1(Math.abs(yoy2))}</span> ${perLabel}</span>`:''},
    {l:'Рентабельность (асс.)',v:fp(tot.v.pribFactP),c:tot.v.pribFactP>=0?'g':'r'},
    {l:'Выкуп %',v:fp(tot.v.vkp),c:'neutral'}
  ];
  document.getElementById('kpi').innerHTML=kpi.map(k=>`<div class="mc"><div class="ml">${k.l}</div><div class="mv ${k.c||''}">${k.v}</div>${k.d?`<div class="md">${k.d}</div>`:''}</div>`).join('');
  document.getElementById('matrixTtl').textContent = grpMode==='ym'?'P&L за всё время (по месяцам)':grpMode==='month'?'P&L по месяцам':grpMode==='predmet'?'P&L по предметам':'P&L по артикулам';
  const msLbl=selMonths.size&&selMonths.size<12?' · '+[...selMonths].sort((a,b)=>a-b).map(m=>MONTHS[m-1].slice(0,3)).join(','):'';
  const ymLbl=(grpMode==='ym')?('вся история'+(selMonths.size&&selMonths.size<12
      ?' · только '+[...selMonths].sort((a,b)=>a-b).map(m=>MONTHS[m-1].slice(0,3)).join(','):'')):'';
  const ordLbl=(typeof byOrder!=='undefined'&&byOrder&&curCo!=='OZON')?' · по дате заказа':'';
  const ozLbl=curCo==='CONS'?' · Ozon без баллов':((curCo==='OZON')&&typeof noBonus!=='undefined'&&noBonus)?' · выручка без баллов':'';
  const estimatedQty=M.obshiy.reduce((n,r)=>n+(r.peremEst&&(!y||grpMode==='ym'||r.y===y)&&totMonths.includes(r.m)&&searchOK(r)?r.vyks:0),0);
  const costLbl=estimatedQty?' · себестоимость оценочная у '+fi(estimatedQty)+' шт.':'';
  document.getElementById('matrixSub').textContent=(ymLbl||(y?`год ${y}${msLbl}`:`за всё время${msLbl}`))+(q?' · '+q:'')+ordLbl+ozLbl+costLbl;
  updateFilterInfo();

  scheduleFit();                       /* вписать таблицу в ширину экрана */

}

/* Все таблицы вписываются по своей естественной ширине. При слишком
   узком экране — карточки строк с подписями, а не боковой скролл
   или крошечный шрифт. Сохраняются исходные ячейки, итоги и сортировка. */
const FIT_MIN=0.76;
function fitScale(natW,avail,min=FIT_MIN){
  if(!natW||!avail)return {scale:1,mode:'none'};
  const s=avail/natW;
  return s>=1?{scale:1,mode:'none'}:s>=min?{scale:s,mode:'fit'}:{scale:1,mode:'cards'};
}
/* One metric classifier for every table. It also handles unit, PY and
   the waterfall's row-based measures. Ratios other than margin stay neutral. */
function metricRole(label){
  const t=String(label||'').trim().replace(/[▲▼]\s*$/,'').replace(/\s*[ᴾ][ʸ]\s*$/,'').trim();
  if(/^(?:Пр\s*\.?\s*(?:Факт|Опер)|Прибыль|Чистая прибыль|Ф%|Оп%|Рентабельность|YTD)/i.test(t))return 'profit';
  if(/%|выкупаемость/i.test(t))return '';
  if(/^Заказ|^Ср\.Чек (?:Заказа|PY)|^Розничн/i.test(t))return 'order';
  if(/^(?:Выкуп|Выручка|Реализовано|Возврат выручки|Цена \(Выкуп\)|Ср\.Чек$|К перечисл)/i.test(t))return 'revenue';
  if(/^(?:Реклама|Рекл\.МП|Блогеры|Удерж\.МП|Adv\.)/i.test(t))return 'ad';
  if(/^(?:Д[о]?ставка|Логистика|Хранен|Log\.|Stock\.)/i.test(t))return 'logistics';
  if(/^(?:Пост|Акруалс|Fix\.)/i.test(t))return 'fixed';
  if(/^(?:Компенсац|Компенс|Партнёры)/i.test(t))return 'credit';
  if(/^(?:Ком(?:иссия|\.|$)|ВВ без НДС|НДС ВВ|Эквайр|ПВЗ|Вознаграждение|Ozon номинал|Ozon нетто)/i.test(t))return 'commission';
  return '';
}
function metricClass(role,n){
  if(!role||n===null||!Number.isFinite(n))return '';
  if(role==='profit')return n<0?'loss-value':'profit-value';
  if(role==='commission')return n<0?'credit-value':'commission-value';
  return role+'-value';
}
const METRIC_CLASSES=['money-positive','money-negative','order-value','revenue-value','buyout-value','ad-value','logistics-value','fixed-value','commission-value','credit-value','profit-value','loss-value'];
function labelTableCells(tb){
  const head=tb.tHead?.rows[0];if(!head)return;
  const labels=[...head.cells].map(th=>th.textContent.replace(/[▲▼]\s*$/,'').trim());
  const byRow=labels[0]==='Показатель';
  const ozLines=labels[2]==='Куда учтено';
  for(const body of tb.tBodies)for(const row of body.rows){
    const rowRole=byRow?metricRole(row.cells[0]?.textContent):'';
    [...row.cells].forEach((td,i)=>{
      if(!i)return;
      const title=labels[i]||'';td.dataset.label=title;
      td.classList.remove(...METRIC_CLASSES);
      const rawOzon=ozLines&&title==='Сумма, ₽';
      const role=rawOzon?metricRole(row.cells[2]?.textContent):byRow&&title.includes('%')?'':rowRole||metricRole(title);
      const n=sortVal(td);const signed=role==='commission'&&n!==null?(rawOzon?Math.abs(n):byRow?-n:n):n;const cls=metricClass(role,signed);if(cls)td.classList.add(cls);
    });
  }
}
function fitAllTables(){
  const tables=[...document.querySelectorAll('.sw > table')].filter(tb=>tb.getClientRects().length);
  // Сначала сбросить ширину/zoom у всех, затем один проход замеров.
  for(const tb of tables){
    tb.parentElement.classList.remove('table-cards');
    labelTableCells(tb);
    tb.style.zoom='';
  }
  const sizes=tables.map(tb=>({tb,avail:Math.max(1,tb.parentElement.parentElement.clientWidth-4),natW:Math.ceil(tb.getBoundingClientRect().width)}));
  for(const {tb,avail,natW} of sizes){
    const fit=fitScale(natW,avail);
    if(fit.mode==='cards'){
      tb.parentElement.classList.add('table-cards');
    }else if(fit.mode==='fit'){
      tb.style.zoom=fit.scale;
      // Guard against layout rounding and differing font metrics.
      const actual=tb.getBoundingClientRect().width;
      if(actual>avail+.5){
        const scale=fit.scale*avail/actual;
        if(scale<FIT_MIN){tb.style.zoom='';tb.parentElement.classList.add('table-cards');}
        else tb.style.zoom=scale;
      }
    }
  }
  checkPlotLabels();
}
/* Final physical check after font loading; priority is already encoded
   in SVG text order. Remove only labels that actually collide. */
function checkPlotLabels(){
  for(const svg of document.querySelectorAll('.plot')){
    if(!svg.getClientRects().length)continue;
    const used=[];
    const labels=[...svg.querySelectorAll('.data-label')];
    for(const label of labels)label.style.display='';
    for(const label of labels){
      const b=label.getBBox(),box={left:b.x-1,right:b.x+b.width+1,top:b.y-1,bottom:b.y+b.height+1};
      if(used.some(a=>a.left<box.right&&a.right>box.left&&a.top<box.bottom&&a.bottom>box.top))label.style.display='none';
      else used.push(box);
    }
  }
}
let _fitRAF=null,_fitBound=false;
function scheduleFit(){
  if(!_fitBound){
    _fitBound=true;window.addEventListener('resize',scheduleFit);
    if(document.fonts?.ready)document.fonts.ready.then(scheduleFit);
  }
  if(_fitRAF!==null)cancelAnimationFrame(_fitRAF);
  _fitRAF=requestAnimationFrame(()=>{_fitRAF=null;fitAllTables();});
}

/* ═══════════ НАЧИСЛЕНИЯ OZON ПОСТРОЧНО ═══════════
   Показываем, за что именно Ozon списал: тип начисления и группа услуг — как их
   отдаёт сам Ozon, — плюс колонка «куда учтено» (в какую статью P&L строка легла).
   Ничего не пересчитывает: это просмотр исходных начислений.
   Виден только для Ozon, под основной таблицей P&L. */
function ozLinesData(){
  return (M.co&&M.co.OZON&&M.co.OZON.ozLines)||M.ozLines||[];
}
function ensureOzBox(){
  let b=document.getElementById('ozBox'); if(b)return b;
  const mx=document.getElementById('matrix'); if(!mx)return null;
  const host=(mx.closest&&mx.closest('.sec'))||mx.parentNode; if(!host||!host.parentNode)return null;
  b=document.createElement('div'); b.id='ozBox';
  host.parentNode.insertBefore(b,host.nextSibling);
  return b;
}
function renderOzLines(){
  const box=ensureOzBox(); if(!box)return;
  if(curCo!=='OZON'){ box.innerHTML=''; return; }
  if(anyProductFilter()){ box.innerHTML='<div class="sm2">Начисления Ozon по типам доступны без товарных фильтров: отчёт не содержит разбивку по артикулам.</div>'; return; }   /* только Ozon; на Консолид не показываем */
  const src=ozLinesData();
  if(!src.length){ box.innerHTML=''; return; }

  const y=+document.getElementById('fYear').value;
  const mset=selMonths.size?selMonths:new Set([1,2,3,4,5,6,7,8,9,10,11,12]);
  const rows=src.filter(L=>(!y||L.y===y)&&mset.has(L.m));

  /* сворачиваем месяцы: строка = группа + тип начисления */
  const agg={};
  rows.forEach(L=>{ const k=L.grp+'|'+L.typ;
    const a=agg[k]||(agg[k]={grp:L.grp,typ:L.typ,buck:L.buck,sum:0,n:0,qty:0});
    a.sum+=L.sum; a.n+=L.n; a.qty+=L.qty; });
  const list=Object.values(agg).sort((a,b)=>Math.abs(b.sum)-Math.abs(a.sum));
  if(!list.length){ box.innerHTML=''; return; }

  const tot=list.reduce((s,a)=>s+a.sum,0);
  const per=y?`год ${y}`:'за всё время';
  const ms=(selMonths.size&&selMonths.size<12)?' · '+[...selMonths].sort((a,b)=>a-b).map(m=>MONTHS[m-1].slice(0,3)).join(','):'';
  /* «(по группе)» — тип не в справочнике типов, отнесён по группе услуг */
  const bcls=b=>/группе/.test(b||'')?' style="opacity:.75"':'';
  let h='<thead><tr><th>Группа услуг</th><th>Тип начисления</th><th title="в какую статью P&L попала строка">Куда учтено</th>'
    +'<th title="сколько строк в отчёте Ozon">Строк</th><th>Кол-во</th><th>Сумма, ₽</th><th>% от итога</th></tr></thead><tbody>';
  list.forEach(a=>{
    h+=`<tr><td>${a.grp||'—'}</td><td title="${a.typ}">${a.typ||'—'}</td>`
      +`<td${bcls(a.buck)}>${a.buck||'—'}</td>`
      +`<td>${fi(a.n)}</td><td>${a.qty?fi(a.qty):'—'}</td>`
      +`<td class="${metricClass(metricRole(a.buck),metricRole(a.buck)==='commission'?Math.abs(a.sum):a.sum)}">${fi(a.sum)}</td>`
      +`<td class="hl">${tot?((Math.abs(a.sum)/Math.abs(tot))*100).toFixed(1).replace('.',',')+'%':'—'}</td></tr>`;
  });
  h+=`<tr class="total"><td>Всего</td><td></td><td></td><td>${fi(list.reduce((s,a)=>s+a.n,0))}</td><td></td>`
    +`<td>${fi(tot)}</td><td class="hl">100%</td></tr></tbody>`;
  box.innerHTML=section('Начисления Ozon построчно · '+per+ms,
    'как их отдаёт Ozon: тип начисления и группа услуг · колонка «куда учтено» — в какую статью P&L строка попала · '
    +'приписка «(по группе)» = типа нет в списке, отнесён по группе услуг',h);
  if(typeof enableSort==='function')enableSort(box);
}

