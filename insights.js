/* ═══════════ ИНСАЙТЫ (шаблонный пересказ цифр, без ИИ) ═══════════ */
function renderInsights(el,y,q){
  const searchOK=productFilter();
  const now=new Date(),nowY=now.getFullYear(),nowM=now.getMonth()+1;
  const lastM=(y<nowY)?12:(nowM-1);
  if(lastM<1){ el.innerHTML='<div class="scaffold">Для '+y+' ещё нет завершённых месяцев для анализа.</div>'; return; }
  const mName=MONTHS[lastM-1];
  /* ── Ozon: инсайты считаем от «выручки без баллов» = Выручка + Возврат + Партнёры
     (поле taxBase). Прибыль в ₽ база-независима (баллы — это переклассификация из
     выручки, прибыль не меняют), поэтому меняются только сама выручка и проценты
     «от выручки»: рентабельность, доставка%, хранение%, ДРР, цена выкупа.
     Только чистый Ozon — не Консолидация (иначе из базы выпадет выручка WB). */
  const OZ=(typeof curCo!=='undefined'&&curCo==='OZON');
  const ozAdj=m=>{ if(!OZ||!m)return m; const R=m.vykr-m.bonus;
    return Object.assign({},m,{ vykr:R, cena:DIV(R,m.vyks),
      pribFactP:DIV(m.pribFact,R), dostP:DIV(m.dost,R), hranP:DIV(m.hran,R),
      drrSa:DIV(m.rek,R), drr:DIV(m.rek,R) }); };
  const A=ozAdj(meas(y,[lastM],searchOK));
  const pm=lastM>1?{yy:y,mm:lastM-1}:{yy:y-1,mm:12};
  const P=ozAdj(meas(pm.yy,[pm.mm],searchOK)), Yq=ozAdj(meas(y-1,[lastM],searchOK));
  const ytdM=[];for(let i=1;i<=lastM;i++)ytdM.push(i);
  const YT=ozAdj(meas(y,ytdM,searchOK)), YTp=ozAdj(meas(y-1,ytdM,searchOK));
  const pc=(c,p)=>{ if(p==null||!isFinite(p)||p===0)return null; return (c-p)/Math.abs(p); };
  const ar=(c,p,profit=false)=>{ const d=pc(c,p); if(d==null)return '<span style="color:var(--ink3)">н/д</span>'; return `<span class="${profit?(d>=0?'pos':'neg'):'neutral-delta'}">${d>=0?'▲ +':'▼ '}${(d*100).toFixed(0)}%</span>`; };
  const pp=(c,p,profit=false)=>{ const d=(c-p)*100; return `<span class="${profit?(d>=0?'pos':'neg'):'neutral-delta'}">${d>=0?'+':''}${d.toFixed(1)} п.п.</span>`; };
  const preds=[...new Set(M.obshiy.filter(r=>r.y===y&&r.m===lastM&&searchOK(r)).map(r=>predmetOf(r.paG)))];
  const pr=preds.map(P0=>({p:P0,v:meas(y,[lastM],r=>predmetOf(r.paG)===P0&&searchOK(r)).pribFact})).sort((a,b)=>b.v-a.v);
  const top=pr.slice(0,3), bot=pr.filter(x=>x.v<0).slice(-3).reverse();
  const fixcpo=DIV(A.postAkr-A.acr,A.zaks);
  const card=(l,v,d,c='')=>`<div class="mc"><div class="ml">${l}</div><div class="mv ${c}" style="font-size:20px">${v}</div>${d?`<div class="md">${d}</div>`:''}</div>`;
  const block=(ttl,lines,full)=>`<div class="insb${full?' full':''}"><div class="insh">${ttl}</div>${lines.map(t=>`<div class="insl">${t}</div>`).join('')}</div>`;

  el.innerHTML=`
    <div class="sh"><div class="st">Инсайты · ${mName} ${y}</div><div class="sm2">последний завершённый месяц · пересказ таблиц и графиков (генерируется автоматически)${OZ||curCo==='CONS'?' · Ozon: выручка и проценты — без баллов':''}</div></div>
    <div class="mg" style="margin-bottom:16px">
      ${card(OZ?'Выручка (без баллов)':'Выручка (Выкуп,руб)',fi(A.vykr),`м/м ${ar(A.vykr,P.vykr)} · г/г ${ar(A.vykr,Yq.vykr)}`,'revenue-value')}
      ${card('Прибыль.Факт (асс.)',fi(A.pribFact),`м/м ${ar(A.pribFact,P.pribFact,true)} · г/г ${ar(A.pribFact,Yq.pribFact,true)}`,A.pribFact<0?'r':'g')}
      ${card('Рентабельность',fp(A.pribFactP),`м/м ${pp(A.pribFactP,P.pribFactP,true)}`,A.pribFactP<0?'r':'g')}
      ${card('Выкупаемость',fp(A.vkp),`м/м ${pp(A.vkp,P.vkp)}`,'neutral')}
    </div>
    <div class="inscol">
      ${block('💰 Итоги месяца',[
        `Выручка <b class="revenue-value">${fi(A.vykr)} ₽</b>, чистая прибыль <b class="${A.pribFact<0?'loss-value':'profit-value'}">${fi(A.pribFact)} ₽</b>, рентабельность <b class="${A.pribFactP<0?'loss-value':'profit-value'}">${fp(A.pribFactP)}</b>.`,
        `К предыдущему месяцу (${MONTHS[pm.mm-1]}): выручка ${ar(A.vykr,P.vykr)}, прибыль ${ar(A.pribFact,P.pribFact,true)}.`,
        `К тому же месяцу год назад (${mName} ${y-1}): выручка ${ar(A.vykr,Yq.vykr)}, прибыль ${ar(A.pribFact,Yq.pribFact,true)}.`,
        `Нарастающим итогом январь–${mName}: прибыль <b class="${YT.pribFact<0?'loss-value':'profit-value'}">${fi(YT.pribFact)} ₽</b> против <b class="${YTp.pribFact<0?'loss-value':'profit-value'}">${fi(YTp.pribFact)} ₽</b> год назад (${ar(YT.pribFact,YTp.pribFact,true)}).`,
        `Лидеры по прибыли: ${top.map(x=>`<b>${x.p}</b> (<b class="${x.v<0?'loss-value':'profit-value'}">${fi(x.v)} ₽</b>)`).join(', ')||'—'}.${bot.length?` Убыточные: ${bot.map(x=>`<b>${x.p}</b> (<b class="${x.v<0?'loss-value':'profit-value'}">${fi(x.v)} ₽</b>)`).join(', ')}.`:''}`,
      ],true)}
      ${block('📣 Реклама',[
        `Затраты на рекламу <b class="ad-value">${fi(A.rek)} ₽</b> (м/м ${ar(A.rek,P.rek)}, г/г ${ar(A.rek,Yq.rek)}).${A.rekEst?' ⚠ оценка 300 000 ₽ (записано <30к).':''}`,
        `ДРР от продаж <b>${fp1(A.drrSa)}</b>, от заказов <b>${fp1(A.drr)}</b>.`,
        `Стоимость привлечения: CPO <b class="ad-value">${fi(A.advCPO)} ₽</b>/заказ, CPS <b class="ad-value">${fi(A.advCPS)} ₽</b>/выкуп.`,
      ])}
      ${block('🚚 Логистика',[
        `Доставка <b class="logistics-value">${fi(A.dost)} ₽</b> (<b>${fp1(A.dostP)}</b> от выручки), хранение <b class="logistics-value">${fi(A.hran)} ₽</b> (<b>${fp1(A.hranP)}</b>).`,
        `Log.CPS <b class="logistics-value">${fi(A.logCPS)} ₽</b>/выкуп, Stock.CPS <b class="logistics-value">${f2(A.stockCPS)} ₽</b>/выкуп.`,
      ])}
      ${block('🏠 Постоянные расходы',[
        `Пост.Р(+акр) <b class="fixed-value">${fi(A.postAkr)} ₽</b> = постоянные <b class="fixed-value">${fi(A.postAkr-A.acr)} ₽</b> + акруалс <b class="fixed-value">${fi(A.acr)} ₽</b>.`,
        `Fix.CPO <b class="fixed-value">${fi(fixcpo)} ₽</b>/заказ.`,
      ])}
      ${block('🧾 Средний чек',[
        `Средний чек заказа <b class="order-value">${fi(A.srchek)} ₽</b> (м/м ${ar(A.srchek,P.srchek)}, г/г ${ar(A.srchek,Yq.srchek)}), цена выкупа <b class="revenue-value">${fi(A.cena)} ₽</b>.`,
        `Выкупаемость <b>${fp(A.vkp)}</b> (м/м ${pp(A.vkp,P.vkp)}, г/г ${pp(A.vkp,Yq.vkp)}).`,
      ])}
    </div>`;
}

