function fmtPrice(p){ return p===0 ? 'Бесплатно' : p.toLocaleString('ru-RU')+' ₽'; }

function render(cat){
  document.getElementById('svcDetail').innerHTML='';
  const list=document.getElementById('list'); list.innerHTML='';
  const items=SERVICES.filter(s=>s.cat===cat);
  const groups=[]; const seen={};
  items.forEach(s=>{
    const key=(cat==='filler'?s.subcat+'|':'')+s.name;
    if(seen[key]!==undefined){ groups[seen[key]].variants.push(s); }
    else { seen[key]=groups.length; groups.push({base:s, variants:[s]}); }
  });
  let lastGroup=null;
  groups.forEach((g,gi)=>{
    const s=g.base;
    if(cat==='filler'){
      const grp=s.subcat;
      if(grp!==lastGroup){ const l=document.createElement('div'); l.className='section-label'; l.textContent=FILLER_GROUPS[grp]||grp; list.appendChild(l); lastGroup=grp; }
    }
    const card=document.createElement('div'); card.className=s.special?'card card-special':'card';
    const multi=g.variants.length>1;
    const metaLine = multi ? s.duration : (s.drug ? `<span class="drug">${s.drug}</span> · ${s.duration}` : s.duration);
    // Цена видна сразу в списке (раньше — только внутри «Подробнее»);
    // для нескольких вариантов показываем «от» самой доступной цены.
    let priceRow = '';
    if (!s.special){
      const prices = g.variants.map(v => v.price).filter(p => typeof p === 'number');
      if (prices.length){
        const minP = Math.min(...prices);
        const label = multi ? 'от ' : '';
        priceRow = `<div class="card-price-row">${label}${priceHTML(minP)}</div>`;
      }
    }
    card.innerHTML=`
      <div class="card-top"><h3 class="card-name">${s.name}</h3></div>
      <div class="card-meta">${metaLine}</div>
      <p class="card-desc">${s.desc}</p>
      ${priceRow}
      <div class="card-btns"></div>`;
    const bwrap=card.querySelector('.card-btns');
    if(s.special){
      // Консультация: зовём клиента в чат. Мини-апп не может написать
      // от его имени, поэтому просим бота начать разговор первым,
      // а затем закрываемся — человек попадает в диалог с готовым вопросом.
      const a=document.createElement('button');
      a.className='card-book';
      a.type='button';
      a.textContent='Задать вопрос Екатерине';
      a.onclick=async ()=>{
        a.disabled=true; a.textContent='Открываем чат…';
        track('consult_click','консультация');
        const tg=window.Telegram?.WebApp;
        const u=tg?.initDataUnsafe?.user;
        try{
          if(u?.id){
            await fetch(CONSULT_PING_API,{method:'POST',headers:{'Content-Type':'application/json'},
              body:JSON.stringify({init_data:INIT_DATA, user_id:u.id, chat_id:u.id, user_name:u.first_name||''})});
          }
        }catch(e){ /* не дошло — всё равно уводим в чат */ }
        // Открываем именно чат с ботом: Telegram сам закроет приложение.
        // tg.close() вернул бы туда, откуда приложение открывали, — в список чатов.
        const BOT_LINK = 'https://t.me/Altyevabot';
        if (tg?.openTelegramLink) tg.openTelegramLink(BOT_LINK);
        else if (tg?.close) { window.open(BOT_LINK, '_blank'); tg.close(); }
        else window.open(BOT_LINK, '_blank');
      };
      bwrap.appendChild(a);
    } else {
      const box=document.createElement('div'); box.className=multi?'card-variants':'';
      g.variants.forEach(v=>{
        const btn=document.createElement('button'); btn.className='card-book'+(multi?' vbtn':'');
        btn.textContent=multi?('Подробнее · '+v.drug):'Подробнее';
        btn.onclick=()=>showServiceDetail(v, cat, s.name);
        box.appendChild(btn);
      });
      bwrap.appendChild(box);
    }
    list.appendChild(card);
  });
}

