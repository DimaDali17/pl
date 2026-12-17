/* ═══════════ РАЗБОР (waterfall) + КОМИССИЯ МП ═══════════
   Работает на данных финотчёта WB (parseWBFin): поля rozn, vv, vvNds, ekvair, pvz.
   Для кабинетов без финотчёта (EF пока, OZON) показывает заглушку.
   Вызывается из renderTab(): renderRazbor(el,y,q,sM) / renderKomWB(el,y,q,sM)
   ═══════════════════════════════════════════════════════════ */

/* ── шаги разложения = каскад вкладки P&L (комиссия одной строкой = KOM.МП).
   Никакого разложения на ВВ/НДС/эквайринг/ПВЗ здесь нет — оно на вкладке «Комиссия».
   Тождество: Выкуп − Ком − Переменные − Доставка − Хранение − Налог + Компенсации = Пр.Опер;
              Пр.Опер − Реклама − Пост.Р − Штрафы = Пр.Факт (ровно формулы measures.js). ── */
function rzSteps(k){
  const st=[
    {l:'Розничная цена',           v:k.rozn,      t:'base'},
    {l:'Скидка МП',                v:-k.skidkaWB, t:'sub', n:'за счёт площадки — не наш расход'},
    {l:'Реализовано (выручка)',    v:k.vykr,      t:'res'},
    {l:'Комиссия МП',              v:-k.kom,      t:'sub', n:'как в P&L (КОМ.МП): реализовано − к перечислению · разбивка (ВВ/НДС/эквайринг/ПВЗ) — на вкладке «Комиссия»'},
    {l:'Логистика',                v:-k.dost,     t:'sub'},
    {l:'Хранение',                 v:-k.hran,     t:'sub'},
    {l:'Налог',                    v:-k.nalog,    t:'sub'},
  ];
  if(k.perem) st.push({l:'Переменные',v:-k.perem,t:'sub'});
  if(k.komp)  st.push({l:'Компенсации МП',v:k.komp,t:'add',n:'площадка платит за брак/утерю — доход, прибавляется'});
  st.push({l:'Пр.Опер',            v:k.pribOper,  t:'res'});
  if(k.rek)     st.push({l:'Реклама',v:-k.rek,t:'sub',
                  n:k.rekWB?`из бухгалтерии; в финотчёте площадки удержано ${fi(k.rekWB)} ₽`:''});
  if(k.postAkr) st.push({l:'Пост.Р + акруалс',      v:-k.postAkr,t:'sub'});
  if(k.shtraf)  st.push({l:'Штрафы',v:-k.shtraf,t:'sub',n:'штрафы WB из финотчёта (вынесены из «Рекламы»)'});
  st.push({l:'Пр.Факт',            v:k.pribFact,  t:'res'});
  return st;
}

