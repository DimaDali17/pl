/* ═══════════ ВКЛАДКИ ═══════════ */
function switchCo(c){
  curCo=c; applyCompany();
  const yl=document.getElementById('fYear'); const cur=yl.value;
  yl.innerHTML=M.years.map(y=>`<option>${y}</option>`).join('')+'<option value="0">За всё время</option>';
  if(cur==='0'||M.years.includes(+cur))yl.value=cur;
  refreshProductFilters();
  renderMonthChips();
  if(curTab==='pl')render(); else renderTab();
}
function tab(p){ curTab=p; document.querySelectorAll('#tabs .tab').forEach(t=>t.classList.toggle('on',t.dataset.p===p));
  ensureUnitTab(); ensureRevTab();
  ['pl','unit','rev','profit','adv','log','fix','check','razbor','komwb','insights'].forEach(x=>{
    const pg=document.getElementById('page-'+x); if(pg)pg.style.display=(x===p?'block':'none'); });
  document.getElementById('grpWrap').style.display=p==='pl'?'flex':'none';
  document.getElementById('pyWrap').style.display=p==='pl'?'flex':'none';
  if(M.loaded){ if(p==='pl')render(); else renderTab(); }
}
function monthTable(cols,y,q,months){
  const searchOK=productFilter();
  const rowM = months||[1,2,3,4,5,6,7,8,9,10,11,12]; const allM=[1,2,3,4,5,6,7,8,9,10,11,12];
  let h='<thead><tr><th>Месяц</th>'+cols.map(c=>`<th title="${c.t||c.l}">${c.l}</th>`).join('')+'</tr></thead><tbody>';
  rowM.forEach(m=>{ h+=`<tr><td>${MONTHS[m-1]}</td>`+cols.map(c=>`<td>${c.fn([m],searchOK)}</td>`).join('')+'</tr>'; });
  h+=`<tr class="total"><td>${months&&months.length<12?'Итог':'Всего'}</td>`+cols.map(c=>`<td>${c.fn(rowM,searchOK)}</td>`).join('')+'</tr></tbody>';
  return h;
}
/* разрез по предметам / артикулам (артикулы <100 заказов → «Прочее») */
function breakdownTable(cols,y,q,dim,months){
  const searchOK=productFilter();
  const mset=new Set(months||[1,2,3,4,5,6,7,8,9,10,11,12]);
  const acc={},ord={};
  for(const r of M.obshiy){ if((y&&r.y!==y)||!mset.has(r.m)||!searchOK(r))continue; const d=dim==='predmet'?predmetOf(r.paG):r.paG; acc[d]=(acc[d]||0)+r.vykr; ord[d]=(ord[d]||0)+r.zaks; }
  let dims=Object.keys(acc).sort((a,b)=>acc[b]-acc[a]); let rows;
  const mArr=[...mset];
  if(dim==='artikul'){ const big=dims.filter(d=>ord[d]>=100),small=dims.filter(d=>ord[d]<100);
    rows=big.map(D=>({label:articleOf(D),filt:r=>r.paG===D&&searchOK(r)}));
    if(small.length){const sset=new Set(small);rows.push({label:`Прочее (${small.length} арт. <100)`,filt:r=>sset.has(r.paG)&&searchOK(r)});}
  } else { rows=dims.map(D=>({label:D,filt:r=>predmetOf(r.paG)===D&&searchOK(r)})); }
  cols=cols.filter(c=>!c.noBreak);
  const head=dim==='predmet'?'Предмет':'Артикул';
  let h=`<thead><tr><th>${head}</th>`+cols.map(c=>`<th title="${c.t||c.l}">${c.l}</th>`).join('')+'</tr></thead><tbody>';
  rows.forEach(r=>{ h+=`<tr><td title="${r.label}">${r.label}</td>`+cols.map(c=>`<td>${c.fn(mArr,r.filt)}</td>`).join('')+'</tr>'; });
  h+=`<tr class="total"><td>Всего</td>`+cols.map(c=>`<td>${c.fn(mArr,searchOK)}</td>`).join('')+'</tr></tbody>';
  return h;
}
function section(ttl,sub,tableHtml){return `<div class="sec"><div class="sh"><div class="st">${ttl}</div><div class="sm2">${sub||''}</div></div><div class="sw"><table>${tableHtml}</table></div></div>`;}
function tabTables(el,chart,title,sub,cols,y,q,months){
  const per = months&&months.length<12? ' · '+MONTHS[months[0]-1] : '';
  el.innerHTML=chart
    +section(`${title} по месяцам · ${y}`,sub,monthTable(cols,y,q,months))
    +section(`${title} по предметам · ${y}${per}`,'',breakdownTable(cols,y,q,'predmet',months))
    +section(`${title} по артикулам · ${y}${per}`,'артикулы <100 заказов → «Прочее»',breakdownTable(cols,y,q,'artikul',months));
}
const kf=v=>!v?'':(Math.abs(v)>=1000?Math.round(v/1000)+'к':Math.round(v));
/* «красивый» потолок шкалы: наименьшее из {1,2,2.5,5,10}·10^k, что ≥ x — чтобы цена деления была ровной */
function niceCeil(x){ x=Math.abs(x); if(!isFinite(x)||x<=0)return 1;
  const p=Math.pow(10,Math.floor(Math.log10(x))), f=x/p;
  const nf=f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10; return nf*p; }
/* пропорциональный график: столбцы (левая шкала) + линия (правая шкала).
   Оси подписаны, шкалы размечены (5 делений с ценой деления), метки значений — каждая 5-я + последняя.
   o.leftTitle / o.rightTitle — подписи осей; o.barFmt / o.lineFmt — формат столбцов / линии. */
/* One label layout for every graph. Keep larger-priority series first, then
   try alternative vertical positions; omit only a label that cannot fit.
   Every value remains available in the SVG title (even dense history). */