function svcPrice(s){
  if(s.price===0) return 'Бесплатно';
  if(s.rawprice) return s.price+' ₽';
  return s.price.toLocaleString('ru-RU')+' ₽';
}
function showServiceDetail(v, cat, groupName){
  document.getElementById('list').style.display='none';
  document.getElementById('chips').style.display='none';
  document.querySelectorAll('.map-cta').forEach(el=>el.style.display='none');
  const dd=document.getElementById('catDropdown'); if(dd) dd.style.display='none';
  const det=document.getElementById('svcDetail');
  det.innerHTML=`
    <div style="padding:8px 18px 0;">
      <button class="fback" onclick="closeServiceDetail()">← Назад к услугам</button>
      <div class="fdetail-card">
        <div class="fdetail-name">${groupName}</div>
        ${v.drug?`<div class="fdetail-drug">${v.drug}</div>`:''}
        <div class="fdetail-price" ${(typeof v.price==='number' && !v.rawprice) ? `data-base="${v.price}"` : ''}>${priceHTML(v.price, !!v.rawprice)}</div>
        <div class="fdetail-zone" style="margin:0 0 12px;">${v.duration}</div>
        <p class="fdetail-desc">${v.desc}</p>
        <a class="fdetail-book" href="${v.url}" target="_blank" onclick="track('book_click','${groupName} · ${v.drug||''}')">Записаться</a>
      </div>
    </div>`;
  window.scrollTo(0,0);
}
function closeServiceDetail(){
  document.getElementById('svcDetail').innerHTML='';
  document.getElementById('list').style.display='flex';
  document.getElementById('chips').style.display='flex';
  document.querySelectorAll('.map-cta').forEach(el=>el.style.display='block');
  const dd=document.getElementById('catDropdown'); if(dd && dd.classList.contains('show')) dd.style.display='block';
  window.scrollTo(0,0);
}

function initChips(){
  const top=document.getElementById('chips');
  const dd=document.getElementById('catDropdown');
  const SUBCATS=CATEGORIES.filter(c=>c.key!=='consultation');
  const bCons=document.createElement('button'); bCons.className='chip active'; bCons.textContent='Консультация';
  const bProc=document.createElement('button'); bProc.className='chip'; bProc.textContent='Процедуры';
  const bMap=document.createElement('button'); bMap.className='chip'; bMap.textContent='Подбор по зонам';
  top.appendChild(bCons); top.appendChild(bProc); top.appendChild(bMap);

  // dropdown с категориями
  const sel=document.createElement('select'); sel.className='cat-select';
  SUBCATS.forEach(sc=>{ const o=document.createElement('option'); o.value=sc.key; o.textContent=sc.label; sel.appendChild(o); });
  sel.onchange=()=>render(sel.value);
  dd.appendChild(sel);

  bProc.onclick=()=>{ bProc.classList.add('active'); bCons.classList.remove('active'); dd.classList.add('show'); render(sel.value); };
  bCons.onclick=()=>{ bCons.classList.add('active'); bProc.classList.remove('active'); dd.classList.remove('show'); render('consultation'); };
  bMap.onclick=()=>goPage('page-facemap');
  // старт: консультация
  render('consultation');
}

let PREV_PAGE = null;      // откуда пришли — чтобы «← Назад» вернул туда, а не всегда в «Ещё»
function goPage(id){
  const cur = document.querySelector('.page.active');
  if (cur && cur.id && cur.id !== id) PREV_PAGE = cur.id;
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  const page=document.getElementById(id);
  if(page) page.classList.add('active');
  document.querySelectorAll('.tab').forEach(t=>{
    // «Ещё» подсвечиваем, когда открыты его подстраницы (запись, уход)
    const moreOn = t.dataset.page==='page-more' && (id==='page-more'||id==='page-booking'||id==='page-care');
    t.classList.toggle('active', t.dataset.page===id || moreOn);
  });
  window.scrollTo(0,0);
  // Карта лояльности могла устареть (админ только что отметил визит) —
  // тихо перечитываем при заходе на страницу, не чаще раза в минуту.
  if (id === 'page-loyalty') refreshLoyaltyIfStale();
}
// Обновление карты: не чаще раза в 60 с, подпись Telegram живёт 24 ч
function refreshLoyaltyIfStale(){
  if (!_loyaltyAt) return;                                  // ещё ни разу не грузили — loadLoyalty сам сходит
  if (Date.now() - _loyaltyAt < 60000) return;
  loadLoyalty(undefined, true).catch(()=>{});
}
document.addEventListener('visibilitychange', () => {
  // Вернулись в приложение (из чата/из другого места) — обновляем устаревшую карту
  if (document.visibilityState === 'visible') refreshLoyaltyIfStale();
});
function initTabs(){
  document.querySelectorAll('.tab').forEach(tab=>{
    tab.onclick=()=>goPage(tab.dataset.page);
  });
  document.querySelectorAll('[data-go]').forEach(b=>{
    b.onclick=()=>goPage(b.getAttribute('data-go'));
  });
  document.querySelectorAll('[data-back]').forEach(b=>{
    b.onclick=()=>{
      const fallback = b.getAttribute('data-back');
      // На карту лояльности можно попасть и из «Записи» (кнопка «Мои визиты и скидка»).
      // Возвращаем туда, откуда пришли, а если не знаем — в «Ещё».
      const back = (PREV_PAGE === 'page-booking' || PREV_PAGE === 'page-more') ? PREV_PAGE : fallback;
      goPage(back);
    };
  });
}

// Заполняем select процедур в форме заявки
function initServiceSelect(){
  const sel=document.getElementById('rtService');
  SERVICES.forEach(s=>{
    const o=document.createElement('option');
    const label = s.drug ? `${s.name} · ${s.drug}` : s.name;
    o.value=label; o.textContent=label; sel.appendChild(o);
  });
}