/* ── горизонтальный waterfall ── */
function waterfallColor(step){
  if(step.l==='Розничная цена')return 'var(--chart-order)';
  if(step.l==='Реализовано (выручка)')return 'var(--chart-revenue)';
  if(step.t==='res')return step.v<0?'var(--red)':'var(--chart-profit)';
  if(step.l==='Реклама')return 'var(--chart-ad)';
  if(step.l==='Логистика'||step.l==='Хранение')return 'var(--chart-logistics)';
  if(step.l==='Пост.Р + акруалс')return 'var(--chart-fixed)';
  if(step.l==='Комиссия МП')return step.v>0?'var(--chart-credit)':'var(--chart-commission)';
  if(step.l==='Компенсации МП')return step.v>=0?'var(--chart-credit)':'var(--chart-expense)';
  return 'var(--chart-expense)';
}
function chartWaterfall(k){
  const st=rzSteps(k);
  const W=920,BH=24,GAP=7,PADL=185,PADR=130,H=st.length*(BH+GAP)+10;
  const base=Math.max(k.rozn,1), sc=(W-PADL-PADR)/base;
  let run=0,y=6,s=`<svg viewBox="0 0 ${W} ${H}" class="plot waterfall" role="img">`;
  st.forEach(step=>{
    let x0,w;const col=waterfallColor(step);
    if(step.t==='sub'||step.t==='add'){
      const from=run; run+=step.v;              /* sub: v<0 (расход) · add: v>0 (доход) */
      x0=PADL+run*sc; w=(from-run)*sc;
    } else {
      run=step.v; x0=PADL; w=step.v*sc;
    }
    if(w<0){x0+=w;w=-w;}
    w=Math.max(w,1.5);
    const pct=k.rozn?Math.abs(step.v)/k.rozn*100:0;
    const textCol=col==='var(--chart-profit)'||col==='var(--red)'?col:col==='var(--chart-revenue)'||col==='var(--chart-credit)'?'var(--metric-revenue)':col==='var(--chart-ad)'?'var(--metric-ad)':col==='var(--chart-logistics)'?'var(--metric-logistics)':col==='var(--chart-fixed)'?'var(--metric-fixed)':'var(--ink2)';
    s+=`<text x="${PADL-8}" y="${y+16}" text-anchor="end" font-size="10.5" font-weight="700" fill="var(--ink2)">${step.l}</text>`
     + `<rect x="${x0.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="${BH}" rx="3" fill="${col}" opacity="${(step.l==='Пост.Р + акруалс'||step.l==='Комиссия МП')?.68:1}"/>`
     + `<text x="${W-70}" y="${y+16}" text-anchor="end" font-size="10" font-weight="700" fill="${textCol}">${fi(step.v)}</text>`
     + `<text x="${W-4}" y="${y+16}" text-anchor="end" font-size="9.5" fill="var(--ink3)">${pct.toFixed(1).replace('.',',')}%</text>`;
    y+=BH+GAP;
  });
  return s+'</svg>';
}

/* ── таблица «шаги × месяцы» ── */
function rzStepTable(y,searchOK,months){
  const totK=meas(y,months,searchOK), steps=rzSteps(totK);
  const perM=months.map(m=>rzSteps(meas(y,[m],searchOK)));
  let h='<thead><tr><th>Показатель</th>'
    +months.map(m=>`<th>${MONTHS[m-1].slice(0,3)}</th>`).join('')
    +'<th>Итого</th><th title="доля от розничной цены">% розн.</th></tr></thead><tbody>';
  steps.forEach((s,i)=>{
    const cls=s.t==='res'?'total':(s.t==='base'?'rzbase':'');
    const nm=s.t==='sub'?`<span class="rzsub">${s.l}</span>`:(s.t==='add'?`<span class="rzadd">${s.l}</span>`:s.l);
    h+=`<tr class="${cls}"${s.n?` title="${s.n}"`:''}><td>${nm}</td>`
      +perM.map(P=>`<td>${fi(P[i]?P[i].v:0)}</td>`).join('')
      +`<td>${fi(s.v)}</td><td class="hl">${totK.rozn?fp1(Math.abs(s.v)/totK.rozn):'—'}</td></tr>`;
  });
  return h+'</tbody>';
}

/* ═══════════ ВКЛАДКА «РАЗБОР» ═══════════ */
function renderRazbor(el,y,q,sM){
  const searchOK=productFilter();
  const K=meas(y,sM,searchOK);
  if(!K.rozn){ el.innerHTML=rzStub(); return; }
  const per=sM.length<12?' · '+MONTHS[sM[0]-1]:'';
  const chart=chartCard(`Waterfall · ${y}${per}`,
    legItem('var(--chart-order)','Розничная цена')+legItem('var(--chart-revenue)','Выручка')+legItem('var(--chart-commission)','Комиссия',.68)+legItem('var(--chart-ad)','Реклама')+legItem('var(--chart-logistics)','Логистика')+legItem('var(--chart-fixed)','Пост.Р',.68)+legItem('var(--chart-expense)','Прочее / скидка')+legItem('var(--chart-credit)','Компенсации')+legItem('var(--chart-profit)','Прибыль'),
    chartWaterfall(K));
  el.innerHTML=section(`Разбор по месяцам · ${y}`,
      `розничная → скидка МП → выручка → комиссия → логистика → налог → прибыль · комиссия ${fp1(K.komRoznP)} от розничной, ${fp1(K.komP)} от реализованной`,
      rzStepTable(y,searchOK,sM))
    +chart
    +section(`Разбор по предметам · ${y}${per}`,'',breakdownTable(rzCols(y),y,q,'predmet',sM))
    +section(`Разбор по артикулам · ${y}${per}`,'',breakdownTable(rzCols(y),y,q,'artikul',sM));
}