const plotEsc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
function positionPlotLabels(candidates,bounds){
  const done=[];
  const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
  for(const c of [...candidates].sort((a,b)=>(b.priority||0)-(a.priority||0)||a.x-b.x)){
    const size=c.size||10,text=String(c.text||''),note=c.note?' ('+c.note+')':'';
    if(!text)continue;
    // Conservative width: covers the numeric labels at Comfortaa and fallback fonts.
    const width=Math.max(9,Array.from(text).length*size*.70+Array.from(note).length*size*.60+5);
    if(width>bounds.right-bounds.left)continue;
    const x=Math.max(bounds.left+width/2,Math.min(bounds.right-width/2,c.x));
    for(const dy of [0,-13,13,-26,26,-39]){
      const y=c.y+dy,box={left:x-width/2,right:x+width/2,top:y-size-3,bottom:y+4};
      if(box.top<bounds.top||box.bottom>bounds.bottom||done.some(d=>overlaps(box,d.box)))continue;
      done.push({...c,x,y,box});break;
    }
  }
  return done;
}
function plotLabels(candidates,bounds){
  return positionPlotLabels(candidates,bounds).map(c=>`<text class="data-label" x="${c.x.toFixed(1)}" y="${c.y.toFixed(1)}" text-anchor="middle" font-size="${c.size||10}" fill="${c.fill||'var(--ink2)'}" font-weight="${c.weight||600}">${plotEsc(c.text)}${c.note?`<tspan font-size="8" fill="var(--ink3)" font-weight="500"> (${plotEsc(c.note)})</tspan>`:''}</text>`).join('');
}
function chartBL(labels,bars,line,o={}){
  const n=labels.length,W=n>20?1120:800,H=255,pL=58,pR=58,pT=25,pB=34,iw=W-pL-pR,ih=H-pT-pB,bw=iw/Math.max(1,n);
  const bars2=o.bars2||null,values=bars.concat(bars2||[]),minVal=Math.min(0,...values),maxVal=Math.max(0,...values);
  const maxB=o.lineSigned&&maxVal===0&&minVal<0?0:niceCeil(Math.max(1,maxVal));
  const minB=minVal<0?-niceCeil(-minVal):0,range=(maxB-minB)||1;
  const by=v=>pT+ih*(maxB-v)/range,zero=by(0);
  const validLine=v=>Number.isFinite(v)&&(o.lineSigned||v>0);
  const lv=line.filter(validLine),hasLine=lv.length>0;
  let maxL=niceCeil(lv.length?Math.max(0,...lv):1),minL=0;
  if(o.lineSigned){
    const high=Math.max(0,...lv),low=Math.min(0,...lv);
    // Match the zero baseline of the two axes when the same sign range permits it.
    if(minB<0&&maxB>0){const f=maxB/range;const span=niceCeil(Math.max(high/f,-low/(1-f),.0001));maxL=span*f;minL=-span*(1-f);}
    else if(minB<0&&maxB===0&&high===0){maxL=0;minL=-niceCeil(-low||.01);}
    else {minL=low<0?-niceCeil(-low):0;maxL=high>0?niceCeil(high):minL<0?0:.01;}
  }else if(o.lineMax)maxL=Math.min(maxL,o.lineMax);
  const cx=i=>pL+bw*(i+.5),ly=v=>pT+ih*(maxL-Math.min(Math.max(v,minL),maxL))/((maxL-minL)||1);
  const bc=o.barColor||'var(--chart-order)',lc=o.lineColor||'var(--chart-line)',lf=o.lineFmt||(v=>Math.round(v)),bf=o.barFmt||kf;
  const lt=o.leftTitle||'',rt=o.rightTitle||'',candidates=[];
  let s=`<svg viewBox="0 0 ${W} ${H}" class="plot" role="img">`;
  for(let g=0;g<=4;g++){
    const yy=pT+ih*(1-g/4),value=minB+range*g/4;
    s+=`<line x1="${pL}" y1="${yy.toFixed(1)}" x2="${W-pR}" y2="${yy.toFixed(1)}" stroke="var(--border)" stroke-width="1"${g?' opacity="0.55"':''}/>`;
    s+=`<text x="${pL-7}" y="${(yy+3).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--ink3)">${plotEsc(bf(value)||'0')}</text>`;
    if(hasLine)s+=`<text x="${W-pR+7}" y="${(yy+3).toFixed(1)}" text-anchor="start" font-size="10" fill="${lc}">${plotEsc(lf(minL+(maxL-minL)*g/4))}</text>`;
  }
  if(minB<0)s+=`<line x1="${pL}" y1="${zero}" x2="${W-pR}" y2="${zero}" stroke="var(--border2)"/>`;
  if(lt)s+=`<text transform="rotate(-90 13 ${pT+ih/2})" x="13" y="${pT+ih/2}" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ink3)">${plotEsc(lt)}</text>`;
  if(rt&&hasLine)s+=`<text transform="rotate(90 ${W-13} ${pT+ih/2})" x="${W-13}" y="${pT+ih/2}" text-anchor="middle" font-size="10" font-weight="700" fill="${lc}">${plotEsc(rt)}</text>`;
  const width=Math.min(bw*(bars2 ? .32 : .54),bars2?32:44),gap=Math.min(6,bw*.08);
  function drawBars(series,color,side,priority,name,opacity){
    let last=-1;series.forEach((v,i)=>{if(v)last=i;});
    series.forEach((v,i)=>{
      const x=cx(i)+(side===0?0:side*(width+gap)/2),y=Math.min(by(v),zero),h=Math.abs(by(v)-zero);
      s+=`<rect x="${(x-width/2).toFixed(1)}" y="${y.toFixed(1)}" width="${width.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${v<0&&o.negativeBarColor?o.negativeBarColor:color}" opacity="${opacity}"><title>${plotEsc(labels[i]||'')} ${plotEsc(name||'')} ${plotEsc(bf(v)||'0')}</title></rect>`;
      if(v&&(n<=14||i%6===0||i===last))candidates.push({x,y:v>=0?y-5:y+h+12,text:bf(v),size:10,fill:color==='var(--chart-buyout)'||color==='var(--chart-revenue)'?'var(--metric-revenue)':color==='var(--chart-order)'?'var(--metric-order)':color==='var(--chart-ad)'?'var(--metric-ad)':color==='var(--chart-logistics)'?'var(--metric-logistics)':'var(--ink2)',priority:priority+(i===last?10:0)});
    });
  }
  drawBars(bars,bc,bars2?-1:0,30,o.barName,o.barOpacity??(bars2?1:.68));
  if(bars2)drawBars(bars2,o.bar2Color||'var(--chart-buyout)',1,50,o.bar2Name||'Выкуп',1);
  const segments=[];let seg=[];line.forEach((v,i)=>{if(validLine(v))seg.push(`${cx(i).toFixed(1)},${ly(v).toFixed(1)}`);else if(seg.length){segments.push(seg);seg=[];}});if(seg.length)segments.push(seg);
  for(const seg of segments)if(seg.length>1)s+=`<polyline points="${seg.join(' ')}" fill="none" stroke="${lc}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>`;
  let lastL=-1;line.forEach((v,i)=>{if(validLine(v))lastL=i;});
  line.forEach((v,i)=>{if(validLine(v)){
    s+=`<circle cx="${cx(i).toFixed(1)}" cy="${ly(v).toFixed(1)}" r="1.8" fill="${lc}"><title>${plotEsc(labels[i]||'')} ${plotEsc(lf(v))}</title></circle>`;
    if(n<=8||i%Math.max(2,Math.ceil(n/8))===0||i===lastL)candidates.push({x:cx(i),y:ly(v)-7,text:lf(v),size:9.5,fill:lc,weight:500,priority:20+(i===lastL?10:0)});
  }});
  s+=plotLabels(candidates,{left:pL+2,right:W-pR-2,top:2,bottom:H-pB+7});
  labels.forEach((L,i)=>{if(L)s+=`<text x="${cx(i).toFixed(1)}" y="${H-10}" text-anchor="middle" font-size="${n>28?9:10}" fill="var(--ink3)">${plotEsc(L)}</text>`;});
  return s+'</svg>';
}
function chartCard(title,legend,svg){return `<div class="chartbox chartcard scope-${chartScope}"><div class="chartttl">${title}</div><div class="leg">${legend}${scopeToggle()}</div><div class="svgbox">${svg}</div></div>`;}
const legItem=(c,txt,op)=>`<span><i style="background:${c};${op?'opacity:'+op:''}"></i>${txt}</span>`;
const legOutline=txt=>`<span><i class="leg-outline"></i>${txt}</span>`;
const legLine=txt=>`<span><i class="legline"></i>${txt}</span>`;
const mns3=MONTHS.map(x=>x.slice(0,3));

/* ═══ Масштаб графиков: месяцы выбранного года ↔ годы за всю историю ═══ */
let chartScope='month';
function setScope(sc){ chartScope=sc; renderTab(); }
function scopeToggle(){
  return `<span class="scopesw" style="margin-left:auto;display:inline-flex;gap:4px">`
    +`<button class="mchip ${chartScope==='month'?'on':''}" onclick="setScope('month')" title="Месяцы выбранного года">Месяцы</button>`
    +`<button class="mchip ${chartScope==='ym'?'on':''}" onclick="setScope('ym')" title="Все месяцы всех лет подряд — динамика по всей истории">Мес×Год</button>`
    +`<button class="mchip ${chartScope==='year'?'on':''}" onclick="setScope('year')" title="Итоги по годам">Годы</button>`
    +`</span>`;
}
/* месяц-год по всей истории: [{y,m,label}] только там, где есть данные */
/* Чипсы месяцев из шапки фильтруют ВСЕ графики (как и таблицы). Фильтр года
   действует только в масштабе «Месяцы» — у «Мес×Год»/«Годы» смысл в том, чтобы
   показать всю историю, там год намеренно не применяется. */