// ===== Форма "нет подходящего времени" =====
const PREFERRED_TIME_API = API + '/preferred-time';
const CONSULT_PING_API  = API + '/consult-ping';
const EVENTS_API        = API + '/app-event';

// Подпись Telegram — доказывает, что запрос идёт из приложения, а не со стороны.
// Без неё сервер данные не отдаёт и заявки не принимает.
const INIT_DATA = (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData) || '';

// ===== Счётчик действий =====
// Пишем только значимые действия: записи, вопросы Кате, заявки, переносы.
// Открытия приложения и нажатия зон на карте лица НЕ пишем — каждое событие
// тратит запуск n8n, а пользы от них почти нет.
// Пишем событие в таблицу. Ошибки глушим: статистика не должна
// мешать человеку пользоваться приложением.
function track(event, label){
  try{
    const u = window.Telegram?.WebApp?.initDataUnsafe?.user;
    const payload = JSON.stringify({
      init_data: INIT_DATA,
      event: event,
      label: label || '',
      user_id: u?.id || '',
      user_name: [u?.first_name, u?.last_name].filter(Boolean).join(' ')
    });
    // keepalive — чтобы запрос дошёл, даже если приложение закрывается
    fetch(EVENTS_API, {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body: payload,
      keepalive: true
    }).catch(()=>{});
  }catch(e){}
}
function initRequestForm(){
  let sending = false;
  document.getElementById('rtSubmit').onclick=async ()=>{
    if (sending) return;
    const name=document.getElementById('rtName').value.trim();
    const phone=document.getElementById('rtPhone').value.trim();
    const service=document.getElementById('rtService').value;
    const when=document.getElementById('rtWhen').value.trim();
    const comment='';
    const st=document.getElementById('rtStatus');
    const digits = phone.replace(/\D/g,'');
    if(!name || !phone){ st.textContent='Пожалуйста, укажите имя и телефон.'; return; }
    if(digits.length < 10){ st.textContent='Проверьте номер телефона — нужно не меньше 10 цифр.'; return; }
    sending = true;
    const btn = document.getElementById('rtSubmit'); if (btn) btn.disabled = true;
    st.textContent='Отправляем…';
    const tg=window.Telegram?.WebApp?.initDataUnsafe?.user;
    try{
      const res = await fetch(PREFERRED_TIME_API,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({ init_data:INIT_DATA, user_id:tg?.id||'', user_name:name, username:tg?.username||'',
          phone, service, desired_time:when, comment })});
      let d = null; try { const raw = await res.json(); d = Array.isArray(raw) ? (raw[0]||{}) : raw; } catch(e){}
      if (!res.ok || (d && d.ok === false)) throw new Error('send_failed');
      st.textContent='✅ Спасибо! Екатерина свяжется с вами и подберёт время.';
      track('request_sent', service || '');
      document.getElementById('rtWhen').value=''; 
    }catch(e){ st.textContent='Не удалось отправить. Попробуйте ещё раз.'; }
    finally { sending = false; if (btn) btn.disabled = false; }
  };
}

// ===== Карта лояльности =====
const LOYALTY_API=API + '/loyalty-status';