/* ═══════════ ВКЛАДКА «КОМИССИЯ» ═══════════ */
function rzCols(y){
  return [
    {l:'Розничная',    t:'Цена розничная × Кол-во (до скидки площадки)',        fn:(m,f)=>fi(meas(y,m,f).rozn)},
    {l:'Скидка МП',    t:'Розничная − Реализовано. За счёт площадки, не наш расход', fn:(m,f)=>fi(meas(y,m,f).skidkaWB)},
    {l:'Реализовано',  t:'Выручка площадки — что заплатил покупатель (у WB «Вайлдберриз реализовал Товар (Пр)»)', fn:(m,f)=>fi(meas(y,m,f).vykr)},
    {l:'Вознаграждение МП',t:'Полное вознаграждение площадки без НДС = базовое ВВ + эквайринг + ПВЗ (что WB удерживает с нас)', fn:(m,f)=>{const k=meas(y,m,f);return fi(k.vv+k.ekvair+k.pvz);}},
    {l:'в т.ч. базовое',t:'Вознаграждение Вайлдберриз (ВВ) без НДС — базовая часть', fn:(m,f)=>fi(meas(y,m,f).vv)},
    {l:'в т.ч. эквайринг',t:'Компенсация платёжных услуг — часть вознаграждения площадки', fn:(m,f)=>fi(meas(y,m,f).ekvair)},
    {l:'в т.ч. ПВЗ',   t:'Возмещение за выдачу и возврат товаров на ПВЗ — часть вознаграждения площадки', fn:(m,f)=>fi(meas(y,m,f).pvz)},
    {l:'НДС с возн.',  t:'НДС с вознаграждения маркетплейса',              fn:(m,f)=>fi(meas(y,m,f).vvNds)},
    {l:'Ком.итого',    t:'Реализовано − К перечислению = Вознаграждение МП (уже с эквайрингом и ПВЗ) + НДС', fn:(m,f)=>fi(meas(y,m,f).kom)},
    {l:'Эквайр.счёт',  t:'Эквайринг типа «Комиссия за организацию платежа» — НЕ удержан из выплаты, площадка выставляет его отдельным счётом. В прибыли пока НЕ учитывается', fn:(m,f)=>{const v=meas(y,m,f).ekvBill;return v?fi(v):'—';}},
    {l:'Компенс',      t:'Компенсации площадки продавцу за брак/утерю/подмену (обоснования «Добровольная компенсация при возврате», «Компенсация ущерба»). Доход — прибавляется к прибыли', fn:(m,f)=>{const v=meas(y,m,f).komp;return v?fi(v):'—';}},
    {l:'Ком%розн',     t:'Комиссия ÷ Розничная цена',                     fn:(m,f)=>fp1(meas(y,m,f).komRoznP)},
    {l:'Ком%реализ',   t:'Комиссия ÷ Реализовано',                      fn:(m,f)=>fp1(meas(y,m,f).komP)},
  ];
}
/* Commission is always shown net of Ozon points, independent of the P&L toggle.
   CONS already contains net Ozon rows, so no repeat subtraction. */