function selMonthsArr(){
  const ALL=[1,2,3,4,5,6,7,8,9,10,11,12];
  return (typeof selMonths!=='undefined'&&selMonths.size)?ALL.filter(m=>selMonths.has(m)):ALL;
}
function scopeYM(){
  const mset=new Set(selMonthsArr());
  const seen=new Set();
  for(const r of (M.obshiy||[])){ if(r.vyks||r.zaks||r.vykr||r.dost||r.hran||r.rek||r.perem||r.postAkr) seen.add(r.y+'-'+String(r.m).padStart(2,'0')); }
  return [...seen].sort().map(k=>({y:+k.slice(0,4),m:+k.slice(5)})).filter(p=>mset.has(p.m));
}
const scopeYears=()=>[...(M.years||[])].sort((a,b)=>a-b);
function scopeAxis(){
  if(chartScope==='year') return scopeYears().map(String);
  if(chartScope==='ym'){ const arr=scopeYM();
    return arr.map((p,i)=>{ const short=arr.length>28;
      if(p.m===1||i===0) return short?`'${String(p.y).slice(2)}`:`янв '${String(p.y).slice(2)}`;
      if(short) return '';                       /* густо → только годовые засечки */
      return mns3[p.m-1]; }); }
  return selMonthsArr().map(m=>mns3[m-1]);
}
/* fn(год, массивМесяцев) → число */
function scopeSeries(fn){
  const MS=selMonthsArr();
  if(chartScope==='year') return scopeYears().map(yy=>fn(yy,MS));
  if(chartScope==='ym')   return scopeYM().map(p=>fn(p.y,[p.m]));
  const y=+document.getElementById('fYear').value;
  return MS.map(m=>fn(y,[m]));
}
const scopeTtl=y=>chartScope==='year'?'по годам · вся история':chartScope==='ym'?'по месяцам · вся история':`по месяцам · ${y}`;
function renderTab(){
  ensureUnitTab(); ensureRevTab();
  updateFilterInfo();
  const y=+document.getElementById('fYear').value;
  const q=productFilterSummary();
  const el=document.getElementById('page-'+curTab);
  if(!el)return;
  const searchOK=productFilter();
  const all=[1,2,3,4,5,6,7,8,9,10,11,12];
  /* месяцы из общего мультивыбора (пусто = все) */
  const sM = (typeof selMonths!=='undefined'&&selMonths.size)?[...selMonths].sort((a,b)=>a-b):all;
  const base=[
    {l:'Заказ,шт',t:'Заказано штук',fn:(m,f)=>fi(meas(y,m,f).zaks)},
    {l:'Выкуп,шт',t:'Выкуплено штук',fn:(m,f)=>fi(meas(y,m,f).vyks)},
    {l:'Вкп%',t:'Выкуп,шт ÷ Заказ,шт',fn:(m,f)=>fp(meas(y,m,f).vkp)},
  ];
  if(curTab==='adv'){
    const rekM=scopeSeries((yy,mm)=>meas(yy,mm,searchOK).rek), drrM=scopeSeries((yy,mm)=>meas(yy,mm,searchOK).drr);
    const chart=chartCard(`Реклама и ДРР ${scopeTtl(y)}`,
      legItem('var(--chart-ad)','Реклама, ₽')+legLine('ДРР.Or%'),
      chartBL(scopeAxis(),rekM,drrM,{barColor:'var(--chart-ad)',barOpacity:1,lineColor:'var(--chart-line)',lineFmt:v=>(v*100).toFixed(1)+'%',barFmt:kf,leftTitle:'₽',rightTitle:'ДРР %',lineMax:0.5}));
    const cols=[
      {l:'Выкуп,шт',t:'Выкуплено штук',fn:(m,f)=>fi(meas(y,m,f).vyks)},
      {l:'Выкуп,руб',t:'Выручка (gross) из финотчёта маркетплейса — что заплатил покупатель. У Ozon — Выручка + Баллы за скидки',fn:(m,f)=>fi(meas(y,m,f).vykr)},
      {l:'Реклама',t:'Расходы на рекламу (лист расход, группа «Реклама»). Для завершённых месяцев c апр.2026: если <30 000 ₽ → 300 000 ₽ (оценка)',fn:(m,f)=>fi(meas(y,m,f).rek)},
      {l:'Рекл.МП',t:'Реклама на площадке: строки листа Расход, где «Конкретнее» = реклама WB/Ozon, продвижение, джем, трафареты',fn:(m,f)=>fi(meas(y,m,f).rekMP)},
      {l:'Блогеры',t:'Внешнее продвижение: интеграции, блогеры — всё, что в «Конкретнее» не опознано как площадка',fn:(m,f)=>fi(meas(y,m,f).rekBlog)},
      {l:'Блог%',t:'Доля блогеров в рекламе',fn:(m,f)=>fp1(meas(y,m,f).rekBlogP)},
      {l:'Удерж.МП',t:'«Удержания» из финотчёта маркетплейса (Продвижение, Джем). Справочно — это те же деньги, что «Рекл.МП» в бухгалтерии, НЕ складываются',fn:(m,f)=>{const v=meas(y,m,f).rekWB;return v?fi(v):'—';}},
      {l:'ДРР.Sa%',t:'Реклама ÷ Выкуп,руб (ДРР от продаж)',fn:(m,f)=>fp1(meas(y,m,f).drrSa)},
      {l:'ДРР.Or%',t:'Реклама ÷ Заказ,руб (ДРР от заказов)',fn:(m,f)=>fp1(meas(y,m,f).drr)},
      {l:'Adv.CPO',t:'Реклама ÷ Заказ,шт (стоимость на заказ)',fn:(m,f)=>fi(meas(y,m,f).advCPO)},
      {l:'Adv.CPS',t:'Реклама ÷ Выкуп,шт (стоимость на продажу)',fn:(m,f)=>fi(meas(y,m,f).advCPS)},
    ];
    tabTables(el,chart,'Реклама','ДРР.Order — от заказов · ДРР.Sale — от выкупов',cols,y,q,sM);
  } else if(curTab==='log'){
    const dostM=scopeSeries((yy,mm)=>meas(yy,mm,searchOK).dost), cpsM=scopeSeries((yy,mm)=>meas(yy,mm,searchOK).logCPS);
    const chart=chartCard(`Доставка и Log.CPS ${scopeTtl(y)}`,
      legItem('var(--chart-logistics)','Доставка, ₽')+legLine('Log.CPS (на выкуп)'),
      chartBL(scopeAxis(),dostM,cpsM,{barColor:'var(--chart-logistics)',barOpacity:1,lineColor:'var(--chart-line)',lineFmt:v=>Math.round(v),barFmt:kf,leftTitle:'₽',rightTitle:'₽/выкуп'}));
    const cols=base.concat([
      {l:'Доставка',t:'Логистика маркетплейса из финотчёта (доставка, приёмка, возмещение издержек)',fn:(m,f)=>fi(meas(y,m,f).dost)},
      {l:'Хранение',t:'Хранение. У WB — из финотчёта; за 2021–2024 добирается из листа «Лог+Хран». У Ozon отдельной статьи нет — входит в Доставку',fn:(m,f)=>fi(meas(y,m,f).hran)},
      {l:'Дост%',t:'Доставка ÷ Выкуп,руб',fn:(m,f)=>fp1(meas(y,m,f).dostP)},
      {l:'Хран%',t:'Хранение ÷ Выкуп,руб',fn:(m,f)=>fp1(meas(y,m,f).hranP)},
      {l:'Log.CPS',t:'Доставка ÷ Выкуп,шт',fn:(m,f)=>fi(meas(y,m,f).logCPS)},
      {l:'Stock.CPS',t:'Хранение ÷ Выкуп,шт',fn:(m,f)=>f2(meas(y,m,f).stockCPS)},
    ]);
    tabTables(el,chart,'Логистика','CPS — стоимость на 1 выкуп',cols,y,q,sM);
  } else if(curTab==='fix'){
    const hasPost=M.postR.length>0;
    const postSum=(mArr)=>{const ms=new Set(mArr);return M.postR.filter(r=>r.y===y&&ms.has(r.m)).reduce((s,r)=>s+r.summa,0);};
    const postM=scopeSeries((yy,mm)=>meas(yy,mm,searchOK).postAkr);
    const chart=chartCard(`Пост.Р(+акр) ${scopeTtl(y)}`,legItem('var(--chart-fixed)','Пост.Р(+акр), ₽',.68),
      chartBL(scopeAxis(),postM,postM.map(_=>NaN),{barColor:'var(--chart-fixed)',barFmt:kf,leftTitle:'₽'}));
    const cols=base.concat([
      {l:'Постоянные',t:'Постоянные расходы (лист расход, «Пост расходы») с откатом на пр. месяц если 0',fn:(m,f)=>fi(meas(y,m,f).postAkr-meas(y,m,f).acr)},
      {l:'Акруалс',t:'Акруалс (отдельный лист Acruals)',fn:(m,f)=>fi(meas(y,m,f).acr)},
      {l:'Пост.Р(+акр)',t:'Постоянные + Акруалс',fn:(m,f)=>fi(meas(y,m,f).postAkr)},
      {l:'Fix.CPO',noBreak:1,t:'Постоянные всего ÷ Заказ,шт всего — осмысленно только на уровне «Всего», не по артикулам',fn:(m,f)=>{const M0=meas(y,m,f);const ps=hasPost&&!anyProductFilter()?postSum(m):(M0.postAkr-M0.acr);return fi(DIV(ps,M0.zaks));}},
    ]);
    tabTables(el,chart,'Постоянные расходы',anyProductFilter()?'Fix.CPO — по выбранным товарам':hasPost?'Fix.CPO из «ПОСТ затраты архив»':'Fix.CPO — добавьте лист «ПОСТ затраты архив»',cols,y,q,sM);
  } else if(curTab==='check'){
    const bars=scopeSeries((yy,mm)=>meas(yy,mm,searchOK).zaks);
    const line=scopeSeries((yy,mm)=>meas(yy,mm,searchOK).srchek);
    const chart=chartCard(`Заказ,шт и Ср.Чек ${scopeTtl(y)}`,
      legItem('var(--chart-order)','Заказ,шт')+legLine('Ср.Чек Заказа'),
      chartBL(scopeAxis(),bars,line,{barColor:'var(--chart-order)',barOpacity:1,lineColor:'var(--chart-line)',lineFmt:v=>Math.round(v),barFmt:kf,leftTitle:'шт',rightTitle:'₽'}));
    const cols=[
      {l:'Заказ,шт',t:'Заказано штук',fn:(m,f)=>fi(meas(y,m,f).zaks)},
      {l:'Выкуп,шт',t:'Выкуплено штук',fn:(m,f)=>fi(meas(y,m,f).vyks)},
      {l:'Вкп%',t:'Выкуп,шт ÷ Заказ,шт',fn:(m,f)=>fp(meas(y,m,f).vkp)},
      {l:'Ср.Чек Заказа',t:'Заказ,руб ÷ Заказ,шт',fn:(m,f)=>fi(meas(y,m,f).srchek)},
      {l:'Цена (Выкуп)',t:'Выкуп,руб ÷ Выкуп,шт',fn:(m,f)=>fi(meas(y,m,f).cena)},
      {l:'Ср.Чек PY',t:'Ср.Чек Заказа прошлого года',fn:(m,f)=>fi(meas(y-1,m,f).srchek)},
    ];
    tabTables(el,chart,'Средний чек','Ср.Чек Заказа = Заказ,руб ÷ Заказ,шт',cols,y,q,sM);
  } else if(curTab==='unit'){
    renderUnit(el,y,q,sM);
  } else if(curTab==='rev'){
    renderRevenue(el,y,q,sM);
  } else if(curTab==='razbor'){
    renderRazbor(el,y,q,sM);
  } else if(curTab==='komwb'){
    renderKomWB(el,y,q,sM);
  } else if(curTab==='profit'){
    renderProfit(el,y,q);
  } else if(curTab==='insights'){
    renderInsights(el,y,q);
  }
  enableSort(el);   /* сортировка по клику на заголовок */
  scheduleFit();
}
/* Контрфактическая прибыль: историческая комиссия в той же базе (розничная
   после согласованной скидки, до скидки площадки). Суммы факта не изменяются. */