// ===== Автоподстановка имени и телефона в форму заявки =====
// Телефон Telegram мини-аппам не отдаёт, поэтому берём его из нашей
// таблицы через тот же API, что и карту лояльности.
// ===== Персональная цена по карте лояльности =====
// Скидку знаем из уровня клиента. Один запрос на всё приложение:
// им пользуются и карта лояльности, и форма заявки, и цены.
const DISCOUNT_BY_LEVEL = { 'Серебро':3, 'Золото':5, 'Платина':7 };
let MY_DISCOUNT = 0, MY_LEVEL = '';
let _loyaltyPromise = null;
let _loyaltyAt = 0;                 // когда карту успешно загружали (для обновления по времени)
let _loyaltyForbidden = false;      // сервер ответил «forbidden» (подпись просрочена)
function getMyLoyalty(force){
  if (_loyaltyPromise && !force) return _loyaltyPromise;
  const u = window.Telegram?.WebApp?.initDataUnsafe?.user;
  if (!u?.id) return (_loyaltyPromise = Promise.resolve(null));
  _loyaltyPromise = fetch(`${LOYALTY_API}?user_id=${u.id}&init_data=${encodeURIComponent(INIT_DATA)}`, { cache: 'no-store' })
    .then(r => r.json())
    .then(raw => {
      const d = Array.isArray(raw) ? (raw[0] || {}) : (raw || {});
      // Сервер мог отказать (подпись просрочена/не из приложения): не кешируем
      // такой ответ, чтобы был повторный шанс при следующем открытии карты.
      if (!d || d.ok === false) { _loyaltyPromise = null; _loyaltyForbidden = true; return null; }
      _loyaltyForbidden = false;
      MY_LEVEL = d.level || '';
      MY_DISCOUNT = DISCOUNT_BY_LEVEL[MY_LEVEL] || 0;
      MY_REFERRAL_CODE = d.referral_code || '';
      MY_HISTORY = d.history || [];
      _loyaltyAt = Date.now();
      refreshPrices();
      // Перерисовываем карту «История посещений», когда пришла история визитов
      try { if (typeof renderFace === 'function') renderFace(); } catch(e){}
      return d;
    })
    .catch(() => { _loyaltyPromise = null; return null; });
  return _loyaltyPromise;
}
// Округляем вниз до 10 ₽ — в пользу клиента
function personalPrice(p){ return Math.floor(p * (100 - MY_DISCOUNT) / 100 / 10) * 10; }
function priceHTML(p, isRaw){
  if (p === 0) return 'Бесплатно';
  if (isRaw || typeof p !== 'number' || !isFinite(p)) return p + ' ₽';
  const f = n => n.toLocaleString('ru-RU') + ' ₽';
  if (!MY_DISCOUNT) return f(p);
  return `<span class="p-old">${f(p)}</span><span class="p-new">${f(personalPrice(p))}</span>`
       + `<div class="p-note">Ваша скидка ${MY_DISCOUNT}% · ${MY_LEVEL}. Учтётся при оплате на приёме</div>`;
}
// Пересчитать цены на открытом экране, когда пришла скидка
function refreshPrices(){
  document.querySelectorAll('.fdetail-price[data-base]').forEach(el => {
    el.innerHTML = priceHTML(+el.dataset.base);
  });
}

async function prefillContacts(){
  const tg = window.Telegram?.WebApp?.initDataUnsafe?.user;
  const nameEl  = document.getElementById('rtName');
  const phoneEl = document.getElementById('rtPhone');
  if(!nameEl || !phoneEl) return;

  // Имя знаем сразу из Telegram
  if(tg && !nameEl.value){
    nameEl.value = [tg.first_name, tg.last_name].filter(Boolean).join(' ');
  }
  if(!tg?.id) return;

  try{
    const d = (await getMyLoyalty()) || {};

    // поле может называться по-разному в зависимости от версии API
    const found = d.phone || d.phone_number || d.user_phone || d.telefon || '';
    if(found && !phoneEl.value){
      phoneEl.value = String(found);
      const hint = document.getElementById('rtPhoneHint');
      if(hint) hint.style.display = 'block';
    }
    if(d.user_name && !nameEl.value) nameEl.value = d.user_name;
  }catch(e){ /* не получилось — клиент впишет сам */ }
}

const TIERS=[
  {name:'Новый клиент',req:0,perk:'без скидки'},
  {name:'Серебро',req:3,perk:'скидка 3%'},
  {name:'Золото',req:6,perk:'скидка 5%'},
  {name:'Платина',req:10,perk:'скидка 7%'}
];
function pluralVisit(n){ n=Math.abs(n||0); const a=n%10,b=n%100;
  if(a===1&&b!==11)return 'визит'; if([2,3,4].includes(a)&&![12,13,14].includes(b))return 'визита'; return 'визитов'; }
function renderTiers(level){
  const el=document.getElementById('tiers'); el.innerHTML='';
  TIERS.forEach(t=>{
    const d=document.createElement('div'); d.className='tier'+(t.name===level?' current':'');
    d.innerHTML=`<span class="tier-name">${t.name}${t.req>0?`<span class="tier-req">от ${t.req} визитов</span>`:''}</span><span class="tier-perk">${t.perk}</span>`;
    el.appendChild(d);
  });
}
// Приглашение подруги: персональная реферальная ссылка
// Код приходит из loyalty API (referral_code). По ссылке t.me/Altyevabot?start=ref_<CODE>
// новый клиент автоматически привязывается к пригласившему.
let MY_REFERRAL_CODE = '';
let MY_HISTORY = [];   // история визитов [{service, date, date_fmt}] — для карты лица