function commissionMeasure(y,m,f){const k=meas(y,m,f);return curCo==='OZON'?nbAdjustOz(k):k;}
function commissionCols(y){
  const col=(l,t,fn)=>({l,t,fn:(m,f)=>fn(commissionMeasure(y,m,f))});
  const oz=curCo==='OZON',cons=curCo==='CONS',a=[];
  if(!oz)a.push(col(cons?'Розничная WB+Ozon':'Розничная WB','Розничный оборот из отчёта до скидки площадки; у Ozon — номинальная база',k=>fi(k.rozn)));
  a.push(col(oz||cons?'Выручка без баллов':'Реализовано','У Ozon исключены баллы за скидки, программы партнёров сохранены',k=>fi(k.vykr)));
  if(!oz)a.push(
    col('ВВ без НДС','Прямая колонка отчёта WB: Вознаграждение Вайлдберриз (ВВ), без НДС',k=>fi(k.vv)),
    col('НДС ВВ','Прямая колонка отчёта WB: НДС с вознаграждения',k=>fi(k.vvNds)),
    col('ПВЗ','Возмещение за выдачу и возврат на ПВЗ',k=>fi(k.pvz)),
    col('Эквайр. удержан','Компенсация платёжных услуг, удержанная из выплаты',k=>fi(k.ekvair)),
    col('Эквайр. счёт','Отдельно выставленный счёт: в текущей прибыли не учтён',k=>fi(k.ekvBill)));
  if(oz||cons)a.push(
    col('Ozon номинал','Номинальное вознаграждение Ozon по начислениям',k=>fi(k.komNom)),
    col('Ozon баллы','Баллы за скидки, вычитаемые из вознаграждения и выручки',k=>fi(k.bonus)),
    col('Ozon нетто','Номинальное вознаграждение минус баллы',k=>fi(k.komNom-k.bonus)));
  a.push(col('Ком. нетто','WB: реализовано минус к перечислению; Ozon: номинал минус баллы',k=>fi(k.kom)));
  if(!oz&&!cons)a.push(col('К перечисл.','Реализовано минус комиссия, по отчёту до прочих удержаний',k=>fi(k.kPerech)),
    col('Ком% розн.','Эффективная комиссия от розничного оборота до скидки WB',k=>fp1(k.komRoznP)));
  a.push(col('Ком% выручки','Эффективная комиссия от реализованной выручки, у Ozon без баллов',k=>k.vykr?fp1(k.komP):'—'));
  return a;
}
function renderKomWB(el,y,q,sM){
  const searchOK=productFilter(),oz=curCo==='OZON',cons=curCo==='CONS',netBase=oz||cons;
  const K=commissionMeasure(y,sM,searchOK);
  if(!K.rozn&&!K.vykr&&!K.kom&&!K.bonus){el.innerHTML=rzStub();return;}
  const base=k=>netBase?k.vykr:k.rozn;
  const komM=scopeSeries((yy,mm)=>commissionMeasure(yy,mm,searchOK).kom);
  const pctM=scopeSeries((yy,mm)=>{const k=commissionMeasure(yy,mm,searchOK);return base(k)?k.kom/base(k):NaN;});
  const label=netBase?'Ком% от выручки без баллов':'Ком% от розничной';
  const title=oz?'Комиссия Ozon без баллов':cons?'Комиссия WB + Ozon без баллов':'Комиссия МП и её доля от розничной';
  const chart=chartCard(`${title} · ${scopeTtl(y)}`,
    legItem('var(--chart-commission)','Удержания, ₽',.68)+legItem('var(--chart-credit)','Отрицательное нетто, ₽',.68)+legLine(label),
    chartBL(scopeAxis(),komM,pctM,{barColor:'var(--chart-commission)',negativeBarColor:'var(--chart-credit)',lineColor:'var(--chart-line)',lineFmt:v=>(v*100).toFixed(1).replace('.',',')+'%',barFmt:kf,leftTitle:'₽',rightTitle:'Ком %',lineSigned:true}));
  let sub=oz?'':`WB: ВВ без НДС ${fi(K.vv)} ₽ + НДС ${fi(K.vvNds)} ₽ + ПВЗ ${fi(K.pvz)} ₽ + удержанный эквайринг ${fi(K.ekvair)} ₽`;
  if(oz||cons)sub+=(sub?' · ':'')+`Ozon: номинал ${fi(K.komNom)} ₽ − баллы ${fi(K.bonus)} ₽ = ${fi(K.komNom-K.bonus)} ₽ нетто`;
  if(!oz&&Math.abs(K.komOther)>1)sub+=` · отличие от разложения: ${fi(K.komOther)} ₽`;
  tabTables(el,chart,'Комиссия',sub,commissionCols(y),y,q,sM);
}

function rzStub(){
  return `<div class="scaffold"><b>Нет данных финотчёта для кабинета «${curCo}».</b><br><br>
    Разбор и детализация комиссии строятся из еженедельного финансового отчёта маркетплейса.
    Для Ozon разложение по компонентам комиссии недоступно: в отчёте по начислениям
    вознаграждение приходит одной строкой, без разбивки на вознаграждение / НДС / эквайринг / ПВЗ.
    Для Ozon комиссия без баллов показывается на вкладке «Комиссия».</div>`;
}