function commissionScenarios(filt){
  const months=selMonthsArr(),years=scopeYears(),stats=years.map(y=>({y,...meas(y,months,filt)}));
  const baseline=(a,b)=>{const s=stats.filter(k=>k.y>=a&&k.y<=b&&k.rozn>0);
    const rozn=s.reduce((v,k)=>v+k.rozn,0);return s.length===b-a+1&&rozn>0?s.reduce((v,k)=>v+k.kom,0)/rozn:null;};
  const early=baseline(2021,2023),recent=baseline(2024,2025);
  if(early===null||recent===null)return null;
  const fact=stats.map(k=>k.pribFact),project=r=>stats.map(k=>k.pribFact+k.kom-k.rozn*r);
  return {months,stats,early,recent,fact,old:project(early),newer:project(recent)};
}
function renderCommissionScenarios(filt){
  if(curCo!=='EF')return '';
  const c=commissionScenarios(filt);if(!c)return '';
  const years=c.stats.map(k=>String(k.y)),vals=c.fact.concat(c.old,c.newer);
  const max=niceCeil(Math.max(1,...vals)),min=Math.min(0,...vals),bot=min<0?-niceCeil(-min):0;
  const fmt=v=>v?(v/1e6).toFixed(1).replace('.',','):'';
  const unit='млн ₽',percent=r=>(r*100).toFixed(2).replace('.',',')+'%';
  const card=(title,vs)=>`<div class="chartbox compact-chart"><div class="chartttl">${title}</div><div class="leg">${legItem('var(--green)','Чистая прибыль, млн ₽')}</div>${chartGrouped(years,vs,[],fmt,unit,vs.map((v,i)=>c.stats[i].vykr?Math.round(v/c.stats[i].vykr*100)+'%':''),true,{scaleMax:max,scaleMin:bot})}</div>`;
  const last=c.stats.length-1,delta=v=>fi(v[last]-c.fact[last]);
  const period=c.months.map(m=>mns3[m-1]).join(', ');
  return `<details class="commission-scenarios"><summary>Прибыль при исторической комиссии WB</summary><div class="sm2">Выбранные месяцы: ${period}. Ставки взвешены по розничному обороту (до скидки WB). Прибыль = факт + фактическая комиссия − розничный оборот × ставка. Все остальные расходы и налоги зафиксированы.</div>`
    +card('Факт · комиссия каждого года',c.fact)
    +card('Уровень 2021–2023 · '+percent(c.early),c.old)
    +card('Уровень 2024–2025 · '+percent(c.recent),c.newer)
    +`<div class="sm2">Разница к факту за ${years[last]}: 2021–2023 — ${delta(c.old)} ₽ · 2024–2025 — ${delta(c.newer)} ₽</div></details>`;
}