// Маппинг названия услуги → зона лица (ключ из FACE_ZONES)
function mapServiceToZone(service){
  const s = String(service||'').toLowerCase();
  if (/губ/.test(s)) return 'lips';
  if (/носогуб/.test(s)) return 'nasolabial';
  if (/скул/.test(s)) return 'cheeks';
  if (/подбород/.test(s)) return 'chin';
  if (/углы нч|челюст|jawline/.test(s)) return 'jawline';
  if (/платизм|шея|нижняя треть/.test(s)) return 'neck';
  if (/декольте/.test(s)) return 'decollete';
  if (/глаз/.test(s)) return 'eyes';
  if (/межбров/.test(s)) return 'glabella';
  if (/лоб/.test(s)) return 'forehead';
  return '';
}
// Рекомендованный интервал повтора [min, max] в месяцах по типу процедуры
function repeatIntervalFor(service){
  const s = String(service||'').toLowerCase();
  if (/ботулин|ботокс|relatox|rentox|релатокс|рентокс|диспорт|ксеомин/.test(s)) return [4,6];
  if (/филлер|губ|скул|подбород|носогуб|углы нч|контур|бланшир|белатеро|tesoro|stylage|eptg/.test(s)) return [6,12];
  if (/биоревитал|мезо|коллаген|коллост|пент|реви|мезовартон|мезоксантин|коллост/.test(s)) return [1,2];
  if (/чистк|пилинг/.test(s)) return [1,2];
  if (/липолити/.test(s)) return [1,3];
  return null;
}
// Сколько целых месяцев прошло с даты визита (ISO YYYY-MM-DD)
function monthsSince(iso){
  if(!iso) return null;
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if(!m) return null;
  const d = new Date(+m[1], +m[2]-1, +m[3]);
  const now = new Date();
  let months = (now.getFullYear()-d.getFullYear())*12 + (now.getMonth()-d.getMonth());
  if (now.getDate() < d.getDate()) months--;
  return Math.max(0, months);
}
// Динамическая рекомендация «повторить через N–M мес»: скользит от даты визита,
// чтобы клиент каждый день видел, когда пора вернуться.
function recommendFor(service, iso){
  const rng = repeatIntervalFor(service);
  if(!rng) return null;
  const elapsed = monthsSince(iso);
  if (elapsed === null) return { text: `Повторить через ${rng[0]}–${rng[1]} мес`, overdue:false };
  const lo = rng[0] - elapsed;
  const hi = rng[1] - elapsed;
  if (hi <= 0) return { text: 'Пора повторить', overdue:true };
  const a = Math.max(1, Math.ceil(lo));
  const b = Math.max(1, Math.ceil(hi));
  if (a === b) return { text: `Повторить через ${a} мес`, overdue:false };
  return { text: `Повторить через ${a}–${b} мес`, overdue:false };
}
// Объём (мл) из названия услуги
function mlFor(service){
  const s = String(service||'');
  const m = s.match(/(\d+(?:[.,]\d+)?)\s*мл/i);
  if (m) return m[1] + ' мл';
  if (/губ|скул|подбород|носогуб/.test(s.toLowerCase())) return '1 мл';
  return '';
}
function shareInvite(){
  const me = window.Telegram?.WebApp?.initDataUnsafe?.user;
  const who = me?.first_name ? `${me.first_name} рекомендует` : 'Рекомендация';
  const link = MY_REFERRAL_CODE
    ? `https://t.me/Altyevabot?start=ref_${MY_REFERRAL_CODE}`
    : 'https://t.me/Altyevabot';
  const text = `${who}: косметолог Екатерина Алтыева, Санкт-Петербург, Лисичанская 6.\n\n` +
    `Перейди по ссылке и запишись — тебе скидка 10% на первый визит, а мне бонус на счёт. 💛\n\n` +
    `${link}`;
  try{ track('invite_share',''); }catch(e){}
  const url = 'https://t.me/share/url?url=' + encodeURIComponent(link) +
              '&text=' + encodeURIComponent(text);
  const tg = window.Telegram?.WebApp;
  if (tg?.openTelegramLink) tg.openTelegramLink(url);
  else window.open(url, '_blank');
}
document.addEventListener('click', e => { if (e.target && e.target.id === 'inviteShare') shareInvite(); });

// ===== Предстоящие визиты (из писем DIKIDI) =====
const DIKIDI_MANAGE = 'https://dikidi.ru/ru/recording';
const MON_SHORT = {'января':'янв','февраля':'фев','марта':'мар','апреля':'апр','мая':'мая','июня':'июн',
  'июля':'июл','августа':'авг','сентября':'сен','октября':'окт','ноября':'ноя','декабря':'дек'};
function renderUpcoming(list){
  const wrap = document.getElementById('upcomingWrap');
  const box  = document.getElementById('upcomingList');
  const ban  = document.getElementById('nextVisitBanner');
  if (!wrap || !box) return;
  wrap.style.display = 'block';

  if (!list.length){
    box.innerHTML = '<div class="up-empty">Предстоящих записей нет. '
      + '<a href="https://dikidi.net/ru/profile/katya_1788592" target="_blank" '
      + 'onclick="try{track(\'dikidi_click\',\'пустые предстоящие\')}catch(e){}">Записаться →</a></div>';
    if (ban) ban.style.display = 'none';
    return;
  }

  box.innerHTML = list.map(u => {
    const soon = (u.weekday === 'сегодня' || u.weekday === 'завтра')
      ? `<span class="up-soon">${u.weekday}</span>` : '';
    const wd = (u.weekday === 'сегодня' || u.weekday === 'завтра') ? '' : `, ${u.weekday}`;
    return `<div class="up-item">
      <div class="up-date"><b>${u.day}</b><span>${MON_SHORT[u.month] || u.month}</span></div>
      <div class="up-main">
        <div class="up-when">${u.day} ${u.month}${wd} в ${u.time}${soon}</div>
        <div class="up-sub">${u.duration_min ? u.duration_min + ' мин · ' : ''}Лисичанская 6</div>
      </div>
      <a class="up-manage" href="${DIKIDI_MANAGE}" target="_blank"
         onclick="try{track('dikidi_manage','${u.day} ${u.month} ${u.time}')}catch(e){}">Изменить</a>
    </div>`;
  }).join('')
  + `<p class="up-hint">Перенести или отменить можно в DIKIDI — войдите по номеру телефона, на который записывались.</p>`;

  // Плашка на вкладке «Запись» — только ближайшая
  if (ban){
    const u = list[0];
    const when = (u.weekday === 'сегодня' || u.weekday === 'завтра')
      ? `${u.weekday[0].toUpperCase() + u.weekday.slice(1)} в ${u.time}`
      : `${u.day} ${u.month} в ${u.time}`;
    ban.innerHTML = `<div><b>${when}</b>Ваша ближайшая запись${list.length > 1 ? ` · всего ${list.length}` : ''}</div><span class="arr">›</span>`;
    ban.className = 'next-banner';
    ban.style.display = 'flex';
    ban.onclick = () => goPage('page-loyalty');
  }
}

// Уровень → класс карты (металлический фон) + скелетон на время загрузки
const LEVEL_CLASS = { 'Серебро':'lvl-silver', 'Золото':'lvl-gold', 'Платина':'lvl-platinum' };
function paintLoyaltyLevel(level){
  const card = document.getElementById('loyaltyCard'); if (!card) return;
  card.classList.remove('lvl-silver','lvl-gold','lvl-platinum');
  const cls = LEVEL_CLASS[level]; if (cls) card.classList.add(cls);
}
function setLoyaltyLoading(on){
  const card = document.getElementById('loyaltyCard'); if (!card) return;
  card.classList.toggle('is-loading', !!on);
}
async function loadLoyalty(manualPhone, force){
  const lv=document.getElementById('loyLevel'), nm=document.getElementById('loyName'),
    vs=document.getElementById('loyVisits'), dc=document.getElementById('loyDiscount'),
    pr=document.getElementById('loyProgress'), fl=document.getElementById('loyFill'),
    ib=document.getElementById('inviteBonus'), inote=document.getElementById('inviteNote'),
    lt=document.getElementById('loyLast'), hw=document.getElementById('historyWrap'),
    hl=document.getElementById('historyList'), note=document.getElementById('loyNote');
  let url;
  if(manualPhone){ url=`${LOYALTY_API}?phone=${encodeURIComponent(manualPhone)}&init_data=${encodeURIComponent(INIT_DATA)}`; }
  else{
    const tg=window.Telegram?.WebApp?.initDataUnsafe?.user;
    if(!tg?.id){ lv.textContent='Недоступно'; note.textContent='Откройте приложение через бота, чтобы увидеть свою карту.'; renderTiers(''); return; }
    url=`${LOYALTY_API}?user_id=${tg.id}&init_data=${encodeURIComponent(INIT_DATA)}`;
  }
  lv.textContent='Загрузка…'; note.textContent='';
  setLoyaltyLoading(true);
  try{
    let d;
    if (manualPhone) { d = await (await fetch(url, { cache:'no-store' })).json(); }
    else { d = await getMyLoyalty(force); if (!d) throw new Error('no data'); }
    if (Array.isArray(d)) d = d[0] || {};
    if (d && d.ok === false) throw new Error('forbidden');
    const level=d.level||'Новый клиент'; const visits=d.totalVisits??0;
    setLoyaltyLoading(false);
    paintLoyaltyLevel(level);
    lv.textContent=level; nm.textContent=d.user_name||'';
    vs.textContent=`${visits} ${pluralVisit(visits)}`;
    fl.style.width=`${d.progressPercent??0}%`;
    const tier=TIERS.find(t=>t.name===level);
    dc.textContent = (tier && tier.perk!=='без скидки') ? `Ваша скидка: ${tier.perk.replace('скидка ','')}` : '';
    if(d.nextLevelAt){ const left=d.nextLevelAt-visits; pr.textContent=`До следующего уровня: ещё ${left} ${pluralVisit(left)}`; }
    else pr.textContent='Максимальный уровень достигнут';
    lt.textContent = d.lastVisitDate ? `Последний визит: ${d.lastVisitDate}` : '';
    renderTiers(level);
    // бонусы за подруг
    const bonus = +d.bonus || 0, invited = +d.invitedTotal || 0;
    if (ib) ib.textContent = bonus ? `${bonus.toLocaleString('ru-RU')} ₽` : '0 ₽';
    // крупный бонус наверху личного кабинета
    const btv = document.getElementById('bonusTopVal');
    if (btv) btv.textContent = bonus ? `${bonus.toLocaleString('ru-RU')} ₽` : '0 ₽';
    const bth = document.getElementById('bonusHero');
    if (bth) bth.classList.toggle('has-bonus', bonus > 0);
    if (inote) inote.textContent = invited
      ? `Вы привели ${invited} ${invited===1?'подругу':(invited<5?'подруги':'подруг')}, и они пришли. Бонус спишется при следующем визите.`
      : 'Бонус начисляется после того, как подруга придёт. До трёх подруг в месяц.';
    try{ renderUpcoming(d.upcoming || []); }catch(e){}
    if(d.recentServices && d.recentServices.length){
      hw.style.display='block'; hl.innerHTML='';
      d.recentServices.forEach(v=>{
        const svc = typeof v==='string' ? v : (v.service||'');
        const date = typeof v==='object' ? (v.date||'') : '';
        const it=document.createElement('div'); it.className='history-item';
        it.innerHTML=`<div class="history-service">${svc}</div>${date?`<div class="history-date">${date}</div>`:''}`;
        hl.appendChild(it);
      });
      note.textContent='';
    } else { hw.style.display='none'; note.textContent='Ждём вашего первого визита — тогда здесь появится история.'; }
  }catch(e){
    _loyaltyPromise = null;                                  // дадим шанс повторить при следующем заходе
    setLoyaltyLoading(false);
    lv.textContent='Ошибка'; renderTiers('');
    const expired = _loyaltyForbidden || (e && String(e.message) === 'forbidden');
    note.textContent = expired
      ? 'Сессия Telegram устарела. Закройте и снова откройте приложение через бота.'
      : 'Не удалось загрузить карту. Попробуйте позже.';
  }
}