function renderProfit(el,y,q){
  const searchOK=productFilter();
  const all=[1,2,3,4,5,6,7,8,9,10,11,12];
  const nowY=new Date().getFullYear(),curMonth=(y===nowY)?Math.max(1,new Date().getMonth()):12;
  const ytd=all.filter(m=>m<=curMonth);
  const byYear=M.years.slice().sort((a,b)=>a-b).map(yy=>({y:yy,v:meas(yy,all,searchOK).pribFact}));
  const maxY=Math.max(1,...byYear.map(x=>Math.abs(x.v)));
  const yearBars=byYear.map(x=>`<div class="barrow"><div class="lbl">${x.y}</div><div class="track"><div class="fill ${x.v<0?'neg':''}" style="width:${Math.abs(x.v)/maxY*100}%"></div></div><div class="num ${x.v<0?'loss-value':'profit-value'}">${fi(x.v)}</div></div>`).join('');
  const byYtd=M.years.slice().sort((a,b)=>a-b).map(yy=>({y:yy,v:meas(yy,ytd,searchOK).pribFact}));
  const maxYt=Math.max(1,...byYtd.map(x=>Math.abs(x.v)));
  const ytdBars=byYtd.map(x=>`<div class="barrow"><div class="lbl">${x.y} (янв–${MONTHS[curMonth-1].slice(0,3).toLowerCase()})</div><div class="track"><div class="fill ${x.v<0?'neg':''}" style="width:${Math.abs(x.v)/maxYt*100}%"></div></div><div class="num ${x.v<0?'loss-value':'profit-value'}">${fi(x.v)}</div></div>`).join('');
  const cur=all.map(m=>meas(y,[m],searchOK).pribFact), prv=all.map(m=>meas(y-1,[m],searchOK).pribFact);
  const mom=chartGrouped(mns3,cur,prv,v=>v?(v/1e6).toFixed(1).replace('.',','):'','млн ₽',null,false,{firstProfit:true,secondProfit:true,outlineSecond:true,firstName:String(y),secondName:String(y-1)});
  /* ── Динамика выручки и прибыли по ВСЕМ месяцам (масштаб переключается,
        как на «Пост.Р»): парные столбцы в млн ₽ + приписка % маржи = Пр.Факт ÷ Выкуп,руб ── */
  const revS=scopeSeries((yy,mm)=>meas(yy,mm,searchOK).vykr);
  const prfS=scopeSeries((yy,mm)=>meas(yy,mm,searchOK).pribFact);
  const mlnF=v=>v?(v/1e6).toFixed(1).replace('.',','):'';
  const margN=revS.map((v,i)=>v?Math.round(prfS[i]/v*100)+'%':'');
  const dyn=chartCard(`Чистая прибыль · ${scopeTtl(y)}`,
    legItem('var(--green)','Пр.Факт, млн ₽')
      +legItem('var(--ink3)','% маржи — в скобках у прибыли',.5),
    chartGrouped(scopeAxis(),prfS,[],mlnF,'млн ₽',margN,true));
  /* ── Таблица 1: Прибыль.Факт по годам (данные под верхними барами) ── */
  const yCols=['Выручка','Пр.Опер','Пост+акр','Реклама','Пр.Факт','Ф%'];
  let tYear='<thead><tr><th>Год</th>'
    +'<th title="Выкуп,руб">Выручка</th><th title="Операционная прибыль">Пр.Опер</th>'
    +'<th title="Постоянные + акруалс">Пост+акр</th><th>Реклама</th>'
    +'<th title="Чистая прибыль">Пр.Факт</th><th title="Прибыль ÷ Выручка">Ф%</th>'
    +'<th title="Прибыль YTD (янв→тек.месяц)">YTD</th></tr></thead><tbody>';
  M.years.slice().sort((a,b)=>a-b).forEach(yy=>{ const v=meas(yy,all,searchOK),vt=meas(yy,ytd,searchOK);
    tYear+=`<tr><td>${yy}</td><td>${fi(v.vykr)}</td><td>${fi(v.pribOper)}</td><td>${fi(v.postAkr)}</td>`
      +`<td>${fi(v.rek)}</td><td>${fi(v.pribFact)}</td><td>${fp(v.pribFactP)}</td><td>${fi(vt.pribFact)}</td></tr>`; });
  tYear+='</tbody>';

  /* ── Таблица 2: помесячно, текущий год vs прошлый (данные под нижним графиком) ── */
  let tMonth='<thead><tr><th>Месяц</th>'
    +`<th>Выручка ${y}</th><th>Пр.Факт ${y}</th><th>Ф% ${y}</th>`
    +`<th>Пр.Факт ${y-1}</th><th title="Изменение год к году">Δ год</th></tr></thead><tbody>`;
  all.forEach(m=>{ const v=meas(y,[m],searchOK),vp=meas(y-1,[m],searchOK);
    const d=v.pribFact-vp.pribFact;
    tMonth+=`<tr><td>${MONTHS[m-1]}</td><td>${fi(v.vykr)}</td><td>${fi(v.pribFact)}</td>`
      +`<td>${fp(v.pribFactP)}</td><td>${fi(vp.pribFact)}</td>`
      +`<td class="${d>0?'pos':d<0?'neg':''}">${d>0?'+':''}${fi(d)}</td></tr>`; });
  const vT=meas(y,all,searchOK),vpT=meas(y-1,all,searchOK),dT=vT.pribFact-vpT.pribFact;
  tMonth+=`<tr class="total"><td>Всего</td><td>${fi(vT.vykr)}</td><td>${fi(vT.pribFact)}</td>`
    +`<td>${fp(vT.pribFactP)}</td><td>${fi(vpT.pribFact)}</td>`
    +`<td class="${dT>0?'pos':dT<0?'neg':''}">${dT>0?'+':''}${fi(dT)}</td></tr></tbody>`;

  el.innerHTML=`
    ${dyn}
    ${renderCommissionScenarios(searchOK)}
    <div class="chartgrid">
      <div class="chartbox"><div class="chartttl">Прибыль.Факт по годам</div><div style="max-width:460px">${yearBars}</div></div>
      <div class="chartbox"><div class="chartttl">Прибыль YTD (янв → ${MONTHS[curMonth-1].toLowerCase()})</div><div style="max-width:460px">${ytdBars}</div></div>
    </div>
    ${section('Прибыль по годам','Пр.Опер, Пост+акр, Реклама, Пр.Факт и YTD за каждый год',tYear)}
    <div class="chartbox compact-chart"><div class="chartttl">Помесячно, млн ₽: ${y} vs ${y-1}</div>
      <div class="leg">${legItem('var(--green)',y,'')+legOutline(y-1)}</div>
      <div style="max-width:760px">${mom}</div></div>
    ${section(`Помесячно · ${y} vs ${y-1}`,'Δ год — изменение чистой прибыли к прошлому году',tMonth)}`;
}
/* сгруппированные столбцы: две серии рядом в слоте, с нулевой осью и подписями */
/* Series have semantic colors: gray orders, pale green revenue/buyouts, deep green profit.
   The prior-year profit uses an outline of the SAME green, not another hue. */