initChips(); initTabs(); try{initServiceSelect()}catch(e){}; try{initRequestForm()}catch(e){}; try{getMyLoyalty()}catch(e){}; try{loadLoyalty()}catch(e){}; try{prefillContacts()}catch(e){};
if(window.Telegram && window.Telegram.WebApp){ const tg=window.Telegram.WebApp; tg.ready(); tg.expand();
  try{ if (tg.isVersionAtLeast && tg.isVersionAtLeast('6.1')){ tg.setHeaderColor && tg.setHeaderColor('#E8EDF1'); tg.setBackgroundColor && tg.setBackgroundColor('#E8EDF1'); } }catch(e){}
}

function initCare(){
  const grid=document.getElementById('careGrid');
  CARE.forEach(p=>{
    const b=document.createElement('button');
    b.className='proc-btn';
    b.innerHTML=`<span><span class="proc-title">${p.title}</span><br><span class="proc-sub">${p.sub}</span></span><span class="proc-arrow">→</span>`;
    b.onclick=()=>showCareMemo(p);
    grid.appendChild(b);
  });
}
function showCareMemo(p){
  document.getElementById('careGrid').style.display='none';
  document.getElementById('careSub').textContent='Сохраните памятку или сделайте скриншот.';
  const memo=document.getElementById('careMemo');
  memo.style.display='block';
  memo.innerHTML=`
    <button class="back" id="careBack">← Другая процедура</button>
    <h3 style="font-family:'Cormorant Garamond',serif;font-weight:600;font-size:24px;color:var(--steel-dk);margin:0 0 4px;">${p.title}</h3>
    <p style="font-size:14px;color:var(--muted);margin:0 0 18px;line-height:1.5;">${p.lead}</p>
    <p class="care-sect-h do">✓ Что делать</p>
    <ul class="care-ul">${p.do.map(x=>`<li><span class="ic">✓</span><span>${x}</span></li>`).join('')}</ul>
    <p class="care-sect-h dont">✕ Чего избегать</p>
    <ul class="care-ul">${p.dont.map(x=>`<li><span class="ic">✕</span><span>${x}</span></li>`).join('')}</ul>
    <p class="care-sect-h when">◷ Сроки</p>
    <ul class="care-ul"><li><span class="ic">◷</span><span>${p.when}</span></li></ul>
    <div class="care-alert">Если появились сильная боль, нарастающий отёк, температура или что-то беспокоит — <b>сразу напишите Екатерине</b>.</div>`;
  document.getElementById('careBack').onclick=()=>{
    memo.style.display='none';
    document.getElementById('careGrid').style.display='flex';
    document.getElementById('careSub').textContent='Выберите процедуру, которую вы сделали — покажу, как ухаживать за собой после.';
    window.scrollTo(0,0);
  };
  window.scrollTo(0,0);
}
initCare();




let faceActive = null;
function fmtP(p){ return p.toLocaleString('ru-RU')+' ₽'; }

function renderFace(){
  const svg = document.getElementById('faceSvg');
  // зоны, которые клиент уже делал (из истории визитов)
  const doneZones = new Set((MY_HISTORY||[]).map(h => mapServiceToZone(h.service)).filter(Boolean));
  let markup = '';
  SHAPES.forEach(shape=>{
    const meta = FACE_ZONES.find(z=>z.key===shape.key);
    const on = faceActive===shape.key ? ' is-on' : '';
    const done = doneZones.has(shape.key) ? ' has-history' : '';
    markup += `<g class="zone-g${on}${done}" data-zone="${shape.key}" style="cursor:pointer">`;
    shape.paths.forEach(d=>{
      markup += `<path class="zone-path" d="${d}"></path>`;
    });
    shape.paths.forEach(d=>{
      markup += `<path class="zone-hit" d="${d}"></path>`;
    });
    markup += `</g>`;
  });
  svg.innerHTML = markup;
  svg.querySelectorAll('[data-zone]').forEach(el=>{
    el.addEventListener('click', ()=>selectZone(el.getAttribute('data-zone')));
  });
  const hint = document.getElementById('fhint');
  const bar = document.getElementById('fmapToolbar');
  if (hint) {
    const zd = FACE_ZONES.find(z=>z.key===faceActive);
    hint.textContent = zd ? zd.title : '';
    if (bar) bar.style.display = zd ? 'flex' : 'none';
  }
  renderFaceHistory();
}

// История процедур клиента на карте лица: что делала, когда, мл, рекомендация + кнопки записи
const DIKIDI_BOOK_URL = 'https://dikidi.net/ru/profile/katya_1788592';
const BOT_LINK_FACE = 'https://t.me/Altyevabot';

function openDikidi(){ const tg=window.Telegram?.WebApp; if(tg?.openTelegramLink) tg.openTelegramLink(DIKIDI_BOOK_URL); else window.open(DIKIDI_BOOK_URL,'_blank'); }
function openKatyaChat(){
  const tg=window.Telegram?.WebApp;
  if(tg?.openTelegramLink) tg.openTelegramLink(BOT_LINK_FACE);
  else if(tg?.close){ window.open(BOT_LINK_FACE,'_blank'); tg.close(); }
  else window.open(BOT_LINK_FACE,'_blank');
}

function renderFaceHistory(){
  const box = document.getElementById('faceHistory');
  if (!box) return;
  const hist = (MY_HISTORY||[]).filter(h => mapServiceToZone(h.service));
  if (!hist.length){
    box.innerHTML = '<p class="fh-empty">Здесь появятся зоны, которые вы уже делали, и когда пора повторить.</p>';
    return;
  }
  // группируем по зоне, берём последнюю процедуру каждой зоны
  const byZone = {};
  hist.forEach(h => {
    const z = mapServiceToZone(h.service);
    if (!byZone[z] || (h.date && h.date > (byZone[z].date||''))) byZone[z] = h;
  });
  const zones = Object.keys(byZone);
  box.innerHTML = '<div class="fh-title">Вы уже делали</div>' + zones.map(z => {
    const h = byZone[z];
    const meta = FACE_ZONES.find(x => x.key === z);
    const ml = mlFor(h.service);
    const rec = recommendFor(h.service, h.date);
    const recHtml = rec
      ? `<div class="fh-rec${rec.overdue?' overdue':''}">${rec.text}</div>`
      : '';
    return `<div class="fh-item" data-zone="${z}">
      <div class="fh-zone">${meta ? meta.title : z}</div>
      <div class="fh-detail">${h.date_fmt || ''}${ml ? ' · ' + ml : ''}</div>
      ${recHtml}
      <div class="fh-actions">
        <button type="button" class="fh-book" data-z="${z}">Записаться</button>
        <button type="button" class="fh-write" data-z="${z}">Написать Кате</button>
      </div>
    </div>`;
  }).join('');
  box.querySelectorAll('.fh-item').forEach(el => {
    el.onclick = () => selectZone(el.dataset.zone);
  });
  box.querySelectorAll('.fh-book').forEach(b => {
    b.onclick = (e) => { e.stopPropagation(); track('book_click_face','история · '+(b.dataset.z)); openDikidi(); };
  });
  box.querySelectorAll('.fh-write').forEach(b => {
    b.onclick = (e) => { e.stopPropagation(); openKatyaChat(); };
  });
}

function selectZone(key){
  faceActive = key;
  // подсвечиваем зону и даём подсказку; список «Вы уже делали» — ниже
  document.querySelectorAll('.fh-item').forEach(el => {
    el.classList.toggle('selected', el.dataset.zone === key);
  });
  renderFace();
  const item = document.querySelector(`.fh-item[data-zone="${key}"]`);
  if (item) item.scrollIntoView({behavior:'smooth', block:'nearest'});
}

function initFaceMap(){
  renderFace();
}

initFaceMap();