function chartGrouped(labels,s1,s2,fmt,axisTitle,notes,single=false,opts={}){
  const W=labels.length>20?1120:800,H=250,pL=52,pR=14,pT=26,pB=32,iw=W-pL-pR,ih=H-pT-pB,n=labels.length,bw=iw/Math.max(1,n);
  const vals=s1.concat(s2).map(v=>v||0),top=opts.scaleMax??niceCeil(Math.max(0,...vals)||1),rawMin=Math.min(0,...vals),bot=opts.scaleMin??(rawMin<0?-niceCeil(-rawMin):0);
  const range=(top-bot)||1,yOf=v=>pT+ih*((top-v)/range),zy=yOf(0),hOf=v=>Math.abs(v)/range*ih;
  const bwid=Math.min(bw*(single ? .52 : .31),single?50:34),gap=Math.min(bw*.08,7),candidates=[];
  const c1=opts.first||'var(--green)',c2=opts.second||'var(--green)';
  let lastI=-1;for(let i=0;i<n;i++)if(s1[i]||s2[i])lastI=i;
  const show=i=>n<=14||i%6===0||i===lastI;
  let s=`<svg viewBox="0 0 ${W} ${H}" class="plot" role="img">`;
  for(let g=0;g<=4;g++){const val=top-range*g/4,yy=yOf(val);
    s+=`<line x1="${pL}" y1="${yy.toFixed(1)}" x2="${W-pR}" y2="${yy.toFixed(1)}" stroke="var(--border)" stroke-width="1" opacity=".5"/><text x="${pL-6}" y="${(yy+3).toFixed(1)}" text-anchor="end" font-size="10" fill="var(--ink3)">${plotEsc(fmt(val)||'0')}</text>`;}
  s+=`<text transform="rotate(-90 12 ${pT+ih/2})" x="12" y="${pT+ih/2}" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ink3)">${plotEsc(axisTitle||'млн ₽')}</text><line x1="${pL}" y1="${zy.toFixed(1)}" x2="${W-pR}" y2="${zy.toFixed(1)}" stroke="var(--border2)" stroke-width="1.2"/>`;
  labels.forEach((L,i)=>{
    const cx=pL+bw*(i+.5);
    const series=single?[{v:s1[i],color:c1,side:0,profit:true,name:opts.firstName||'Прибыль',priority:50}]:[
      {v:s1[i],color:c1,side:-1,profit:!!opts.firstProfit,name:opts.firstName||'',priority:opts.firstProfit?50:30},
      {v:s2[i],color:c2,side:1,profit:!!opts.secondProfit,outline:!!opts.outlineSecond,name:opts.secondName||'',priority:opts.outlineSecond?35:50}];
    for(const q of series){
      const val=q.v||0,h=hOf(val),x=q.side===0?cx-bwid/2:q.side<0?cx-bwid-gap/2:cx+gap/2,yy=val>=0?zy-h:zy,col=val<0&&q.profit?'var(--red)':q.color;
      s+=`<rect x="${x.toFixed(1)}" y="${yy.toFixed(1)}" width="${bwid.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${q.outline?'none':col}"${q.outline?` stroke="${col}" stroke-width="1.3"`:''}><title>${plotEsc(L||'')} ${plotEsc(q.name)} ${plotEsc(fmt(val)||'0')}${single&&notes?.[i]?' ('+plotEsc(notes[i])+')':''}</title></rect>`;
      if(val&&show(i))candidates.push({x:x+bwid/2,y:val>=0?yy-4:zy+h+11,text:fmt(val),note:single&&notes?.[i]||'',priority:q.priority+(i===lastI?10:0),fill:val<0&&q.profit?'var(--red)':q.profit?'var(--green)':q.color==='var(--chart-revenue)'||q.color==='var(--chart-buyout)'?'var(--metric-revenue)':q.color==='var(--chart-order)'?'var(--metric-order)':'var(--ink2)',size:10});
    }
    if(L)s+=`<text x="${cx.toFixed(1)}" y="${H-6}" text-anchor="middle" font-size="10" fill="var(--ink3)">${plotEsc(L)}</text>`;
  });
  return s+plotLabels(candidates,{left:pL+2,right:W-pR-2,top:2,bottom:H-pB+10})+'</svg>';
}
/* ═══════════ ВКЛАДКА «UNIT» — тот же P&L, делённый на Выкуп,шт ═══════════
   Денежные колонки → ₽ на одну выкупленную штуку. Проценты (Вкп%, ДРЛ%, Ком%,
   Оп%, ДРР%, Ф%) — это отношения, от деления не меняются, показываем как в P&L.
   «Ср.Чек» в юнит-разрезе не дублируем: он по определению = Выкуп,руб ÷ Выкуп,шт,
   то есть это и есть колонка «Выкуп,руб/шт». */
const UNIT_MONEY=new Set(['zakr','vykr','perem','dost','hran','kom','nalog','pribOper','postAkr','rek','pribFact']);
function unitCols(y){
  const out=[];
  COLS.forEach(c=>{
    if(c.k==='cena')return;                      /* == Выкуп,руб/шт, не дублируем */
    if(c.k==='vyks'){ out.push({l:'Выкуп,шт',t:'Выкуплено штук — знаменатель всех колонок ₽/шт',
      fn:(m,f)=>fi(meas(y,m,f).vyks)}); return; }
    if(UNIT_MONEY.has(c.k)){ out.push({l:c.l+'/шт',t:(c.t||c.l)+' · на одну выкупленную штуку',
      fn:(m,f)=>{const k=meas(y,m,f);return k.vyks?fi(k[c.k]/k.vyks):'—';}}); return; }
    out.push({l:c.l,t:c.t||c.l,fn:(m,f)=>c.f(meas(y,m,f)[c.k])});
  });
  return out;
}
function renderUnit(el,y,q,sM){
  const searchOK=productFilter();
  const K=meas(y,sM,searchOK);
  const pu=(k,f)=>k.vyks?k[f]/k.vyks:0;
  const rev=scopeSeries((yy,mm)=>pu(meas(yy,mm,searchOK),'vykr'));
  const prf=scopeSeries((yy,mm)=>pu(meas(yy,mm,searchOK),'pribFact'));
  const chart=chartCard(`Юнит-экономика · ${scopeTtl(y)}`,
    legItem('var(--chart-revenue)','Выручка ₽/шт')+legItem('var(--green)','Пр.Факт ₽/шт'),
    chartGrouped(scopeAxis(),rev,prf,v=>v?Math.round(v):'','₽/шт',null,false,{first:'var(--chart-revenue)',second:'var(--green)',secondProfit:true,firstName:'Выручка',secondName:'Прибыль'}));
  const sub=K.vyks
    ?`выкуплено ${fi(K.vyks)} шт · выручка ${fi(pu(K,'vykr'))} ₽/шт · переменные ${fi(pu(K,'perem'))} ₽/шт · `
      +`логистика ${fi(pu(K,'dost'))} ₽/шт · прибыль ${fi(pu(K,'pribFact'))} ₽/шт · проценты — как в P&L`
    :'за период нет выкупов — делить не на что';
  tabTables(el,chart,'Unit',sub,unitCols(y),y,q,sM);
}
/* Кнопка вкладки и её контейнер создаются из кода: index.html не правим */
function ensureUnitTab(){
  const tabsBox=document.getElementById('tabs');
  if(tabsBox&&!tabsBox.querySelector('[data-p="unit"]')){
    const proto=tabsBox.querySelector('.tab');
    if(proto){
      const b=document.createElement(proto.tagName);
      b.className=proto.className.replace(/\bon\b/,'').trim();
      b.dataset.p='unit'; b.textContent='Unit';
      b.title='P&L в пересчёте на одну выкупленную штуку (₽/шт)';
      b.onclick=()=>tab('unit');
      const pl=tabsBox.querySelector('[data-p="pl"]');
      if(pl&&pl.nextSibling)tabsBox.insertBefore(b,pl.nextSibling); else tabsBox.appendChild(b);
    }
  }
  if(!document.getElementById('page-unit')){
    const pl=document.getElementById('page-pl');
    if(pl&&pl.parentNode){
      const d=document.createElement('div'); d.id='page-unit'; d.style.display='none';
      pl.parentNode.insertBefore(d,pl.nextSibling);
    }
  }
}

/* ═══════════ СОРТИРОВКА ТАБЛИЦ ПО КЛИКУ НА ЗАГОЛОВОК ═══════════
   Универсально для всех вкладок: вешается на любую <table> с thead/tbody.
   • первый клик по числовой колонке — по убыванию, второй — по возрастанию;
   • первая колонка (Месяц/Предмет/Артикул) сортируется как текст;
   • строки итогов (class="total") всегда остаются внизу и не участвуют;
   • «—», пустые и нечисловые значения уходят в конец при любом направлении.  */
function sortVal(td){
  const t=(td?td.textContent:'').replace(/\u00a0/g,' ').trim();
  if(!t||t==='—'||t==='-')return null;
  const n=t.replace(/[\s₽шт]/g,'').replace('%','').replace(',','.').replace(/[^\d.\-+eE]/g,'');
  if(n===''||n==='-'||isNaN(parseFloat(n)))return null;
  return parseFloat(n);
}
function sortTable(tb,ci,dir){
  const body=tb.tBodies[0]; if(!body)return;
  const rows=[...body.rows];
  const totals=rows.filter(r=>r.classList.contains('total'));   /* итоги — всегда вниз */
  const rest=rows.filter(r=>!r.classList.contains('total'));
  const cmp=(a,b)=>{
    const xn=sortVal(a.cells[ci]), yn=sortVal(b.cells[ci]);
    if(xn!==null||yn!==null){                       /* числовое сравнение */
      if(xn===null)return 1; if(yn===null)return -1;
      return dir==='asc'?xn-yn:yn-xn;
    }
    const xs=(a.cells[ci]?a.cells[ci].textContent:'').trim(),
          ys=(b.cells[ci]?b.cells[ci].textContent:'').trim();
    return dir==='asc'?xs.localeCompare(ys,'ru'):ys.localeCompare(xs,'ru');
  };
  /* Иерархия «артикул → размеры»: подстроки (data-parent) сортируем ВНУТРИ
     родителя и держим сразу под ним. Если иерархии нет — обычная сортировка. */
  const hasTree=rest.some(r=>r.dataset.parent);
  if(hasTree){
    const parents=rest.filter(r=>!r.dataset.parent);
    const kids={}; rest.forEach(r=>{ if(r.dataset.parent)(kids[r.dataset.parent]||(kids[r.dataset.parent]=[])).push(r); });
    parents.sort(cmp);
    parents.forEach(p=>{
      body.appendChild(p);
      const g=p.dataset.grp; const ch=g&&kids[g];
      if(ch){ ch.sort(cmp); ch.forEach(c=>body.appendChild(c)); }
    });
  } else {
    rest.sort(cmp);
    rest.forEach(r=>body.appendChild(r));
  }
  totals.forEach(r=>body.appendChild(r));
}
function enableSort(root){
  (root||document).querySelectorAll('table').forEach(tb=>{
    const head=tb.tHead&&tb.tHead.rows[0]; if(!head||!tb.tBodies[0])return;
    /* флаг на СТРОКЕ заголовка: innerHTML таблицы перерисовывается, и её ячейки
       пересоздаются — флаг на самой <table> помешал бы навесить обработчики заново */
    if(head.dataset.sortOn)return; head.dataset.sortOn='1';
    [...head.cells].forEach((th,ci)=>{
      th.style.cursor='pointer';
      th.title=(th.title?th.title+' · ':'')+'клик — сортировка';
      th.addEventListener('click',()=>{
        const cur=(tb.dataset.sortCol==String(ci))?tb.dataset.sortDir:'';
        /* первый клик: числа — по убыванию, текст — по возрастанию */
        const first=sortVal(tb.tBodies[0].rows[0]&&tb.tBodies[0].rows[0].cells[ci])!==null?'desc':'asc';
        const dir=cur?(cur==='desc'?'asc':'desc'):first;
        sortTable(tb,ci,dir);
        tb.dataset.sortCol=ci; tb.dataset.sortDir=dir;
        [...head.cells].forEach(c=>{ c.textContent=c.textContent.replace(/[▲▼]\s*$/,'').trim(); });
        th.textContent=th.textContent+(dir==='desc'?' ▼':' ▲');
        scheduleFit();
      });
    });
  });
}

/* ═══════════ ВКЛАДКА «ВЫРУЧКА» — заказы и выкупы, динамика за всё время ═══════════
   Только объёмные показатели: штуки, рубли, выкупаемость, средний чек. Расходов и
   прибыли здесь нет — для них вкладки P&L / Прибыль. График с переключателем
   Месяцы · Мес×Год · Годы, ниже — таблицы по месяцам / предметам / артикулам. */
function revCols(y){
  return [
    {l:'Заказ,шт',   t:'Заказано штук',                          fn:(m,f)=>fi(meas(y,m,f).zaks)},
    {l:'Выкуп,шт',   t:'Выкуплено штук',                         fn:(m,f)=>fi(meas(y,m,f).vyks)},
    {l:'Выкуп %',    t:'Выкупаемость = Выкуп,шт ÷ Заказ,шт',      fn:(m,f)=>fp(meas(y,m,f).vkp)},
    {l:'Заказ,руб',  t:'Сумма заказов',                          fn:(m,f)=>fi(meas(y,m,f).zakr)},
    {l:'Выкуп,руб',  t:'Выручка (выкуп) в рублях',               fn:(m,f)=>fi(meas(y,m,f).vykr)},
    {l:'Ср.Чек',     t:'Средний чек = Выкуп,руб ÷ Выкуп,шт',      fn:(m,f)=>fi(meas(y,m,f).cena)},
  ];
}
function renderRevenue(el,y,q,sM){
  const searchOK=productFilter();
  /* два графика: рубли (выкуп) и штуки (заказ vs выкуп) — каждый со своим масштабом */
  const zakR=scopeSeries((yy,mm)=>meas(yy,mm,searchOK).zakr);
  const vykR=scopeSeries((yy,mm)=>meas(yy,mm,searchOK).vykr);
  const zakS=scopeSeries((yy,mm)=>meas(yy,mm,searchOK).zaks);
  const vykS=scopeSeries((yy,mm)=>meas(yy,mm,searchOK).vyks);
  const vkpS=scopeSeries((yy,mm)=>meas(yy,mm,searchOK).vkp);
  const mlnF=v=>v?(v/1e6).toFixed(1).replace('.',','):'';

  const chartRub=chartCard(`Заказы и выкупы, ₽ · ${scopeTtl(y)}`,
    legItem('var(--chart-order)','Заказ, млн ₽')+legItem('var(--chart-buyout)','Выкуп, млн ₽'),
    chartGrouped(scopeAxis(),zakR,vykR,mlnF,'млн ₽',null,false,{first:'var(--chart-order)',second:'var(--chart-buyout)',firstName:'Заказ',secondName:'Выкуп'}));
  const chartSht=chartCard(`Заказы и выкупы, шт + выкупаемость · ${scopeTtl(y)}`,
    legItem('var(--chart-order)','Заказ, шт')+legItem('var(--chart-buyout)','Выкуп, шт')+legLine('Выкуп %'),
    chartBL(scopeAxis(),zakS,vkpS,{bars2:vykS,barColor:'var(--chart-order)',bar2Color:'var(--chart-buyout)',barOpacity:1,barName:'Заказ',bar2Name:'Выкуп',lineColor:'var(--chart-line)',
      lineFmt:v=>(v*100).toFixed(0)+'%',barFmt:kf,leftTitle:'шт',rightTitle:'Выкуп %',lineMax:1}));

  const revSub=(()=>{
    const K=meas(y,sM,searchOK);
    const per=y?`год ${y}`:'за всё время';
    return K.vyks
      ? `${per} · заказано ${fi(K.zaks)} шт · выкуплено ${fi(K.vyks)} шт · выкупаемость ${fp(K.vkp)} · `
        +`выручка ${fi(K.vykr)} ₽ · средний чек ${fi(K.cena)} ₽`
      : `${per} · за период нет выкупов`;
  })();
  const per2=sM&&sM.length<12?' · '+MONTHS[sM[0]-1]:'';
  const artNote=sizeAggOf()?'▸ разверни артикул, чтобы увидеть размеры':'артикулы <100 заказов → «Прочее»';
  el.innerHTML=(chartRub+chartSht)
    +section(`Выручка по месяцам · ${y}`,revSub,monthTable(revCols(y),y,q,sM))
    +section(`Выручка по предметам · ${y}${per2}`,'',breakdownTable(revCols(y),y,q,'predmet',sM))
    +section(`Выручка по артикулам · ${y}${per2}`,artNote,revBreakdownSized(revCols(y),y,q,sM));
  if(typeof enableSort==='function')enableSort(el);
}
function ensureRevTab(){
  const tabsBox=document.getElementById('tabs');
  if(tabsBox&&!tabsBox.querySelector('[data-p="rev"]')){
    const proto=tabsBox.querySelector('.tab');
    if(proto){
      const b=document.createElement(proto.tagName);
      b.className=proto.className.replace(/\bon\b/,'').trim();
      b.dataset.p='rev'; b.textContent='Выручка';
      b.title='Заказы и выкупы: штуки, рубли, выкупаемость, средний чек — за всё время с выбором периода';
      b.onclick=()=>tab('rev');
      const anchor=tabsBox.querySelector('[data-p="unit"]')||tabsBox.querySelector('[data-p="pl"]');
      if(anchor&&anchor.nextSibling)tabsBox.insertBefore(b,anchor.nextSibling); else tabsBox.appendChild(b);
    }
  }
  if(!document.getElementById('page-rev')){
    const pl=document.getElementById('page-pl');
    if(pl&&pl.parentNode){ const d=document.createElement('div'); d.id='page-rev'; d.style.display='none';
      pl.parentNode.insertBefore(d,pl.nextSibling); }
  }
}

/* ═══════════ ВЫРУЧКА ПО АРТИКУЛАМ С РАСКРЫТИЕМ ПО РАЗМЕРАМ ═══════════
   Строит ту же таблицу, что breakdownTable('artikul'), но каждый артикул можно
   развернуть в размеры (данные из co.<K>.sizeAgg, собранного в parseWBFin).
   Размеры есть только для WB-финотчёта; если данных нет — таблица обычная. */
function sizeAggOf(){
  const co=(typeof curCo!=='undefined'&&M.co&&M.co[curCo])?M.co[curCo]:null;
  return (co&&co.sizeAgg)||null;
}
function revBreakdownSized(cols,y,q,months){
  const searchOK=productFilter();
  const mset=new Set(months||[1,2,3,4,5,6,7,8,9,10,11,12]);
  const acc={},ord={};
  for(const r of M.obshiy){ if((y&&r.y!==y)||!mset.has(r.m)||!searchOK(r))continue;
    acc[r.paG]=(acc[r.paG]||0)+r.vykr; ord[r.paG]=(ord[r.paG]||0)+r.zaks; }
  const dims=Object.keys(acc).sort((a,b)=>acc[b]-acc[a]);
  const mArr=[...mset];
  const SA=sizeAggOf();
  const anySize=dims.some(D=>SA&&SA[D]&&Object.keys(SA[D]).length);
  let uid=0;
  /* кнопка «развернуть/свернуть все» в шапке первой колонки */
  const allBtn=anySize?`<span id="szAllBtn" onclick="toggleAllSizes(this)" style="cursor:pointer;user-select:none;font-weight:400;color:var(--ink3)" title="развернуть все размеры">⧉ все</span> `:'';
  let h=`<thead><tr><th>${allBtn}Артикул</th>`+cols.map(c=>`<th title="${c.t||c.l}">${c.l}</th>`).join('')+'</tr></thead><tbody>';
  dims.forEach(D=>{
    const sizes=SA&&SA[D];
    let szRows=[];
    if(sizes){
      /* суммируем ровно выбранный срез: год (или все годы) × выбранные месяцы */
      const yStr=y?String(y):null;
      szRows=Object.values(sizes).map(k=>{
        let vyks=0,vykr=0;
        for(const mk in k.byM){                         /* mk = 'ГГГГ-ММ' */
          const yy=mk.slice(0,4), mm=+mk.slice(5);
          if(yStr&&yy!==yStr)continue;
          if(!mset.has(mm))continue;
          const B=k.byM[mk]; vyks+=B.vyks; vykr+=B.vykr;
        }
        return {sz:k.sz,vyks,vykr};
      }).filter(r=>r.vyks||r.vykr).sort((a,b)=>b.vykr-a.vykr);
    }
    const canExpand=szRows.length>0;
    const id='sz'+(uid++);
    const caret=canExpand?`<span class="szcar" onclick="toggleSize('${id}',this)" style="cursor:pointer;user-select:none;color:var(--ink3)">▸ </span>`:'';
    /* data-grp: своя группа; строки размеров носят data-parent=id и держатся под артикулом */
    h+=`<tr data-grp="${id}"><td title="${articleOf(D)}">${caret}${articleOf(D)}</td>`+cols.map(c=>`<td>${c.fn(mArr,r=>r.paG===D&&searchOK(r))}</td>`).join('')+'</tr>';
    if(canExpand){
      szRows.forEach(sr=>{
        const cell=lbl=>{ if(lbl==='Выкуп,шт')return fi(sr.vyks);
          if(lbl==='Выкуп,руб')return fi(sr.vykr);
          if(lbl==='Ср.Чек')return sr.vyks?fi(sr.vykr/sr.vyks):'—';
          return '—'; };   /* Заказ,шт / Заказ,руб / Выкуп % по размеру — в данных нет */
        h+=`<tr class="szrow ${id}" data-parent="${id}" style="display:none"><td style="padding-left:26px;color:var(--ink2)">${sr.sz}</td>`
          +cols.map(c=>`<td>${cell(c.l)}</td>`).join('')+'</tr>';
      });
    }
  });
  h+=`<tr class="total"><td>Всего</td>`+cols.map(c=>`<td>${c.fn(mArr,searchOK)}</td>`).join('')+'</tr></tbody>';
  return h;
}
/* развернуть/свернуть все размеры разом */
function toggleAllSizes(el){
  const tb=el.closest('table'); if(!tb)return;
  const open=el.textContent.indexOf('свернуть')<0;
  tb.querySelectorAll('tr.szrow').forEach(tr=>tr.style.display=open?'':'none');
  tb.querySelectorAll('.szcar').forEach(c=>c.textContent=open?'▾ ':'▸ ');
  el.textContent=open?'⧉ свернуть':'⧉ все';
  scheduleFit();
}
function toggleSize(id,el){
  const open=el.textContent.trim().startsWith('▾');
  document.querySelectorAll('tr.'+id).forEach(tr=>tr.style.display=open?'none':'');
  el.textContent=(open?'▸ ':'▾ ');
  scheduleFit();
}

