// Переписка — из вашей таблицы через n8n, по одному клиенту за раз
const _chatCache = {};
function resetChatCache(){ Object.keys(_chatCache).forEach(k => delete _chatCache[k]); }
async function loadChat(clientId){
  const id = String(clientId || '');
  if (!id) return [];
  if (_chatCache[id]) return _chatCache[id];
  try{
    const r = await fetch(`${API}/admin-messages?client_id=${encodeURIComponent(id)}&init_data=${encodeURIComponent(initData)}&user_id=${tgUser?.id}`, { cache:'no-store' });
    const raw = await r.json(); const d = Array.isArray(raw) ? raw[0] : raw;
    if (!d || d.ok === false) return null;
    _chatCache[id] = d.messages || [];
    return _chatCache[id];
  }catch(e){ return null; }
}
// Разметка переписки — используется и в карточке клиента (полная история),
// и во вкладке «TG → Чаты» (onlyDialog=true — без рассылок/уведомлений)
const isBroadcastMsg = m => m.role === 'bot' &&
  ['рассылка','памятка','напоминание','чаевые'].includes(String(m.intent||'').toLowerCase());
function chatBubblesHtml(list, onlyDialog){
  const src = onlyDialog ? list.filter(m => !isBroadcastMsg(m)) : list;
  const bubbles = src.slice(-60).map(m => {
    const when = esc(String(m.ts));
    // В строках бота поле text — копия вопроса клиента,
    // сам ответ лежит в отдельной колонке
    if (m.role === 'bot'){
      const t = m.reply || m.text;
      // метку ставим только на то, что отправили мы сами (в полной истории)
      const mark = !onlyDialog && isBroadcastMsg(m) ? `<i class="tagline">${esc(m.intent)}</i>` : '';
      return t ? `<div class="msg us">${esc(t)}${mark}</div>` : '';
    }
    let out = m.text ? `<div class="msg them"><i>${when}</i>${esc(m.text)}</div>` : '';
    if (m.reply) out += `<div class="msg us">${esc(m.reply)}</div>`;
    return out;
  }).join('');
  const title = onlyDialog ? 'Диалог с ботом' : 'Переписка с ботом';
  if (!src.length){
    const note = onlyDialog ? 'Сообщений нет — были только рассылки/уведомления.' : 'Сообщений нет.';
    return `<h4>${title}</h4><p class="sh-note" style="margin:0">${note}</p>`;
  }
  return `<h4>${title} · ${src.length} ${plural(src.length,'сообщение','сообщения','сообщений')}</h4>
    <div class="chat">${bubbles}</div>
    ${src.length > 60 ? '<p class="sh-note" style="margin:8px 0 0">Показаны последние 60.</p>' : ''}`;
}

const tg = window.Telegram?.WebApp;
const initData = tg?.initData || '';
const tgUser = tg?.initDataUnsafe?.user || null;
try{ tg?.ready(); tg?.expand(); if (tg?.isVersionAtLeast?.('6.1')){ tg.setHeaderColor?.('#E8EDF1'); tg.setBackgroundColor?.('#E8EDF1'); } }catch(e){}

const MONTHS = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
const WEEK   = ['воскресенье','понедельник','вторник','среда','четверг','пятница','суббота'];
const pad = n => String(n).padStart(2,'0');
const todayISO = () => { const d=new Date(); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; };

(function(){ const d=new Date(); const t=`${WEEK[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  document.getElementById('today').textContent = t[0].toUpperCase()+t.slice(1); })();

function parseDMY(s){
  s = String(s||'').trim();
  let m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);   // 30.09.2026
  if (m) return new Date(+m[3], +m[2]-1, +m[1]);
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);          // 2026-09-30 (ISO)
  if (m) return new Date(+m[1], +m[2]-1, +m[3]);
  return null;
}
// Ключ для группировки карточек по дню — без него записи с разным
// форматом даты (30.09.2026 и 2026-09-30) за один день не склеятся
function dayGroupKey(s){ const d = parseDMY(s); return d ? `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}` : String(s); }
function dayTitle(s){
  const d=parseDMY(s); if(!d) return s;
  const t=new Date(); t.setHours(0,0,0,0);
  const diff=Math.round((t-d)/86400000);
  const base=`${d.getDate()} ${MONTHS[d.getMonth()]}`;
  if(diff===0) return `Сегодня, ${base}`;
  if(diff===1) return `Вчера, ${base} <span class="past">· не отмечено</span>`;
  return `${base}, ${WEEK[d.getDay()]} <span class="past">· не отмечено</span>`;
}
function fmtPhone(p){ p=String(p||''); return p.length===11?`+${p[0]} ${p.slice(1,4)} ${p.slice(4,7)}-${p.slice(7,9)}-${p.slice(9)}`:p; }
function esc(s){ return String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

// Список процедур для выпадающего списка.
// Источник — прайс из Supabase (PRICES, приходит из /admin-prices), а если он ещё не загружен —
// статичный список SERVICES из admin-data.js (фолбэк).
function servicesList(){
  try {
    if (typeof PRICES !== 'undefined' && PRICES){
      const arr = Object.keys(PRICES).map(l => ({ l, d: PRICES[l].d, p: PRICES[l].new ?? PRICES[l].old }));
      if (arr.length) return arr;
    }
  } catch(e){}
  return SERVICES;
}
// Выпадающий список процедур: подходящие по длительности — наверху
function serviceSelect(duration, preset){
  const list = servicesList();
  const match = duration ? list.filter(s=>s.d===duration) : [];
  const rest  = list.filter(s=>!match.includes(s));
  const opt = s => `<option${preset && s.l===preset ? ' selected' : ''}>${esc(s.l)}</option>`;
  let h = '<option value="">Выберите процедуру</option>';
  if(match.length){
    h += `<optgroup label="Подходит по времени · ${duration} мин">` + match.map(opt).join('') + '</optgroup>';
    h += '<optgroup label="Все процедуры">' + rest.map(opt).join('') + '</optgroup>';
  } else {
    h += rest.map(opt).join('');
  }
  return `<select class="svc">${h}</select>`;
}

// Откуда пришёл клиент — спрашиваем только у новых
const SOURCES = ['По приглашению','Instagram','Рекомендация','Прямая ссылка','Визитка','Сам в боте','Другое'];
const FRIEND_OFF = 1000;      // (устарело) фиксированная скидка подруге — заменена на 10%
const FRIEND_DISC = 10;       // скидка подруге на первый визит, % (реферальная программа)
const INVITE_LIMIT = 3;       // сколько приглашённых в месяц даёт бонус

// ---- Способ оплаты визита: нал или карта ----
// Для налоговой лимит по карте — 2 400 000 ₽ за календарный год (см. вкладку «Карта»).
const PAY_LIMIT = 2400000;
// Налог самозанятых (НПД) с оплат по карте: 4% — ставка с юрлиц/ИП.
const NPD_RATE = 4;
// Разметка выбора оплаты — одинаковая для сегодняшней карточки, «без записи» и правки визита
function payBoxHtml(){
  return `<div class="paybox" data-pay="" data-tax="">
    <label class="f">Оплата</label>
    <div class="paysel">
      <button type="button" data-pay="cash">Нал</button>
      <button type="button" data-pay="card">Карта</button>
    </div>
    <label class="chk tax-box hidden"><input type="checkbox" class="tax-cb"> Налог внесён</label>
  </div>`;
}
// Проводка чипов: onPick(pay, taxPaid). Возвращает { get, set }
function wirePay(host, onPick){
  const box = host.querySelector('.paysel'); if (!box) return null;
  const taxBox = host.querySelector('.tax-box');
  let pay = host.dataset.pay || '';
  let tax = host.dataset.tax === '1';
  function paint(){
    box.querySelectorAll('button[data-pay]').forEach(b => b.classList.toggle('on', b.dataset.pay === pay));
    if (taxBox){
      taxBox.classList.toggle('hidden', pay !== 'card');
      const cb = taxBox.querySelector('.tax-cb'); if (cb) cb.checked = tax;
    }
  }
  box.querySelectorAll('button[data-pay]').forEach(b => b.onclick = () => {
    pay = (pay === b.dataset.pay) ? '' : b.dataset.pay;
    host.dataset.pay = pay;
    if (pay !== 'card') tax = false;
    host.dataset.tax = tax ? '1' : '';
    paint(); onPick && onPick(pay, tax);
  });
  if (taxBox) taxBox.querySelector('.tax-cb').onchange = e => {
    tax = e.target.checked; host.dataset.tax = tax ? '1' : '';
    onPick && onPick(pay, tax);
  };
  paint();
  return { get pay(){ return pay; }, get tax(){ return tax; }, set(p, t){
    pay = (p === 'card' || p === 'cash') ? p : '';
    tax = t === true || t === 1 || t === '1';
    host.dataset.pay = pay; host.dataset.tax = tax ? '1' : '';
    paint();
  }};
}
// Бонусы «приведи подругу»
async function postReferral(body){
  try{
    const r = await fetch(`${API}/admin-referral`, { method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ init_data:initData, user_id:tgUser?.id, ...body }) });
    const raw = await r.json(); const d = Array.isArray(raw) ? raw[0] : raw;
    return (d && d.ok) ? d : null;
  }catch(e){ return null; }
}
// по карточкам: кому начислить за подругу и у кого списать бонус
function readBonusActions(){
  const out = { accrue: [], spend: [] };
  document.querySelectorAll('.card[data-row], [data-walk]').forEach(card => {
    const list = card.querySelector('.proc-list');
    const procs = list ? readProcs(list) : [];
    if (!procs.length) return;
    const row = card.dataset.row;
    if (row && marks[row]?.came !== true) return;              // только пришедшие
    const disc = +(card.dataset.disc || 0);
    let sum = 0;
    procs.forEach(pr => {
      if (typeof pr.price === 'number') { sum += pr.price; return; }
      const t = toPay(pr.service, disc); if (t) sum += t.pay;
    });
    const phone = card.dataset.p || String(card.querySelector('.w-phone')?.value || '').replace(/\D/g,'');
    if (card.dataset.inviter){
      const [invPhone, invName] = card.dataset.inviter.split('|');
      out.accrue.push({ phone: invPhone, inviter_name: invName,
        friend_phone: phone,
        friend_name: (card.querySelector('.name')?.textContent || card.querySelector('.w-name')?.value || '').trim(),
        visit_sum: Math.max(0, sum - FRIEND_OFF) });
    }
    const bonus = +(card.dataset.bonus || 0);
    if (bonus > 0 && card.querySelector('.use-bonus')?.checked && phone)
      out.spend.push({ phone, amount: Math.min(bonus, sum) });
  });
  return out;
}

function sourceBox(){
  return `<div class="srcbox">
    <label class="f">Откуда пришёл клиент?</label>
    <div class="src-chips">${SOURCES.map(s => `<button type="button" class="src-chip" data-src="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    <div class="invbox hidden">
      <label class="f">Кто привёл</label>
      <input class="inv-find" type="search" placeholder="имя или телефон" autocomplete="off">
      <div class="inv-hits"></div>
      <div class="inv-picked hidden"></div>
    </div>
  </div>`;
}
function wireSource(host, onChange){
  host.querySelectorAll('.src-chip').forEach(b => b.onclick = () => {
    const on = b.classList.contains('on');
    host.querySelectorAll('.src-chip').forEach(x => x.classList.remove('on'));
    if (!on) b.classList.add('on');
    // «По приглашению» — показываем поиск того, кто привёл
    const box = host.querySelector('.invbox');
    const byInvite = !on && b.dataset.src === 'По приглашению';
    if (box){
      box.classList.toggle('hidden', !byInvite);
      if (!byInvite){
        const card = host.closest('[data-disc]');
        if (card){ delete card.dataset.inviter; card.dataset.ref = '0'; }
        box.querySelector('.inv-picked').classList.add('hidden');
        repaintProcPrices();
      }
    }
    onChange();
  });
  wireInviter(host);
}
const readSource = host => host?.querySelector('.src-chip.on')?.dataset.src || '';

// ---- одна строка «процедура + цена» ----
function procRowHTML(duration, preset){
  return `<div class="proc">
    ${serviceSelect(duration, preset)}
    <div class="pp">
      <span class="pp-txt">выберите процедуру</span>
      <input class="pp-input hidden" type="number" inputmode="numeric" placeholder="сумма, ₽">
      <button type="button" class="pp-edit">изменить цену</button>
      <button type="button" class="pp-reset hidden">по прайсу</button>
      <button type="button" class="proc-x" aria-label="Убрать процедуру">×</button>
    </div>
  </div>`;
}
// Сколько взять с клиента: цена по прайсу минус его скидка по карте
function toPay(label, disc){
  const p = priceOf(label, new Date().toISOString().slice(0,10));
  if (typeof p !== 'number') return null;
  const d = +disc || 0;
  return { base: p, pay: d ? Math.floor(p * (100 - d) / 100 / 10) * 10 : p, disc: d };
}
function paintProcPrice(row){
  const sel = row.querySelector('.svc'), txt = row.querySelector('.pp-txt');
  const card = row.closest('[data-disc]');
  const disc = +(card?.dataset.disc || 0);
  if (!sel.value) { txt.innerHTML = 'выберите процедуру'; return; }
  const t = toPay(sel.value, disc);
  if (!t) { txt.innerHTML = 'нет в прайсе'; return; }
  // скидка подруге (10% на первый визит) и списание бонуса — только на первой процедуре визита
  const first = card && card.querySelector('.proc') === row;
  let pay = t.pay, notes = [];
  if (t.disc) notes.push(`скидка ${t.disc}%`);
  if (first && card?.dataset.first_disc === '1'){
    const off = Math.floor(pay * FRIEND_DISC / 100 / 10) * 10;
    pay = Math.max(0, pay - off); notes.push(`−${FRIEND_DISC}% по приглашению`);
  }
  if (first && +(card?.dataset.bonus || 0) > 0 && card.querySelector('.use-bonus')?.checked){
    const used = Math.min(+card.dataset.bonus, pay);
    pay -= used; notes.push(`бонус −${rub(used)}`);
  }
  txt.innerHTML = `<b class="pay">${rub(pay)}</b>` +
    (pay !== t.base ? ` <s>${rub(t.base)}</s>` : '') +
    (notes.length ? ` <span>${notes.join(' · ')}</span>` : ' <span>по прайсу</span>');
}
// пересчитать все открытые карточки — когда подгрузились скидки клиентов
function repaintProcPrices(){ document.querySelectorAll('.proc').forEach(paintProcPrice); }

function wireProc(row, onChange){
  const sel = row.querySelector('.svc'), txt = row.querySelector('.pp-txt');
  const edit = row.querySelector('.pp-edit'), inp = row.querySelector('.pp-input');
  const reset = row.querySelector('.pp-reset'), del = row.querySelector('.proc-x');
  const refresh = () => paintProcPrice(row);
  sel.onchange = () => { refresh(); onChange(); };
  edit.onclick = () => {
    const t = toPay(sel.value, +(row.closest('[data-disc]')?.dataset.disc || 0));
    if (t && !inp.value) inp.value = t.pay;
    inp.classList.remove('hidden'); reset.classList.remove('hidden');
    edit.classList.add('hidden'); txt.classList.add('hidden'); inp.focus(); onChange();
  };
  reset.onclick = () => {
    inp.value = ''; inp.classList.add('hidden'); reset.classList.add('hidden');
    edit.classList.remove('hidden'); txt.classList.remove('hidden'); onChange();
  };
  inp.oninput = onChange;
  del.onclick = () => {
    const host = row.parentElement;
    if (host.querySelectorAll('.proc').length > 1) { row.remove(); onChange(); }
    else { sel.value = ''; reset.onclick(); refresh(); onChange(); }
  };
  refresh();
}
function addProc(host, duration, onChange, preset){
  host.insertAdjacentHTML('beforeend', procRowHTML(duration, preset));
  wireProc(host.lastElementChild, onChange);
  onChange();
}
// Поиск того, кто привёл: по имени или телефону среди клиентов
function wireInviter(host){
  const box = host.querySelector('.invbox'); if (!box) return;
  const card = host.closest('[data-disc]') || host;
  const find = box.querySelector('.inv-find'), hits = box.querySelector('.inv-hits'), picked = box.querySelector('.inv-picked');
  find.addEventListener('input', () => {
    const q = find.value.trim().toLowerCase(), qd = q.replace(/\D/g,'');
    if (q.length < 2){ hits.innerHTML = ''; return; }
    const list = (CLIENTS || []).filter(c => !c.archived && c.phone &&
        ((qd.length >= 3 && String(c.phone).includes(qd)) || shownName(c).toLowerCase().includes(q)))
      .slice(0, 6);
    hits.innerHTML = list.map(c => {
      const over = c.invited_month >= INVITE_LIMIT;
      return `<button type="button" class="inv-hit" data-ph="${esc(c.phone)}" data-nm="${esc(shownName(c))}"${over ? ' disabled' : ''}>
        ${esc(shownName(c))}<i>${c.invited_month ? `привела ${c.invited_month} в этом месяце` : 'ещё никого не приводила'}${
        over ? ' · лимит' : ''}</i></button>`;
    }).join('') || '<p class="sh-note" style="margin:6px 2px">Никого не нашлось</p>';
    hits.querySelectorAll('.inv-hit').forEach(b => b.onclick = () => {
      card.dataset.inviter = b.dataset.ph + '|' + b.dataset.nm;
      card.dataset.ref = '1';
      picked.innerHTML = `Привела <b>${esc(b.dataset.nm)}</b> · подруге минус ${rub(FRIEND_OFF)} <button type="button" class="inv-x">×</button>`;
      picked.classList.remove('hidden'); hits.innerHTML = ''; find.value = '';
      picked.querySelector('.inv-x').onclick = () => {
        delete card.dataset.inviter; card.dataset.ref = '0';
        picked.classList.add('hidden'); repaintProcPrices(); updateCount();
      };
      repaintProcPrices(); updateCount();
    });
  });
}

// что выбрано: [{service, price}] — price null значит «по прайсу»
function readProcs(host){
  return [...host.querySelectorAll('.proc')].map(r => ({
    service: r.querySelector('.svc').value,
    price: r.querySelector('.pp-input').classList.contains('hidden') ? null : (+r.querySelector('.pp-input').value || 0)
  })).filter(x => x.service);
}

let BOOKINGS = [];
const marks = {};      // row_number -> {came:true|false, services:[{service, price}]}

function showState(title, text){
  const box = document.getElementById('stateBox');
  box.innerHTML = `<b>${title}</b>${text||''}`;
  box.classList.remove('hidden');
  box.classList.toggle('is-loading', /Загружаю/.test(title));
}

async function load(){
  if(!tgUser){ showState('Откройте через бота','Эта страница работает только внутри Telegram.'); return; }
  let r, txt;
  try{
    const url = `${API}/admin-pending?init_data=${encodeURIComponent(initData)}&user_id=${tgUser.id}`;
    r = await fetch(url, { cache:'no-store' });
    txt = await r.text();
  }catch(e){
    // Сюда попадаем, если сервер не ответил вовсе или браузер заблокировал
    // ответ. Обычно это значит, что воркфлоу выключен или упал.
    showState('Нет связи с сервисом',
      'Скорее всего, воркфлоу <b style="display:inline;font:inherit;color:inherit">Admin Visits API</b> в n8n выключен или упал с ошибкой.<br><br><small style="opacity:.7">' + esc(String(e && e.message || e)) + '</small>');
    return;
  }
  let raw;
  // пустое тело при 200 — это «нет ожидающих записей» (цепочка в n8n может не дойти до Respond)
  if (!String(txt || '').trim() && r.status === 200) raw = { ok:true, items: [] };
  else {
    try{ raw = JSON.parse(txt); }
    catch(e){
      showState('Сервис ответил с ошибкой', `Код ${r.status}.<br><br><small style="opacity:.7">${esc(String(txt).slice(0,160))}</small>`);
      return;
    }
  }
  const d = Array.isArray(raw) ? raw[0] : raw;
  if(r.status === 404 || d?.code === 404){
    showState('Сервис выключен','Включите воркфлоу Admin Visits API в n8n (тумблер Active).');
    return;
  }
  if(!d || d.ok === false){
    const why = d?.mode ? `<br><br><small style="opacity:.7">${esc(d.mode)}</small>` : '';
    showState('Нет доступа','Страница только для администратора.' + why);
    return;
  }
  BOOKINGS = d.items || [];
  render();
}

function render(){
  document.getElementById('stateBox').classList.add('hidden');
  document.getElementById('main').classList.remove('hidden');
  document.getElementById('bar').classList.remove('hidden');

  const list = document.getElementById('list');
  if(!BOOKINGS.length){
    list.innerHTML = '<div class="state all-done" style="padding:24px 8px 8px"><b>Всё отмечено</b>Неотмеченных записей нет. Если кто-то приходил без записи — добавьте ниже.</div>';
  } else {
    let html=''; let last='';
    BOOKINGS.forEach(b=>{
      const gk = dayGroupKey(b.date);
      if(gk!==last){ html += `<p class="day">${dayTitle(b.date)}</p>`; last=gk; }
      html += `
      <div class="card" data-row="${b.row_number}" data-dur="${b.duration_min||0}" data-disc="0" data-svc="${esc(b.service||'')}" data-p="${esc(String(b.phone||'').replace(/\D/g,'').slice(-10))}">
        <div class="meta">${esc(b.time)}${b.duration_min?` · ${b.duration_min} мин`:''}</div>
        <div class="name">${esc(b.client_name||'Без имени')}</div>
        ${b.phone?`<a class="phone" href="tel:+${esc(b.phone)}">${esc(fmtPhone(b.phone))}</a>`:''}
        <div class="lvl" data-p="${esc(String(b.phone||'').replace(/\D/g,'').slice(-10))}"></div>
        <div class="seg">
          <button type="button" data-act="came">Была</button>
          <button type="button" data-act="no">Не пришла</button>
        </div>
        <div class="svcbox hidden">
          <div class="bonusbox hidden"></div>
          <label class="f">Процедуры</label>
          <div class="proc-list"></div>
          <button type="button" class="add-proc">+ Было несколько процедур</button>
          ${payBoxHtml()}
          <div class="src-host"></div>
          <label class="chk murm-chk"><input type="checkbox" class="murm-cb"> Мурманск</label>
          <div class="err">Выберите процедуру</div>
        </div>
      </div>`;
    });
    list.innerHTML = html;
  }

  list.querySelectorAll('.card[data-row]').forEach(card=>{
    const row = card.dataset.row;
    card.querySelectorAll('.seg button').forEach(btn=>{
      btn.onclick = ()=>{
        const act = btn.dataset.act;
        const cur = marks[row]?.came;
        const next = act==='came' ? (cur===true?undefined:true) : (cur===false?undefined:false);
        if(next===undefined) delete marks[row]; else marks[row] = { ...(marks[row]||{}), came:next };
        // возвращаем выбранную оплату, если «Была» нажали заново
        if (marks[row] && card._pay){
          marks[row].pay_method = card._pay.pay;
          marks[row].tax_paid = card._pay.pay === 'card' && card._pay.tax === true;
        }
        paintCard(card);
        updateCount();
      };
    });
    const host = card.querySelector('.proc-list');
    const sync = () => {
      marks[row] = { ...(marks[row]||{}), services: readProcs(host) };
      host.querySelectorAll('.svc').forEach(s => s.classList.remove('invalid'));
      card.querySelector('.err').classList.remove('show');
      updateCount();
    };
    addProc(host, +card.dataset.dur || 0, sync, card.dataset.svc || undefined);
    card.querySelector('.add-proc').onclick = () => addProc(host, 0, sync);
    // способ оплаты: нал / карта (+ отметка «налог внесён» для карты)
    const pays = wirePay(card.querySelector('.paybox'), (pay, tax) => {
      marks[row] = { ...(marks[row]||{}), pay_method: pay, tax_paid: pay === 'card' && tax === true };
      updateCount();
    });
    card._pay = pays;
    // источник спрашиваем только у новых — данные о клиентах могут
    // прийти позже, поэтому блок рисуем отдельной функцией
    paintSource(card);
  });
  updateCount();
  paintLevels();
  fetchClientsData().then(renderTodayActivity);
}

// Лента активности в мини-аппе за последние сутки — по всем клиентам сразу,
// чтобы было видно, кто чем интересовался, не заходя в каждую карточку.
function renderTodayActivity(){
  const box = document.getElementById('actBox');
  if (!box) return;
  const cutoff = Date.now() - 24*3600*1000;
  const rows = [];
  (CLIENTS || []).forEach(c => {
    (c.activity || []).forEach(a => {
      const t = Date.parse(a.ts);
      if (!isNaN(t) && t >= cutoff) rows.push({ c, a, t });
    });
  });
  rows.sort((x,y) => y.t - x.t);
  if (!rows.length){ box.innerHTML = ''; return; }
  box.innerHTML = `<p class="section">Активность в приложении · за сутки</p>` +
    rows.slice(0, 20).map((r,i) => `
    <div class="act-row" data-i="${i}">
      <div class="act-info">
        <div class="act-top"><b>${esc(shownName(r.c))}</b><span>${esc(timeAgo(r.a.ts))}</span></div>
        <div class="act-text">${esc(r.a.text)}</div>
      </div>
      <button type="button" class="act-btn" data-i="${i}">Написать</button>
    </div>`).join('');
  box.querySelectorAll('.act-btn').forEach(btn => btn.onclick = () => {
    const r = rows[+btn.dataset.i];
    openComposer([r.c], shownName(r.c));
  });
}

function paintCard(card){
  const m = marks[card.dataset.row];
  const [bCame,bNo] = card.querySelectorAll('.seg button');
  bCame.className = m?.came===true ? 'on-came' : '';
  bNo.className   = m?.came===false ? 'on-no' : '';
  card.classList.toggle('is-came', m?.came===true);
  card.classList.toggle('is-no',   m?.came===false);
  card.querySelector('.svcbox').classList.toggle('hidden', m?.came!==true);
}

// ----- Клиенты без записи -----
let walkSeq = 0;
function addWalk(){
  const id = ++walkSeq;
  const el = document.createElement('div');
  el.className='card walk'; el.dataset.walk=id; el.dataset.disc='0';
  el.innerHTML = `
    <span class="wtitle">Клиент без записи</span><button class="x" type="button" aria-label="Убрать">×</button>
    <div class="row2">
      <div><label class="f" style="margin-top:0">Телефон</label><input class="w-phone" type="tel" inputmode="tel" placeholder="+7 900 000-00-00"></div>
      <div><label class="f" style="margin-top:0">Имя</label><input class="w-name" type="text" placeholder="Имя"></div>
    </div>
    <label class="f">Процедуры</label>
    <div class="proc-list"></div>
    <button type="button" class="add-proc">+ Было несколько процедур</button>
    ${payBoxHtml()}
    <div class="src-host"></div>
    <label class="chk murm-chk"><input type="checkbox" class="murm-cb"> Мурманск</label>
    <label class="f">Дата визита</label>
    <input class="w-date" type="date" value="${todayISO()}" max="${todayISO()}">
    <div class="err">Нужны телефон и процедура</div>`;
  el.querySelector('.x').onclick = ()=>{ el.remove(); updateCount(); };
  // как только введён телефон — подставляем скидку этого клиента
  el.querySelector('.w-phone').addEventListener('input', () => {
    const digits = el.querySelector('.w-phone').value.replace(/\D/g,'').slice(-10);
    const c = (CLIENTS || []).find(x => String(x.phone||'').slice(-10) === digits);
    el.dataset.disc = (c && c.discount) || 0;
    if (c && c.murmansk) el.querySelector('.murm-cb').checked = true;
    el.querySelectorAll('.proc').forEach(paintProcPrice);
  });
  el.querySelectorAll('input,select').forEach(i=>i.addEventListener('input',()=>{
    i.classList.remove('invalid'); el.querySelector('.err').classList.remove('show'); updateCount();
  }));
  document.getElementById('walkins').appendChild(el);
  const host = el.querySelector('.proc-list');
  const sync = () => { el.querySelector('.err').classList.remove('show'); updateCount(); };
  addProc(host, 0, sync);
  el.querySelector('.add-proc').onclick = () => addProc(host, 0, sync);
  wirePay(el.querySelector('.paybox'), () => updateCount());
  const srcHost = el.querySelector('.src-host');
  srcHost.innerHTML = sourceBox();
  wireSource(srcHost, sync);
  el.querySelector('.w-phone').focus();
  updateCount();
}
document.getElementById('addWalk').onclick = addWalk;

// что выбрано в блоке оплаты: { pay: 'cash'|'card'|'', tax: boolean }
function readPay(host){
  const box = host?.querySelector('.paybox') || host;
  const pay = box?.dataset.pay || '';
  return { pay: (pay === 'card' || pay === 'cash') ? pay : '',
           tax: pay === 'card' && box?.dataset.tax === '1' };
}
function collectWalkins(){
  return [...document.querySelectorAll('[data-walk]')].map(el=>({
    el,
    phone: el.querySelector('.w-phone').value.trim(),
    name:  el.querySelector('.w-name').value.trim(),
    services: readProcs(el.querySelector('.proc-list')),
    source: readSource(el.querySelector('.src-host')),
    murmansk: !!el.querySelector('.murm-cb')?.checked,
    date:  el.querySelector('.w-date').value || todayISO(),
    pay_method: readPay(el).pay,
    tax_paid: readPay(el).tax
  }));
}

function plural(n,a,b,c){ const x=n%10,y=n%100; return x===1&&y!==11?a:(x>=2&&x<=4&&(y<12||y>14))?b:c; }
function updateCount(){
  const marked = Object.values(marks).filter(m=>m.came!==undefined).length;
  const procs  = Object.values(marks).reduce((s,m)=>s+((m.came===true?(m.services||[]).length:0)),0)
               + [...document.querySelectorAll('[data-walk]')].reduce((s,el)=>s+readProcs(el.querySelector('.proc-list')).length,0);
  const walks  = document.querySelectorAll('[data-walk]').length;
  const total  = BOOKINGS.length;
  const parts=[];
  if(total) parts.push(`<b>${marked} из ${total}</b> отмечено`);
  if(walks) parts.push(`${walks} без записи`);
  if(procs) parts.push(`${procs} ${plural(procs,'процедура','процедуры','процедур')}`);
  document.getElementById('count').innerHTML = parts.join('<br>') || 'Нечего сохранять';
  document.getElementById('saveBtn').disabled = marked===0 && walks===0;
}

function toast(kind, text){
  const t=document.getElementById('toast'); t.className='toast '+kind; t.textContent=text;
  window.scrollTo({top:0,behavior:'smooth'});
}

document.getElementById('saveBtn').onclick = async ()=>{
  // проверка: «Была» без процедуры и незаполненные формы
  let ok = true, firstBad = null;
  document.querySelectorAll('.card[data-row]').forEach(card=>{
    const m = marks[card.dataset.row];
    if(m?.came===true && !(m.services||[]).length){
      ok=false; card.querySelectorAll('.svc').forEach(s=>s.classList.add('invalid'));
      card.querySelector('.err').classList.add('show'); firstBad = firstBad || card;
    }
  });
  const walks = collectWalkins();
  walks.forEach(w=>{
    const digits = w.phone.replace(/\D/g,'');
    if(digits.length<10 || !w.services.length){
      ok=false;
      if(digits.length<10) w.el.querySelector('.w-phone').classList.add('invalid');
      if(!w.services.length) w.el.querySelectorAll('.svc').forEach(s=>s.classList.add('invalid'));
      w.el.querySelector('.err').classList.add('show'); firstBad = firstBad || w.el;
    }
  });
  if(!ok){ firstBad?.scrollIntoView({behavior:'smooth',block:'center'}); return; }

  const bookings = BOOKINGS
    .filter(b=>marks[b.row_number] && marks[b.row_number].came!==undefined)
    .map(b=>({ row_number:b.row_number, date:b.date, time:b.time, client_name:b.client_name, phone:b.phone,
               came:marks[b.row_number].came, services:marks[b.row_number].services||[],
               source:marks[b.row_number].source||'',
               pay_method: marks[b.row_number].pay_method||'',
               tax_paid: marks[b.row_number].came===true && marks[b.row_number].tax_paid===true,
               murmansk: !!document.querySelector(`.card[data-row="${b.row_number}"] .murm-cb`)?.checked }));
  const walkins = walks.map(w=>({ phone:w.phone, name:w.name, services:w.services, date:w.date, source:w.source||'', murmansk:w.murmansk,
                                  pay_method:w.pay_method||'', tax_paid:w.tax_paid===true }));

  const btn=document.getElementById('saveBtn'); btn.disabled=true; btn.textContent='Сохраняю…';
  try{
    const r = await fetch(`${API}/admin-save`,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({ init_data:initData, user_id:tgUser?.id, bookings, walkins })});
    const raw = await r.json(); const d = Array.isArray(raw)?raw[0]:raw;
    if(!d || d.ok===false) throw new Error('forbidden');

    const bits=[];
    if(d.came)    bits.push(`${d.came} ${plural(d.came,'визит','визита','визитов')}`);
    if(d.no_show) bits.push(`${d.no_show} ${plural(d.no_show,'неявка','неявки','неявок')}`);
    if(d.walkins) bits.push(`${d.walkins} без записи`);
    toast('ok', '✅ Сохранено: ' + (bits.join(', ')||'изменений нет'));
    try{ tg?.HapticFeedback?.notificationOccurred('success'); }catch(e){}

    // Бонусы: начисляем пригласившей, списываем у того, кто пришёл
    const acts = readBonusActions();
    const refJobs = [
      ...acts.accrue.map(a => postReferral({ kind:'начисление', ...a })),
      ...acts.spend.map(s  => postReferral({ kind:'списание', phone:s.phone, amount:s.amount, note:'визит' })),
    ];
    if (refJobs.length){
      const refRes = await Promise.all(refJobs);
      const refFails = refRes.filter(x => !x).length;
      if (refFails){
        toast('bad', `⚠️ Бонусы за подругу не начислились (${refFails} ${plural(refFails,'операция','операции','операций')}). Проверьте, что воркфлоу «Рефералы» включён в n8n.`);
      } else {
        toast('ok', '✅ Сохранено. ' + [
          acts.accrue.length ? `Бонус начислен за ${acts.accrue.length} ${plural(acts.accrue.length,'подругу','подруг','подруг')}` : '',
          acts.spend.length ? `Бонус списан` : ''].filter(Boolean).join(' · '));
      }
    }

    // Памятки клиентам — тем, кто пришёл. Отдельный запрос: если он
    // не пройдёт, отметки всё равно уже сохранены.
    const cameVisits = bookings.filter(x => x.came === true)
      .flatMap(x => x.services.map(s => ({ phone:x.phone, name:x.client_name, service:s.service, date:x.date })))
      .concat(walkins.flatMap(w => w.services.map(s => ({ phone:w.phone, name:w.name, service:s.service, date:w.date }))));
    if (cameVisits.length){
      try{
        const ctrl = new AbortController(); const tmr = setTimeout(() => ctrl.abort(), 12000);
        const ar = await fetch(`${API}/aftercare-send`, { method:'POST', signal:ctrl.signal,
          headers:{'Content-Type':'application/json'},
          body: JSON.stringify({ init_data:initData, user_id:tgUser?.id, visits:cameVisits }) });
        clearTimeout(tmr);
        const araw = await ar.json(); const ad = Array.isArray(araw) ? araw[0] : araw;
        if (ad && ad.sent) {
          toast('ok', '✅ Сохранено: ' + (bits.join(', ')||'изменений нет') +
            `\n💬 Памятка по уходу ушла ${ad.sent} ${plural(ad.sent,'клиенту','клиентам','клиентам')}`);
        }
      }catch(e){ /* памятки не критичны */ }
    }

    Object.keys(marks).forEach(k=>delete marks[k]);
    document.getElementById('walkins').innerHTML='';
    CLIENTS = null; _clientsPromise = null;      // визиты изменились — клиентов перечитаем
    CARD_DATA = null;                            // и «Карту» перечитаем при открытии
    await load();
  }catch(e){
    toast('bad','Не удалось сохранить. Ничего не потерялось — попробуйте ещё раз.');
  }finally{
    btn.textContent='Сохранить'; updateCount();
  }
};

load();

// ============================================================
// ВКЛАДКИ
// ============================================================
function showTab(t){
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  document.getElementById('tabVisits').classList.toggle('hidden', t !== 'visits');
  document.getElementById('tabClients').classList.toggle('hidden', t !== 'clients');
  document.getElementById('tabRevenue').classList.toggle('hidden', t !== 'revenue');
  document.getElementById('tabCard').classList.toggle('hidden', t !== 'card');
  document.getElementById('tabChats').classList.toggle('hidden', t !== 'chats');
  document.getElementById('pageTitle').textContent = { visits:'Сегодня', clients:'Клиенты', revenue:'Выручка', card:'Карта', chats:'TG' }[t];
  if (t === 'visits' && Date.now() - _clientsAt > 60000) { CLIENTS = null; _clientsPromise = null; fetchClientsData().then(renderTodayActivity); }  // не чаще раза в минуту — не грузим Google Sheets лишний раз
  if (t === 'clients') loadClients();   // сама решит: показать готовое или загрузить
  if (t === 'revenue') loadRevenue();
  if (t === 'card') loadCard();
  if (t === 'chats') loadChats();
  window.scrollTo(0, 0);
}
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => showTab(b.dataset.tab));

// ============================================================
// КЛИЕНТЫ
// ============================================================
let CLIENTS = null, SUMMARY = null, SLEEP_DAYS = 130;
let SEG = 'all', QUERY = '', SORT = 'last';
let BOOK_DAY = null;             // null — «Все записи», иначе ISO-дата выбранного дня календаря
let CAL_MONTH = null;            // { y, m } — какой месяц сейчас открыт в календаре (m: 0-11)
const MONTH_NAMES = ['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'];
// через сколько дней ближайшая запись
function daysTo(iso){
  const m = String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return null;
  const d = new Date(+m[1], +m[2]-1, +m[3]);
  const t = new Date(); t.setHours(0,0,0,0);
  return Math.round((d - t) / 86400000);
}
// запись клиента именно в этот день (а не обязательно ближайшая вообще)
function bookingOnDay(c, day){
  return c.upcoming.find(u => u.date === day);
}
// сетка месяца: counts — { 'ГГГГ-ММ-ДД': число записей }
function buildCalendar(counts){
  const t0 = new Date(); t0.setHours(0,0,0,0);
  if (!CAL_MONTH) CAL_MONTH = { y: t0.getFullYear(), m: t0.getMonth() };
  const { y, m } = CAL_MONTH;
  const startOffset = (new Date(y, m, 1).getDay() + 6) % 7;   // Пн = 0
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const todayIso = `${t0.getFullYear()}-${pad(t0.getMonth()+1)}-${pad(t0.getDate())}`;
  let cells = '';
  for (let i = 0; i < startOffset; i++) cells += `<div class="cal-day empty"></div>`;
  for (let d = 1; d <= daysInMonth; d++){
    const iso = `${y}-${pad(m+1)}-${pad(d)}`;
    const n = counts[iso] || 0;
    const cls = ['cal-day'];
    if (iso === todayIso) cls.push('today');
    if (n) cls.push('has');
    if (BOOK_DAY === iso) cls.push('on');
    cells += `<button type="button" class="${cls.join(' ')}" data-day="${iso}"><b>${d}</b>${n ? `<i>${n}</i>` : ''}</button>`;
  }
  const total = Object.values(counts).reduce((s,n) => s + n, 0);
  return `<div class="cal-wrap">
    <div class="cal-nav">
      <button type="button" id="calPrev">‹</button>
      <b>${MONTH_NAMES[m]} ${y}</b>
      <button type="button" id="calNext">›</button>
    </div>
    <div class="cal-grid">
      ${['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(w => `<span class="cal-wd">${w}</span>`).join('')}
      ${cells}
    </div>
    <div class="cal-reset"><button type="button" id="calAll">${BOOK_DAY ? 'Показать все записи' : 'Все записи'} · ${total}</button></div>
  </div>`;
}

let TG_WHEN = 'all';            // сегодня / неделя / все — внутри фильтра «TG», по дате подписки
const TG_WHENS = [
  { k:'all',   l:'Все' },
  { k:'today', l:'Сегодня' },
  { k:'week',  l:'Неделя' },
];
// сколько дней назад клиент подписался на бота (по first_seen)
function joinedWhen(c, k){
  const n = daysTo(c.first_seen);
  if (n === null) return false;
  if (k === 'today') return n === 0;
  if (k === 'week')  return n <= 0 && n >= -7;
  return true;
}

// ============================================================
// ЧЕРЕЗ СКОЛЬКО ДНЕЙ КЛИЕНТУ ПОРА ПОВТОРИТЬ — по его последней процедуре.
// Поменять срок: исправить число и загрузить файл заново.
// ============================================================
const REPEAT_DAYS = {
  botox:             130,   // ботулинотерапия
  filler:            270,   // филлеры: губы, скулы, подбородок, носогубные
  biorevitalization: 120,   // биоревитализация
  collagen:          120,   // коллагенотерапия
  blanching:          90,   // бланширование
  lipolytics:         60,   // липолитики — курсом
  mesohair:           45,   // мезотерапия волос — курсом
  cleaning:           75,   // чистка лица
  peeling:            60,   // пилинги — курсом
};
const DEFAULT_REPEAT = 130;  // если процедура неизвестна
const DUE_WINDOW     = 14;   // «пора повторить» — за сколько дней до срока

const CAT_TITLE = { botox:'Ботокс', filler:'Филлеры', biorevitalization:'Биоревитализация', collagen:'Коллаген',
  blanching:'Бланширование', lipolytics:'Липолитики', mesohair:'Мезо волос', cleaning:'Чистка', peeling:'Пилинг',
  consult:'Консультации', other:'Прочее' };
// Как процедура звучит в фразе «пора повторить …»
const CAT_PROC  = { botox:'ботокс', filler:'филлер', biorevitalization:'биоревитализацию', collagen:'коллагенотерапию',
  blanching:'бланширование', lipolytics:'курс липолитиков', mesohair:'мезотерапию волос', cleaning:'чистку лица', peeling:'пилинг' };

// Готовый текст памятки для конкретной процедуры, с обращением по имени
function prepTextFor(label, firstNameStr){
  const p = PREP_TEXTS[label];
  if (!p) return '';
  const hello = firstNameStr ? `${firstNameStr}, ` : '';
  return `${hello}подготовка к процедуре «${label}» ${p.icon}\n\n` + p.items.map(x => '• ' + x).join('\n');
}

// Памятка без обращения — её добавляем после напоминания о записи
function prepBodyFor(label){
  const p = PREP_TEXTS[label];
  if (!p) return '';
  return `Как подготовиться к процедуре «${label}» ${p.icon}\n\n` + p.items.map(x => '• ' + x).join('\n');
}

// Визит засчитывается в карту лояльности, если была настоящая процедура.
// Консультация и бесплатные коррекции (ботокса, губ) — не в счёт.
function countsForLoyalty(service){
  const s = String(service||'').toLowerCase();
  if (/консультац/.test(s)) return false;
  if (/коррекция\s+прошлых\s+процедур/.test(s)) return false;
  if (/коррекция\s+губ/.test(s)) return false;
  return true;
}
function careKey(label){
  const s = String(label||'').toLowerCase();
  if (/консультац/.test(s)) return null;
  if (/мезо\s*волос|волос/.test(s)) return 'mesohair';
  if (/пилинг/.test(s)) return 'peeling';
  if (/чистк/.test(s)) return 'cleaning';
  if (/бланшир|белатеро|белотеро/.test(s)) return 'blanching';
  if (/коллаген|коллост/.test(s)) return 'collagen';
  if (/липолит|lipolong/.test(s)) return 'lipolytics';
  if (/биорев|пентакле|реви|мезовартон/.test(s)) return 'biorevitalization';
  if (/ботул|ботокс|rentox|релатокс|гипергидроз|платизм|жеват|десн|гипертонус|прошлых процедур/.test(s)) return 'botox';
  if (/филлер|губ|скул|подбород|носогуб|углы|челюст|stylage|tesoro|eptg|выведение|гел/.test(s)) return 'filler';
  return null;
}

// Пересчёт статуса клиента с учётом срока его процедуры
function enrichClients(){
  if (!CLIENTS) return;
  CLIENTS.forEach(c => {
    const known = (c.history || []).find(h => careKey(h.service));
    c.last_cat    = known ? careKey(known.service) : '';
    c.repeat_days = REPEAT_DAYS[c.last_cat] || DEFAULT_REPEAT;
    const d = c.days_since;
    if (!c.visits_count)             c.segment = 'none';
    else if (d > c.repeat_days)      c.segment = 'sleeping';
    else if (c.visits_count >= 3)    c.segment = 'regular';
    else                             c.segment = 'active';
    c.due = !!c.visits_count && d !== null && d <= c.repeat_days && d >= c.repeat_days - DUE_WINDOW;
    // Был только на консультации и больше не приходил
    const hist = c.history || [];
    c.only_consult = hist.length > 0 && hist.every(h => /консультац/i.test(h.service || ''));
  });
}

const SEGS = [
  { k:'all',      l:'Все' },
  { k:'booked',   l:'Записаны' },
  { k:'due',      l:'Пора повторить' },
  { k:'active',   l:'1–2 визита' },
  { k:'murmansk', l:'Мурманск' },
  { k:'archived', l:'Скрытые' },
  { k:'consult',  l:'Не вернулись после консультации' },
];
// Группировка тех же сегментов для панели фильтра — чисто для отображения,
// на сам список фильтров и inSeg() не влияет. «Пора повторить» сюда не включаем:
// он уже есть карточкой-счётчиком сверху, дублировать не нужно.
const FILTER_GROUPS = [
  { title: 'Показать', keys: ['all','booked','active','consult'] },
  { title: 'Папки',    keys: ['murmansk','archived'] },
];
// Сегменты, доступные не через панель, а через карточки сверху (VIP, «давно не были») —
// у них тоже должно быть название для кнопки рассылки «Написать: ...»
const SEG_NAMES = Object.fromEntries(SEGS.map(s => [s.k, s.l]));
SEG_NAMES.vip = 'VIP';
SEG_NAMES.sleeping = 'Давно не были';
const shownName = c => c.name || (c.phone ? fmtPhone(c.phone) : 'Без имени');
// Кто уже записан — тому «пора» и «давно не были» не пишем
const inSeg = (c, k) => {
  if (k === 'archived') return !!c.archived;
  if (c.archived)       return false;          // архивных не показываем нигде
  if (k === 'murmansk') return !!c.murmansk;   // отдельная папка — сами клиенты остаются и в обычных списках
  if (k === 'all')      return true;
  if (k === 'booked')   return c.upcoming.length > 0 && (!BOOK_DAY || bookingOnDay(c, BOOK_DAY));
  if (k === 'tg')       return !!c.can_message && joinedWhen(c, TG_WHEN);   // зарегистрирован в боте
  if (k === 'due')      return c.due && !c.upcoming.length;
  if (k === 'sleeping') return c.segment === 'sleeping' && !c.upcoming.length;
  if (k === 'consult')  return c.only_consult && !c.upcoming.length;
  if (k === 'vip')      return c.visits_count > 5;
  return c.segment === k;
};

function cState(title, text){
  const s = document.getElementById('cState');
  s.innerHTML = `<b>${title}</b>${text || ''}`;
  s.classList.remove('hidden');
  s.classList.toggle('is-loading', /Загружаю/.test(title));
  document.getElementById('cMain').classList.add('hidden');
}

// ---- Уровень клиента на карточках визитов: Катя видит скидку до оплаты ----
let _clientsPromise = null;
let _clientsAt = 0;   // когда клиенты последний раз успешно загружены
let CLIENTS_MS = 0;
async function clientsRequest(){
  const t0 = performance.now();
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 180000);
  try{
    const r = await fetch(`${API}/admin-clients?init_data=${encodeURIComponent(initData)}&user_id=${tgUser.id}`, { signal: ctl.signal, cache: 'no-store' });
    const raw = await r.json();
    CLIENTS_MS = performance.now() - t0;
    return Array.isArray(raw) ? raw[0] : raw;
  } finally { clearTimeout(t); }
}
// ---- Память о последнем списке: «Клиенты» открываются сразу, свежее подгружается фоном ----
let CLIENTS_STALE = false, CLIENTS_CACHE_AT = 0;
const cacheKey = () => 'adm_clients_v1_' + (tgUser ? tgUser.id : '');
function saveClientsCache(d){
  try{ localStorage.setItem(cacheKey(), JSON.stringify({ at: Date.now(), clients: d.clients, summary: d.summary || {}, sleeping_after: d.sleeping_after || 130 })); }catch(e){}
}
function primeFromCache(){
  if (CLIENTS || !tgUser) return false;
  try{
    const c = JSON.parse(localStorage.getItem(cacheKey()) || 'null');
    if (!c || !Array.isArray(c.clients) || !c.clients.length) return false;
    CLIENTS = c.clients; SUMMARY = c.summary || {}; SLEEP_DAYS = c.sleeping_after || 130;
    CLIENTS_STALE = true; CLIENTS_CACHE_AT = c.at || 0;
    enrichClients(); paintLevels();
    return true;
  }catch(e){ return false; }
}
const hhmm = ms => { const d = new Date(ms); return String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0'); };
function setStaleNote(txt){
  const n = document.getElementById('staleNote'); if (!n) return;
  n.textContent = txt || ''; n.classList.toggle('hidden', !txt);
}
function fetchClientsData(){
  if (_clientsPromise || !tgUser) return _clientsPromise;
  primeFromCache();
  _clientsPromise = clientsRequest()
    .then(d => {
      if (d && d.ok !== false && Array.isArray(d.clients)) {
        const wasStale = CLIENTS_STALE;
        CLIENTS_STALE = false;
        saveClientsCache(d);
        CLIENTS = d.clients; SUMMARY = d.summary || {}; SLEEP_DAYS = d.sleeping_after || 130;
        _clientsAt = Date.now();
        enrichClients();
        paintLevels();
        setStaleNote('');
        const v = document.querySelector('.ver');
        if (v) v.textContent = v.textContent.replace(/ · ответ .*$/, '') + ` · ответ ${(CLIENTS_MS/1000).toFixed(1)} с`;
        if (wasStale){
          if (!document.getElementById('cMain').classList.contains('hidden')){ renderSummary(); renderSegs(); renderClients(); }
          if (!document.getElementById('tabVisits').classList.contains('hidden')) renderTodayActivity();
        }
        checkLiveComposer();
      }
      return d;
    })
    .catch(() => null);
  return _clientsPromise;
}
// Пока открыта рассылка, в DIKIDI могли записать новых людей — подсказываем
let LIVE_COMPOSER = null;
function checkLiveComposer(){
  if (!LIVE_COMPOSER || document.getElementById('sheetBg').classList.contains('hidden')) return;
  LIVE_COMPOSER.check();
}
document.addEventListener('visibilitychange', () => {
  // Вернулась из чата клиента в приложение — тихо проверяем, нет ли новых записей
  if (document.visibilityState !== 'visible' || !LIVE_COMPOSER || !tgUser) return;
  if (Date.now() - _clientsAt < 60000) { checkLiveComposer(); return; }
  _clientsPromise = null;
  fetchClientsData();
});
// Показать выбор источника, если клиент у нас впервые
function paintSource(card){
  const host = card.querySelector('.src-host'); if (!host) return;
  const known = (CLIENTS || []).find(c => String(c.phone || '').slice(-10) === String(card.dataset.p || ''));
  const isNew = !known || !known.visits_count;
  if (!isNew) { host.innerHTML = ''; delete marks[card.dataset.row]?.source; return; }
  if (host.querySelector('.src-chip')) return;                 // уже нарисован
  host.innerHTML = sourceBox();
  wireSource(host, () => {
    const row = card.dataset.row;
    marks[row] = { ...(marks[row]||{}), source: readSource(host) };
  });
}

function paintLevels(){
  if (!CLIENTS) return;
  const by = {};
  CLIENTS.forEach(c => { if (c.phone) by[String(c.phone).slice(-10)] = c; });
  document.querySelectorAll('.lvl[data-p]').forEach(el => {
    const c = by[el.dataset.p];
    const card = el.closest('[data-disc]');
    if (card){
      const mcb = card.querySelector('.murm-cb');
      if (mcb && c && c.murmansk && !mcb.dataset.preset){ mcb.checked = true; mcb.dataset.preset = '1'; }
      card.dataset.disc = (c && c.discount) || 0;
      card.dataset.bonus = (c && c.bonus) || 0;
      card.dataset.referred = (c && c.referred) ? '1' : '0';
      card.dataset.first_disc = (c && c.first_visit_discount) ? '1' : '0';
      const bb = card.querySelector('.bonusbox');
      if (bb && c && c.bonus > 0){
        bb.innerHTML = `<label class="chk"><input type="checkbox" class="use-bonus" checked> Списать бонус ${rub(c.bonus)}</label>`;
        bb.classList.remove('hidden');
        bb.querySelector('.use-bonus').onchange = () => { repaintProcPrices(); };
      } else if (bb){ bb.innerHTML = ''; bb.classList.add('hidden'); }
    }
    if (!c) { el.innerHTML = ''; return; }
    let t;
    if (c.discount)           t = `<span class="lv lv-disc">${esc(c.level)} · скидка ${c.discount}%</span>`;
    else if (c.visits_count)  t = `<span class="lv">${c.visits_count} ${plural(c.visits_count,'визит','визита','визитов')} · без скидки</span>`;
    else                      t = `<span class="lv">первый визит</span>`;
    if (c.no_shows)           t += `<span class="lv lv-warn">неявок ранее: ${c.no_shows}</span>`;
    if (c.first_visit_discount) t += `<span class="lv lv-ref">реферальная · скидка 10% на первый визит</span>`;
    else if (c.referred)        t += `<span class="lv lv-ref">реферальная</span>`;
    el.innerHTML = t;
  });
  repaintProcPrices();
  // клиенты подгрузились — уточняем, у кого спрашивать источник
  document.querySelectorAll('.card[data-row]').forEach(paintSource);
}

async function refreshClientsNow(){
  const b = document.getElementById('refreshBtn'); if (b) b.classList.add('spin');
  const before = _clientsAt;
  setStaleNote('Обновляю список…');
  _clientsPromise = null;
  await fetchClientsData();
  if (_clientsAt === before) setStaleNote('Не удалось обновить — показан прежний список');
  else { setStaleNote(''); renderSummary(); renderSegs(); renderClients(); }
  if (b) b.classList.remove('spin');
}
document.getElementById('refreshBtn').onclick = refreshClientsNow;

async function loadClients(){
  if (!tgUser){ cState('Откройте через бота','Раздел работает только внутри Telegram.'); return; }
  // Один общий запрос на обе вкладки; если он не удался —
  // ниже повторим с подробным разбором ошибки
  primeFromCache();
  const pr = fetchClientsData();
  if (CLIENTS && CLIENTS_STALE){          // сразу показываем прошлый список, пока грузится новый
    document.getElementById('cState').classList.add('hidden');
    document.getElementById('cMain').classList.remove('hidden');
    renderSummary(); renderSegs(); renderClients();
    setStaleNote(`Обновляю… показан список от ${hhmm(CLIENTS_CACHE_AT)}`);
  }
  await pr;
  if (CLIENTS) {
    document.getElementById('cState').classList.add('hidden');
    document.getElementById('cMain').classList.remove('hidden');
    if (CLIENTS_STALE) setStaleNote(`Свежие данные не загрузились — показан список от ${hhmm(CLIENTS_CACHE_AT)}`);
    else { setStaleNote(''); renderSummary(); renderSegs(); renderClients(); }
    return;
  }
  cState('Загружаю…');
  let r, txt;
  try{
    r = await fetch(`${API}/admin-clients?init_data=${encodeURIComponent(initData)}&user_id=${tgUser.id}`, { cache: 'no-store' });
    txt = await r.text();
  }catch(e){
    cState('Нет связи с сервисом','Скорее всего, воркфлоу <b style="display:inline;font:inherit;color:inherit">Admin Clients API</b> в n8n выключен или упал с ошибкой.');
    return;
  }
  let d;
  try { const raw = JSON.parse(txt); d = Array.isArray(raw) ? raw[0] : raw; }
  catch(e){ cState('Сервис ответил с ошибкой', `Код ${r.status}.<br><br><small style="opacity:.7">${esc(String(txt).slice(0,160))}</small>`); return; }
  if (r.status === 404 || d?.code === 404){ cState('Сервис выключен','Включите воркфлоу Admin Clients API в n8n.'); return; }
  if (!d || d.ok === false){ cState('Нет доступа', 'Раздел только для администратора.' + (d?.mode ? `<br><br><small style="opacity:.7">${esc(d.mode)}</small>` : '')); return; }

  CLIENTS = d.clients || []; SUMMARY = d.summary || {}; SLEEP_DAYS = d.sleeping_after || 130;
  enrichClients();
  document.getElementById('cState').classList.add('hidden');
  document.getElementById('cMain').classList.remove('hidden');
  renderSummary(); renderSegs(); renderClients();
}

function renderSummary(){
  const s = SUMMARY;
  const card = (n, label, seg, warn) =>
    `<button type="button" class="sum-card${warn ? ' warn' : ''}" data-seg="${seg}"><b>${n ?? 0}</b><span>${label}</span></button>`;
  const all   = CLIENTS.filter(c => inSeg(c,'all')).length;
  const due   = CLIENTS.filter(c => inSeg(c,'due')).length;
  const sleep = CLIENTS.filter(c => inSeg(c,'sleeping')).length;
  document.getElementById('cSum').innerHTML =
      card(all, 'все клиенты', 'all')
    + card(s.upcoming_7, `${plural(s.upcoming_7||0,'запись','записи','записей')} на неделю`, 'booked')
    + card(due,   'пора повторить', 'due')
    + card(sleep, 'давно не были', 'sleeping', sleep > 0);
  document.querySelectorAll('.sum-card').forEach(b => b.onclick = () => {
    SEG = b.dataset.seg;
    renderSegs(); renderClients();
  });
}

// Рассылка «по цели», а не «по фильтру»: вместо того, чтобы сперва
// подобрать в основном списке нужную метку, а потом нажать «Написать»,
// сразу спрашиваем, кому хотим написать — понятными словами и с тем,
// скольким из них уже писали, чтобы не слать повторно всем подряд.
const BROADCAST_PRESETS = [
  { k:'booked',   l:'Кто записан' },
  { k:'due',      l:'Пора повторить' },
  { k:'sleeping', l:'Давно не были' },
];
// Кто входит в рассылку. «Записаны» берём независимо от дня, выбранного
// в календаре на экране клиентов, — ближайшие записи сверху.
function audienceList(p){
  if (p.k === 'booked'){
    return CLIENTS.filter(c => !c.archived && c.upcoming.length > 0)
      .sort((a,b) => (a.upcoming[0].date + a.upcoming[0].time).localeCompare(b.upcoming[0].date + b.upcoming[0].time));
  }
  return CLIENTS.filter(c => inSeg(c, p.k));
}
function openAudiencePicker(){
  const rows = BROADCAST_PRESETS.map(p => {
    const list = audienceList(p);
    const got = list.filter(c => gotSameBroadcast(c, p)).length;
    const shown = p.k === 'booked' ? list.length - got : list.length;
    const sub = !list.length ? 'никого по этому фильтру'
      : got === 0 ? 'эту рассылку ещё не отправляли'
      : got === list.length ? 'эту рассылку уже получили все'
      : `эту рассылку уже получили ${got} из ${list.length}`;
    return `<button type="button" class="aud-row" data-k="${p.k}"${list.length ? '' : ' disabled'}>
      <div class="aud-main"><b>${esc(p.l)}</b><span>${shown}</span></div>
      <div class="aud-sub">${esc(sub)}</div>
    </button>`;
  }).join('');

  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `
    <div class="sh-head">
      <div><div class="sh-name">Кому написать?</div><div class="sh-phone">Выберите аудиторию — дальше текст и получатели</div></div>
      <button class="sh-x" type="button" aria-label="Закрыть">×</button>
    </div>
    <div class="aud-list">${rows}</div>`;
  sheet.querySelector('.sh-x').onclick = closeClient;
  sheet.querySelectorAll('.aud-row[data-k]').forEach(b => b.onclick = () => {
    const p = BROADCAST_PRESETS.find(x => x.k === b.dataset.k);
    openComposer(audienceList(p), null, null, p);
  });
  sheet.scrollTop = 0;
  document.getElementById('sheetBg').classList.remove('hidden');
}
document.getElementById('audBtn').onclick = openAudiencePicker;

// Метка вместо ряда чипов: одна кнопка с текущим выбором, по клику —
// панель со всеми вариантами, сгруппированными по смыслу (а не вперемешку).
function renderSegs(){
  const label = SEG_NAMES[SEG] || 'Все';
  const curN = CLIENTS.filter(c => inSeg(c, SEG)).length;
  const pill = document.getElementById('filterBtn');
  pill.innerHTML = `${esc(label)} <i>${curN}</i><span class="caret">▾</span>`;

  const panel = document.getElementById('filterPanel');
  panel.innerHTML = FILTER_GROUPS.map(g => `
    <div class="filter-group">
      <h5>${esc(g.title)}</h5>
      <div class="filter-opts">${g.keys.map(k => {
        const s = SEGS.find(x => x.k === k); if (!s) return '';
        const n = CLIENTS.filter(c => inSeg(c, k)).length;
        return `<button type="button" class="seg-chip${SEG === k ? ' on' : ''}" data-k="${k}">${esc(s.l)}<i>${n}</i></button>`;
      }).join('')}</div>
    </div>`).join('');
  panel.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
    SEG = b.dataset.k;
    panel.classList.add('hidden');
    renderSegs(); renderClients();
  });

  pill.onclick = () => panel.classList.toggle('hidden');
}

function daysAgo(n){
  if (n === null || n === undefined) return '';
  if (n === 0) return 'сегодня';
  if (n === 1) return 'вчера';
  return `${n} ${plural(n,'день','дня','дней')} назад`;
}
function fmtDM(iso){
  const m = String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return '';
  return `${m[3]}/${m[2]}`;
}
function fmtIso(iso, withYear){
  const m = String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return iso || '';
  const y = +m[1], mo = +m[2], d = +m[3];
  const showY = withYear || y !== new Date().getFullYear();
  return `${d} ${MONTHS[mo-1]}${showY ? ' ' + y : ''}`;
}
// «сегодня» / «завтра» вместо даты, если это ближайшие дни
function dayWord(iso){
  const m = String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return iso || '';
  const d = new Date(+m[1], +m[2]-1, +m[3]);
  const t = new Date(); t.setHours(0,0,0,0);
  const diff = Math.round((d - t) / 86400000);
  if (diff === 0) return 'сегодня';
  if (diff === 1) return 'завтра';
  if (diff === 2) return 'послезавтра';
  return `${m[3]}.${m[2]}`;
}
function fmtShort(iso){
  const m = String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}.${m[2]}` : iso;
}

function renderClients(){
  const q = QUERY.trim().toLowerCase();
  const qDigits = q.replace(/\D/g,'');
  let list = CLIENTS.filter(c => inSeg(c, SEG)).filter(c => {
    if (!q) return true;
    if (qDigits.length >= 3 && String(c.phone).includes(qDigits)) return true;
    return (shownName(c) + ' ' + (c.tg_name||'') + ' ' + (c.note||'')).toLowerCase().includes(q);
  });

  const lastSort = (a,b) => {
    const da = a.days_since ?? Infinity, db = b.days_since ?? Infinity;
    if (da !== db) return da - db;
    return (b.upcoming.length - a.upcoming.length) || shownName(a).localeCompare(shownName(b),'ru');
  };
  if (SEG === 'booked') {                       // выбранный день (или ближайшая запись) — по времени
    const relevant = c => (BOOK_DAY && bookingOnDay(c, BOOK_DAY)) || c.upcoming[0];
    list.sort((a,b) => {
      const ua = relevant(a), ub = relevant(b);
      return String(ua?.date || '').localeCompare(String(ub?.date || ''))
          || String(ua?.time || '').localeCompare(String(ub?.time || ''));
    });
  }
  else if (SEG === 'tg') {                       // последние подписавшиеся — сверху
    list.sort((a,b) => String(b.first_seen || '').localeCompare(String(a.first_seen || '')));
  }
  else if (SORT === 'money') list.sort((a,b) => (clientProfit(b) - clientProfit(a)) || lastSort(a,b));
  else if (SORT === 'count') list.sort((a,b) => (b.visits_count - a.visits_count) || lastSort(a,b));
  else if (SORT === 'name') list.sort((a,b) => shownName(a).localeCompare(shownName(b),'ru'));
  else list.sort(lastSort);

  document.getElementById('cFound').textContent =
    `${list.length} ${plural(list.length,'клиент','клиента','клиентов')}` +
    (list.length ? ` · в Telegram ${list.filter(c => c.can_message).length}` : '');

  // Кнопка рассылки — по тому списку, что сейчас на экране
  CURRENT_LIST = list;
  const reach = list.filter(c => c.can_message).length;
  const segName = SEG_NAMES[SEG] || 'Все';
  // подкнопки дня — только для «Записаны»
  const whenBar = document.getElementById('cWhen');
  if (SEG === 'booked'){
    // сетка месяца: в каждой клетке — число записей на этот день
    const counts = {};
    CLIENTS.forEach(c => { if (c.archived) return; c.upcoming.forEach(u => { counts[u.date] = (counts[u.date] || 0) + 1; }); });
    whenBar.innerHTML = buildCalendar(counts);
    whenBar.classList.remove('hidden');
    whenBar.querySelector('#calPrev').onclick = () => {
      CAL_MONTH.m--; if (CAL_MONTH.m < 0) { CAL_MONTH.m = 11; CAL_MONTH.y--; }
      renderClients();
    };
    whenBar.querySelector('#calNext').onclick = () => {
      CAL_MONTH.m++; if (CAL_MONTH.m > 11) { CAL_MONTH.m = 0; CAL_MONTH.y++; }
      renderClients();
    };
    whenBar.querySelector('#calAll').onclick = () => { BOOK_DAY = null; renderClients(); };
    whenBar.querySelectorAll('.cal-day[data-day]').forEach(b => b.onclick = () => {
      BOOK_DAY = (BOOK_DAY === b.dataset.day) ? null : b.dataset.day;
      renderClients();
    });
  } else if (SEG === 'tg'){
    whenBar.innerHTML = TG_WHENS.map(w => {
      const n = CLIENTS.filter(c => !c.archived && c.can_message && joinedWhen(c, w.k)).length;
      return `<button type="button" class="seg-chip${TG_WHEN === w.k ? ' on' : ''}" data-tgwhen="${w.k}">${w.l}<i>${n}</i></button>`;
    }).join('');
    whenBar.classList.remove('hidden');
    whenBar.querySelectorAll('[data-tgwhen]').forEach(b => b.onclick = () => { TG_WHEN = b.dataset.tgwhen; renderClients(); });
    BOOK_DAY = null;
  } else { whenBar.innerHTML = ''; whenBar.classList.add('hidden'); BOOK_DAY = null; TG_WHEN = 'all'; }

  // Рассылка запускается только кнопкой «Сделать рассылку» сверху —
  // под фильтрами отдельных кнопок «Написать им» больше нет.
  document.getElementById('mailBar').innerHTML = '';

  const box = document.getElementById('cList');
  if (!list.length){ box.innerHTML = '<div class="state" style="padding:24px 8px"><b>Никого</b>По этому фильтру клиентов нет.</div>'; return; }

  box.innerHTML = list.map(c => {
    const sleeping = c.segment === 'sleeping';
    let sub;
    if (c.visits_count){
      sub = `${daysAgo(c.days_since)}`;
      sub += c.discount ? ` · ${c.level} ${c.discount}%` : '';
    } else if (SEG === 'tg' && c.first_seen){
      const nd = -daysTo(c.first_seen);
      sub = `в боте ${daysAgo(nd)}${c.phone ? '' : ' · номер не поделился(ась)'}`;
    } else sub = 'ещё не был(а)';
    if (c.no_shows) sub += ` · неявок ${c.no_shows}`;
    const nx = (SEG === 'booked' && BOOK_DAY) ? (bookingOnDay(c, BOOK_DAY) || c.upcoming[0]) : c.upcoming[0];
    return `<button type="button" class="cl${c.can_message ? ' in-tg' : ''}" data-k="${esc(c.key)}">
      <div class="cl-main">
        <div class="cl-name">${esc(shownName(c))}${c.can_message ? '<span class="tg">TG</span>' : ''}${c.murmansk && SEG !== 'murmansk' ? '<span class="tg murm">МУРМАНСК</span>' : ''}</div>
        ${c.note ? `<div class="cl-note">${esc(c.note)}</div>` : ''}
        <div class="cl-sub${sleeping ? ' warn' : ''}">${esc(sub)}</div>
        ${nx ? `<div class="cl-next">записан(а) ${dayWord(nx.date)} в ${esc(nx.time)}</div>` : ''}
        ${!nx && c.due ? `<div class="cl-due">пора повторить · ${esc(CAT_TITLE[c.last_cat] || 'процедура')}</div>` : ''}
      </div>
      <div class="cl-count"><b>${c.visits_count}</b><span>${plural(c.visits_count,'визит','визита','визитов')}</span></div>
    </button>`;
  }).join('');
  box.querySelectorAll('.cl').forEach(b => b.onclick = () => openClient(b.dataset.k));
}

document.getElementById('cSearch').addEventListener('input', e => { QUERY = e.target.value; renderClients(); });
document.getElementById('cSort').addEventListener('change', e => { SORT = e.target.value; renderClients(); });

const SEG_LABEL = { none:'Без визитов', active:'Был(а) 1–2 раза', regular:'Постоянный клиент', sleeping:'Давно не был(а)' };

function openClient(key, opts){
  const c = CLIENTS.find(x => x.key === key); if (!c) return;
  const ph = c.phone ? fmtPhone(c.phone) : 'телефон не указан';
  const tags = [];
  tags.push(`<span class="tag">${esc(c.level)}${c.discount ? ' · ' + c.discount + '%' : ''}</span>`);
  if (SEG_LABEL[c.segment]) tags.push(`<span class="tag${c.segment === 'sleeping' ? ' warn' : ''}">${SEG_LABEL[c.segment]}</span>`);
  if (c.due) tags.push('<span class="tag due">Пора повторить</span>');
  tags.push(c.can_message ? '<span class="tag ok">Есть в боте</span>' : '<span class="tag muted">Нет в боте</span>');
  if (c.archived) tags.push('<span class="tag muted">Скрыт</span>');
  if (c.murmansk) tags.push('<span class="tag">Мурманск</span>');

  const rows = (arr) => arr.map(([a,b]) => `<div class="sh-row"><span>${a}</span><span>${b}</span></div>`).join('');
  let html = `
    <div class="sh-head">
      <div><div class="sh-name">${esc(shownName(c))}</div><div class="sh-phone">${esc(ph)}</div></div>
      <button class="sh-x" type="button" aria-label="Закрыть">×</button>
    </div>
    <div class="sh-tags">${tags.join('')}</div>
    <div class="sh-block" id="noteBlock">
      <h4>Заметка <span style="font-weight:400;color:var(--muted);font-size:12.5px">— видна только вам</span></h4>
      <p class="sh-note" id="noteView" style="margin:0 0 8px">${c.note ? esc(c.note) : 'Заметки нет'}</p>
      <button type="button" class="as-link" id="noteEditBtn">${c.note ? 'Изменить' : 'Добавить заметку'}</button>
      <div id="noteEditBox" class="hidden" style="margin-top:8px">
        <textarea id="noteInput" rows="2" style="width:100%;border:1px solid var(--line);border-radius:10px;padding:8px;font:inherit;resize:vertical"
          placeholder="Например: подруга дяди Пети из Нальчика">${esc(c.note || '')}</textarea>
        <div class="bc-actions" style="margin-top:8px">
          <button type="button" id="noteCancel">Отмена</button>
          <button type="button" id="noteSave" class="primary">Сохранить</button>
        </div>
      </div>
    </div>`;

  if (c.phone || c.can_message){
    html += `<div class="sh-actions">
      ${c.phone ? `<a href="tel:+${esc(c.phone)}">Позвонить</a>` : ''}
      <button type="button" class="as-link" id="msgBtn">Написать</button>
    </div>`;
  }

  if (c.user_row || c.phone){
    html += `<div class="bc-actions" style="grid-template-columns:1fr;margin-top:8px">
      <button type="button" id="murmBtn">${c.murmansk ? 'Убрать пометку «Мурманск»' : 'Отметить «Мурманск»'}</button></div>`;
  }

  if (c.upcoming.length){
    html += `<div class="sh-block"><h4>Предстоящие записи</h4>` +
      c.upcoming.map((u, i) => {
        const w = dayWord(u.date);
        const when = /^(сегодня|завтра|послезавтра)$/.test(w) ? `${w[0].toUpperCase()}${w.slice(1)}, ${fmtIso(u.date)}` : fmtIso(u.date);
        return `<div class="sh-row"><span>${esc(when)}</span><span>${esc(u.time)}${u.duration_min ? ' · ' + u.duration_min + ' мин' : ''}</span></div>`;
      }).join('') + '</div>';
  }

  const stats = [];
  stats.push(['Визитов в зачёт скидки', String(c.visits_count)]);
  if (c.all_days && c.all_days !== c.visits_count)
    stats.push(['Всего приходов', `${c.all_days} — консультации и коррекции в скидку не идут`]);
  if (c.last_visit)  stats.push(['Последний', `${fmtIso(c.last_visit)} · ${daysAgo(c.days_since)}`]);
  if (c.last_cat)    stats.push(['Последняя процедура', CAT_TITLE[c.last_cat] || '—']);
  if (c.visits_count){
    const left = c.repeat_days - (c.days_since || 0);
    stats.push(['Повторяют через', `${c.repeat_days} ${plural(c.repeat_days,'день','дня','дней')}` +
      (left > 0 ? ` · осталось ${left}` : left === 0 ? ' · сегодня' : ` · просрочено на ${-left}`)]);
  }
  if (c.first_visit) stats.push(['Первый', fmtIso(c.first_visit, true)]);
  if (c.no_shows)    stats.push(['Не пришёл(а)', String(c.no_shows)]);
  if (c.cancels)     stats.push(['Отменял(а)', String(c.cancels)]);
  if (c.first_seen)  stats.push(['Впервые появился(ась)', fmtIso(c.first_seen, true)]);
  if (c.history.length) stats.push(['Чистая прибыль за всё время', rub(clientProfit(c))]);
  html += `<div class="sh-block"><h4>Сводка</h4>${rows(stats)}</div>`;

  if (c.history.length){
    const byDay = {};
    c.history.forEach(x => { const d = String(x.date).slice(0,10); (byDay[d] = byDay[d] || []).push(x); });
    const days = Object.keys(byDay).sort((a,b) => b.localeCompare(a));
    html += `<div class="sh-block"><h4>История: ${days.length} ${plural(days.length,'визит','визита','визитов')}, ${
      c.history.length} ${plural(c.history.length,'процедура','процедуры','процедур')}</h4>` +
      days.map(d => `<div class="sh-row"><span>${fmtIso(d)}</span><span>${
        byDay[d].map(x => x.row
          ? `<button type="button" class="hist-edit" data-hrow="${esc(String(x.row))}">${esc(x.service || '—')}</button>`
          : esc(x.service || '—')).join('<br>')}</span></div>`).join('') +
      '<p class="sh-note" style="margin:6px 0 0">Нажмите на процедуру, чтобы изменить сумму, оплату (нал/карта) или дату.</p>' +
      '</div>';
  }
  if (c.memory){
    html += `<div class="sh-block"><h4>Бот помнит из переписки</h4><div class="sh-mem">${esc(c.memory)}</div></div>`;
  }
  if (c.activity && c.activity.length){
    html += `<div class="sh-block"><h4>Активность в приложении · ${c.activity.length}</h4>` +
      c.activity.map(a => `<div class="sh-row"><span>${esc(timeAgo(a.ts))}</span><span>${esc(a.text)}</span></div>`).join('') +
      '</div>';
  }
  if (c.user_id){
    html += `<div class="sh-block" id="chatBlock">
      <h4>Переписка с ботом</h4>
      <button type="button" class="as-link" id="chatBtn" style="width:100%">Показать переписку</button>
    </div>`;
  }
  if (c.phone){
    html += `<div class="bc-actions" style="grid-template-columns:1fr">
      <button type="button" id="archBtn">${c.archived ? 'Вернуть в кабинет' : 'Скрыть — больше не придёт'}</button></div>
      <p class="sh-note">${c.archived
        ? 'Клиент скрыт из списков и рассылок. Появится сам, если запишется, придёт на визит или напишет боту.'
        : 'Уберёт клиента из всех списков и рассылок. Появится сам, если запишется, придёт на визит или напишет боту.'}</p>`;
  }

  const sheet = document.getElementById('sheet');
  sheet.innerHTML = html;
  sheet.scrollTop = 0;
  document.getElementById('sheetBg').classList.remove('hidden');
  sheet.querySelector('.sh-x').onclick = closeClient;
  // тап по процедуре в истории → правка этого визита (сумма, оплата, дата)
  sheet.querySelectorAll('.hist-edit[data-hrow]').forEach(b => b.onclick = () => {
    const rv = revVisits().find(v => v.row && String(v.row) === b.dataset.hrow);
    if (rv) openVisitEdit(rv);
  });
  (() => {
    const editBtn = sheet.querySelector('#noteEditBtn');
    const box = sheet.querySelector('#noteEditBox');
    const input = sheet.querySelector('#noteInput');
    editBtn.onclick = () => { box.classList.remove('hidden'); input.focus(); };
    sheet.querySelector('#noteCancel').onclick = () => box.classList.add('hidden');
    sheet.querySelector('#noteSave').onclick = async () => {
      if (!c.phone) {
        sheet.querySelector('#noteBlock').insertAdjacentHTML('beforeend',
          '<p class="bc-res bad">У клиента не указан телефон — заметку не к чему привязать.</p>');
        return;
      }
      const sb = sheet.querySelector('#noteSave'); const was = sb.textContent;
      sb.disabled = true; sb.textContent = 'Сохраняю…';
      try{
        const r = await fetch(`${API}/admin-note-save`, { method:'POST', headers:{'Content-Type':'application/json'},
          body: JSON.stringify({ init_data:initData, user_id:tgUser?.id, phone:c.phone, note:input.value.trim() }) });
        const d = await r.json();
        if (!d || d.ok === false) throw new Error();
        CLIENTS = null; _clientsPromise = null;
        await fetchClientsData();
        openClient(key, opts);
        try{ tg?.HapticFeedback?.notificationOccurred('success'); }catch(e){}
      }catch(e){
        sb.disabled = false; sb.textContent = was;
        sheet.querySelector('#noteBlock').insertAdjacentHTML('beforeend',
          '<p class="bc-res bad">Не удалось сохранить. Проверьте, что воркфлоу Admin Note Save включён.</p>');
      }
    };
  })();
  (() => {
    const mb = sheet.querySelector('#murmBtn');
    if (!mb) return;
    mb.onclick = async () => {
      const was = mb.textContent; mb.disabled = true; mb.textContent = 'Сохраняю…';
      try{
        const r = await fetch(`${API}/admin-murmansk-save`, { method:'POST', headers:{'Content-Type':'application/json'},
          body: JSON.stringify({ init_data:initData, user_id:tgUser?.id, row_number:c.user_row || 0,
            phone: String(c.phone || '').replace(/\D/g, ''), murmansk: !c.murmansk }) });
        const d = await r.json();
        if (!d || d.ok === false) throw new Error();
        CLIENTS = null; _clientsPromise = null;
        await fetchClientsData();
        openClient(key, opts);
        try{ tg?.HapticFeedback?.notificationOccurred('success'); }catch(e){}
      }catch(e){
        mb.disabled = false; mb.textContent = was;
        alert('Не удалось сохранить отметку «Мурманск»');
      }
    };
  })();
  sheet.querySelectorAll('a[data-ext]').forEach(a => a.onclick = (e) => {
    if (tg?.openLink){ e.preventDefault(); tg.openLink(a.href); }
  });
  // Ссылки t.me открываем средствами Telegram — так чат откроется
  // прямо в приложении, а не во внешнем браузере
  const cb = sheet.querySelector('#chatBtn');
  if (cb) cb.onclick = async () => {
    cb.disabled = true; cb.textContent = 'Загружаю…';
    const list = await loadChat(c.user_id || c.chat_id);
    const box = sheet.querySelector('#chatBlock');
    if (!list){ cb.disabled = false; cb.textContent = 'Показать переписку';
      box.insertAdjacentHTML('beforeend','<p class="sh-note">Не удалось загрузить переписку. Проверьте, что воркфлоу Admin Messages API включён.</p>'); return; }
    box.innerHTML = chatBubblesHtml(list, opts && opts.onlyDialog);
    const chatEl = box.querySelector('.chat');
    if (chatEl) chatEl.scrollTop = chatEl.scrollHeight;
  };
  if (opts && opts.openChat && cb) cb.click();

  const ab = sheet.querySelector('#archBtn');
  if (ab) ab.onclick = async () => {
    const was = ab.textContent; ab.disabled = true; ab.textContent = 'Сохраняю…';
    try{
      const r = await fetch(`${API}/admin-archive`, { method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ init_data:initData, user_id:tgUser?.id, phone:c.phone,
                               note:shownName(c), archived: !c.archived }) });
      const raw = await r.json(); const d = Array.isArray(raw) ? raw[0] : raw;
      if (!d || d.ok === false) throw new Error('fail');
      CLIENTS = null; _clientsPromise = null;
      await fetchClientsData();
      closeClient(); renderSummary(); renderSegs(); renderClients();
    }catch(e){
      ab.disabled = false; ab.textContent = was;
      sheet.insertAdjacentHTML('beforeend','<p class="bc-res bad">Не удалось сохранить. Проверьте, что воркфлоу Admin Prices API включён.</p>');
    }
  };
  const mb = sheet.querySelector('#msgBtn');
  if (mb) mb.onclick = () => openComposer([c], shownName(c));
}
function closeClient(){ LIVE_COMPOSER = null; document.getElementById('sheetBg').classList.add('hidden'); }

// ============================================================
// ЧАТЫ — все, кто писал боту, сверху самые свежие
// ============================================================
// Сортируем по updated_at — времени последнего действия клиента из таблицы.
// Если поле почему-то не пришло с бэкенда, откатываемся на first_seen
// (дату подписки), чтобы список не разваливался.
function timeAgo(iso){
  if (!iso) return '';
  const t = new Date(String(iso).replace(' ', 'T'));
  if (isNaN(t)) return '';
  const diffMin = Math.round((Date.now() - t.getTime()) / 60000);
  if (diffMin < 1)   return 'только что';
  if (diffMin < 60)  return `${diffMin} ${plural(diffMin,'минуту','минуты','минут')} назад`;
  const diffH = Math.round(diffMin / 60);
  if (diffH < 24)    return `${diffH} ${plural(diffH,'час','часа','часов')} назад`;
  const diffD = Math.round(diffH / 24);
  if (diffD === 1)   return 'вчера';
  if (diffD < 7)     return `${diffD} ${plural(diffD,'день','дня','дней')} назад`;
  return fmtIso(String(iso).slice(0,10));
}
// Плашка «кому и какую рассылку уже отправляли»: название рассылки + дата.
// Важно именно название — «напомнили о записи» не отменяет «давно не были».
function bcTime(iso){
  const t = new Date(String(iso || '').replace(' ', 'T'));
  return isNaN(t) ? null : t.getTime();
}
function lastBcLabel(c){
  const b = c.last_broadcast;
  if (!b) return '';
  const t = bcTime(b.ts);
  const seg = b.segment || 'рассылка';
  if (t === null) return `Уже писали: «${seg}»`;
  const dd = new Date(t);
  const date = String(dd.getDate()).padStart(2,'0') + '.' + String(dd.getMonth()+1).padStart(2,'0');
  const days = Math.floor((Date.now() - t) / 86400000);
  const rel = days <= 0 ? 'сегодня' : days === 1 ? 'вчера' : days < 7 ? `${days} ${plural(days,'день','дня','дней')} назад` : '';
  return `Уже писали: «${seg}» · ${date}${rel ? ' (' + rel + ')' : ''}`;
}
// Эту же самую рассылку человек уже получал недавно?
const SAME_BC_DAYS = { booked: 3, due: 30, sleeping: 30 };
function gotSameBroadcast(c, aud){
  const b = c.last_broadcast;
  if (!b || !aud || b.segment !== aud.l) return false;
  const t = bcTime(b.ts);
  if (t === null) return true;
  return (Date.now() - t) <= (SAME_BC_DAYS[aud.k] || 30) * 86400000;
}
// Запомнить, кому отправили — чтобы в следующий раз было видно, кто уже получал
async function logBroadcast(entries){
  if (!entries || !entries.length) return;
  try{
    await fetch(`${API}/admin-broadcast-log`, { method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ init_data:initData, user_id:tgUser?.id, entries }) });
  }catch(e){ /* лог не критичен — сама рассылка уже ушла */ }
}
function initials(name){
  const parts = String(name||'').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0]||'') + (parts[1]?.[0]||'')).toUpperCase() || '?';
}
let TG_VIEW = 'activity';   // activity — кто что нажимал, users — все пользователи бота
document.querySelectorAll('#tgSub [data-tgview]').forEach(b => b.onclick = () => {
  TG_VIEW = b.dataset.tgview;
  document.querySelectorAll('#tgSub [data-tgview]').forEach(x => x.classList.toggle('on', x === b));
  renderChats();
});
async function loadChats(){
  if (!tgUser){ document.getElementById('chState').innerHTML = '<b>Откройте через бота</b>Раздел работает только внутри Telegram.'; return; }
  await fetchClientsData();
  if (!CLIENTS){
    document.getElementById('chState').innerHTML = '<b>Нет связи с сервисом</b>Проверьте, что воркфлоу <b style="display:inline;font:inherit;color:inherit">Admin Clients API</b> включён.';
    return;
  }
  document.getElementById('chState').classList.add('hidden');
  document.getElementById('chMain').classList.remove('hidden');
  renderChats();
}
function renderChats(){
  if (TG_VIEW === 'activity'){
    // Кто нажимал кнопки в приложении (клики, заявки, ссылки) — для вовлечения в запись.
    // Сверху те, кто нажимал, но так и не записался и не пришёл.
    const actDate = c => String((c.activity[0] && c.activity[0].ts) || '').slice(0,10);
    const isBooked = c => !!((c.upcoming && c.upcoming.length) || (c.last_visit && c.last_visit >= actDate(c)));

    const list = CLIENTS.filter(c => c.activity && c.activity.length)
      .slice()
      .sort((a,b) => {
        const ab = isBooked(a) ? 1 : 0, bb = isBooked(b) ? 1 : 0;
        if (ab !== bb) return ab - bb;                 // сначала «не записался»
        return String(b.activity[0].ts || '').localeCompare(String(a.activity[0].ts || ''));
      });
    const notBooked = list.filter(c => !isBooked(c)).length;

    document.getElementById('chFound').textContent =
      `${list.length} ${plural(list.length,'пользователь','пользователя','пользователей')} · без записи: ${notBooked}`;

    const box = document.getElementById('chList');
    if (!list.length){ box.innerHTML = '<div class="state" style="padding:24px 8px"><b>Пока пусто</b>Никто ещё не нажимал кнопки в приложении.</div>'; return; }

    const chip = c => {
      if (c.upcoming && c.upcoming.length){
        const u = c.upcoming[0];
        return `<span class="tag ok">записана: ${esc(fmtIso(u.date))}${u.time ? ' ' + esc(u.time) : ''}</span>`;
      }
      if (c.last_visit && c.last_visit >= actDate(c))
        return `<span class="tag">была на визите ${esc(fmtIso(c.last_visit))}</span>`;
      return '<span class="tag warn">не записался</span>';
    };

    box.innerHTML = list.map(c => `
      <button type="button" class="chat-row" data-k="${esc(c.key)}">
        <div class="av">${esc(initials(c.tg_name || c.name))}</div>
        <div class="body">
          <div class="top"><span class="nm">${esc(c.tg_name || shownName(c))}</span>
            <span class="when">${esc(timeAgo(c.activity[0].ts))}</span></div>
          <div class="prev">${esc(c.activity[0].text)}</div>
          <div style="margin-top:4px">${chip(c)}</div>
        </div>
      </button>`).join('');
    box.querySelectorAll('.chat-row').forEach(b => b.onclick = () => openClient(b.dataset.k));
    return;
  }
  if (TG_VIEW === 'users'){
    // Только общее число пользователей бота — список не показываем
    const list = CLIENTS.filter(c => c.can_message && !c.archived);
    document.getElementById('chFound').textContent = `Всего в боте: ${list.length}`;
    const box = document.getElementById('chList');
    box.innerHTML = `<div class="state" style="padding:24px 8px">
      <b>${list.length} ${plural(list.length,'пользователь','пользователя','пользователей')} в боте</b>
      Здесь показываем только общее количество. Кто нажимал кнопки в приложении — во вкладке «Активити».</div>`;
    return;
  }
}
// ============================================================
// РАССЫЛКА
// ============================================================
let CURRENT_LIST = [];
const TEMPLATES = {
  booked:   '{имя}, здравствуйте! 💛\nНапоминаем: {дата} в {время} ждём вас у Екатерины на Лисичанской 6.\n\nЕсли планы изменились — сообщите, пожалуйста, чтобы время смог занять кто-то другой.',
  due:      '{имя}, здравствуйте! 💛\nПодходит время повторить {процедура}, чтобы сохранить результат. Свободные окна можно посмотреть по ссылке ниже.',
  sleeping: '{имя}, здравствуйте! 💛\nДавно вас не видели! Екатерина будет рада встрече — свободные окна можно посмотреть по ссылке ниже.',
  consult:  '{имя}, здравствуйте! 💛\nВы были у Екатерины на консультации — если остались вопросы или сомнения, напишите сюда, она подскажет. А записаться можно по ссылке ниже.',
  tg:       '{имя}, здравствуйте! 💛\nЕсли остались вопросы по процедурам — напишите сюда, Екатерина подскажет. А свободные окна можно посмотреть по ссылке ниже.',
};
const firstName = s => String(s||'').trim().split(/\s+/)[0] || '';
function personalize(text, c){
  const n = firstName(c && c.tg_name);
  return text
    .replace(/\{имя\}\s*,\s*/gi, n ? n + ', ' : '')
    .replace(/\{имя\}/gi, n)
    .replace(/\{процедура\}/gi, (c && CAT_PROC[c.last_cat]) || 'процедуру')
    .replace(/\{дата\}/gi, (c && c.upcoming && c.upcoming[0]) ? dayWord(c.upcoming[0].date) : '')
    .replace(/\{время\}/gi, (c && c.upcoming && c.upcoming[0]) ? c.upcoming[0].time : '')
    .replace(/^\s*([a-zа-яё])/i, (m, ch) => m.replace(ch, ch.toUpperCase()));
}
function confirmBox(msg){
  return new Promise(res => {
    if (tg?.showConfirm) { try { tg.showConfirm(msg, ok => res(!!ok)); return; } catch(e){} }
    res(window.confirm(msg));
  });
}

function openComposer(only, title, initialText, aud){
  // aud — рассылка, выбранная в «Сделать рассылку» ({k, l}). У сообщения одному клиенту её нет.
  // Отправка только вручную: у каждого человека свои кнопки Telegram / WhatsApp.
  const base   = only ? only.slice() : [];
  const audKey = aud ? aud.k : null;
  const logSeg = aud ? aud.l : (title && /^Памятка/.test(title) ? title : 'Личное сообщение');
  // У клиентов не из бота имя приходит из DIKIDI: бывает и «Имя Фамилия», и «Фамилия Имя».
  // Подставляем только однословное — иначе назовём по фамилии.
  const nameFor = c => c.tg_name || (String(c.name||'').trim().split(/\s+/).length === 1 ? c.name : '');
  const sample = base[0] || null;
  const DIKIDI_BOOK = 'https://dikidi.net/ru/profile/katya_1788592';
  const procOf = {};                               // «Кто записан»: ключ клиента → выбранная процедура ('' — без памятки)
  const sentNow = new Set();                       // кому уже нажали сейчас — строка не пропадает с экрана
  let hideSent = audKey === 'booked';              // «записаны»: кому уже напоминали — по умолчанию скрыты
  const gotN = aud ? base.filter(c => gotSameBroadcast(c, aud)).length : 0;

  const sheet = document.getElementById('sheet');
  sheet.innerHTML = `
    <div class="sh-head">
      <div><div class="sh-name">${aud ? esc(aud.l) : esc(shownName(base[0] || {}))}</div>
        <div class="sh-phone">${aud ? 'Рассылка вручную — каждому своей кнопкой' : 'Сообщение вручную'}</div></div>
      <button class="sh-x" type="button" aria-label="Закрыть">×</button>
    </div>
    <label class="f" for="bcText">Текст сообщения</label>
    <textarea id="bcText" rows="6" placeholder="{имя}, здравствуйте! …">${esc(initialText != null ? initialText : (aud ? (TEMPLATES[aud.k] || '') : ''))}</textarea>
    <p class="sh-note">{имя} — имя клиента, {процедура} — его последняя процедура${
      audKey === 'booked' ? ', {дата} и {время} — его запись. Перед открытием чата спросим процедуру — к напоминанию добавится памятка по подготовке' : ''}</p>
    <label class="chk"><input type="checkbox" id="bcBtn"${(audKey === 'booked' || initialText != null) ? '' : ' checked'}> Добавить ссылку «Записаться» в конец сообщения</label>
    <div class="sh-block"><h4>Так увидит ${sample ? esc(firstName(nameFor(sample)) || 'клиент') : 'клиент'}</h4>
      <div class="bc-preview" id="bcPreview"></div></div>
    <div class="sh-block">
      <h4>Кому написать</h4>
      <div id="newNote"></div>
      ${aud ? `<button type="button" class="as-link" id="markAll" style="margin:4px 0 8px;width:100%"></button>` : ''}
      <div class="bc-summary-row"><span id="rcCount"></span>
        ${gotN ? `<button type="button" id="rcToggle"></button>` : ''}</div>
      <p class="sh-note" style="margin:6px 0 4px">Нажмите Telegram или WhatsApp напротив человека — откроется чат с готовым текстом, останется нажать «отправить». Сообщение запомнится в истории рассылок.</p>
      <div id="rcList"></div>
    </div>
    <div id="bcResult"></div>
    ${aud ? `<div class="next-bar"><button type="button" class="next-btn" id="nextBtn"></button></div>` : ''}`;

  const ta = sheet.querySelector('#bcText');
  const pv = sheet.querySelector('#bcPreview');
  const btnBox = sheet.querySelector('#bcBtn');
  const result = sheet.querySelector('#bcResult');
  const rcList = sheet.querySelector('#rcList');
  const rcCount = sheet.querySelector('#rcCount');
  const rcToggle = sheet.querySelector('#rcToggle');
  const markAll = sheet.querySelector('#markAll');

  // Один и тот же текст — что в WhatsApp, что в Telegram
  function composeMsg(c){
    const text = ta.value.trim();
    if (!text) return null;
    let msg = personalize(text, { ...c, tg_name: nameFor(c) });
    if (audKey === 'booked' && procOf[c.key]){
      const pt = prepBodyFor(procOf[c.key]);
      if (pt) msg += '\n\n' + pt;
    }
    if (btnBox.checked) msg += '\n\nЗаписаться: ' + DIKIDI_BOOK;
    return msg;
  }
  const paint = () => { pv.textContent = (sample && composeMsg(sample)) || '—'; };
  ta.addEventListener('input', paint); btnBox.addEventListener('change', paint); paint();

  const visible = () => base.filter(c => sentNow.has(c.key) || !(hideSent && aud && gotSameBroadcast(c, aud)));
  const subOf = c => {
    const bits = [];
    const u = c.upcoming && c.upcoming[0];
    if (audKey === 'booked' && u) bits.push(`записан(а) ${dayWord(u.date)} в ${u.time}`);
    else {
      bits.push(c.visits_count ? `${c.visits_count} ${plural(c.visits_count,'визит','визита','визитов')}` : 'без визитов');
      if (c.last_cat) bits.push(CAT_TITLE[c.last_cat] || '');
      if (c.days_since !== null && c.days_since !== undefined) bits.push(daysAgo(c.days_since));
    }
    if (c.phone) bits.push(fmtPhone(c.phone));
    return bits.filter(Boolean).join(' · ');
  };
  // Плашка: какая именно рассылка и когда уходила этому человеку
  const badgeOf = c => c.last_broadcast
    ? `<span class="rc-badge${aud && gotSameBroadcast(c, aud) ? ' same' : ''}">${esc(lastBcLabel(c))}</span>` : '';
  function renderRows(){
    const vis = visible();
    rcCount.textContent = `${vis.length} ${plural(vis.length,'человек','человека','человек')}`;
    if (rcToggle) rcToggle.textContent = hideSent ? `Показать тех, кому уже писали (${gotN})` : `Скрыть тех, кому уже писали (${gotN})`;
    rcList.innerHTML = vis.length ? vis.map(c => `
      <div class="rc-row${sentNow.has(c.key) ? ' sent' : ''}" data-k="${esc(c.key)}">
        <div class="rc-info"><b>${esc(shownName(c))}</b><i>${esc(subOf(c))}</i><span class="rc-badge-box">${badgeOf(c)}</span></div>
        ${c.phone
          ? `<span class="wa-btns"><button type="button" class="wa-btn tg-btn">Telegram</button><button type="button" class="wa-btn">WhatsApp</button></span>`
          : `<span class="rc-nophone">нет номера</span>`}
      </div>`).join('')
      : '<p class="sh-note" style="margin:8px 0">Некому писать — всем уже отправляли эту рассылку.</p>';
    if (markAll){
      const n = vis.filter(c => c.phone && !sentNow.has(c.key)).length;
      markAll.classList.toggle('hidden', !n);
      markAll.textContent = `✓ Отправила всем (${n}) — отметить без открытия чатов`;
    }
    if (typeof updateNext === 'function') updateNext();
  }
  // «Следующий»: открывает чат с первым ещё не открытым человеком (Telegram) и сам отмечает его
  const nextBtn = sheet.querySelector('#nextBtn');
  const pendingRows = () => Array.from(rcList.querySelectorAll('.rc-row:not(.sent)')).filter(r => r.querySelector('.tg-btn'));
  let nextBusy = false;
  function startBusy(){ nextBusy = true; setTimeout(() => { nextBusy = false; updateNext(); }, 3000); }
  function updateNext(){
    if (!nextBtn) return;
    if (nextBusy){ nextBtn.disabled = true; nextBtn.innerHTML = 'Открываю чат…<small>подождите пару секунд — при плохой сети чат открывается с задержкой</small>'; return; }
    const rows = pendingRows();
    if (!rows.length){
      nextBtn.disabled = true;
      nextBtn.innerHTML = sentNow.size ? `Готово — открыто ${sentNow.size} ✓` : 'Некому писать';
      return;
    }
    const c = base.find(x => x.key === rows[0].dataset.k);
    nextBtn.disabled = false;
    nextBtn.innerHTML = `Следующий: ${esc(shownName(c || {}))} →<small>Telegram · осталось ${rows.length}</small>`;
  }
  if (nextBtn) nextBtn.onclick = () => {
    const row = pendingRows()[0]; if (!row) return;
    row.scrollIntoView({ block:'center', behavior:'smooth' });
    row.querySelector('.tg-btn').click();
  };
  if (rcToggle) rcToggle.onclick = () => { hideSent = !hideSent; renderRows(); };
  // «Отправила всем»: в историю рассылок записывается, что всем из списка написали сегодня.
  // Сообщения не отправляются и чаты не открываются — отметка нужна, если рассылка уже ушла вне приложения.
  if (markAll) markAll.onclick = async () => {
    const list = visible().filter(c => c.phone && !sentNow.has(c.key));
    if (!list.length) return;
    const ok = await confirmBox(`Отметить ${list.length} ${plural(list.length,'человека','человек','человек')} как получивших «${aud.l}» сегодня? Сообщения не отправятся, в историю рассылок просто запишется отметка.`);
    if (!ok) return;
    const ts = new Date().toISOString();
    const entries = list.map(c => {
      const text = (composeMsg(c) || '').slice(0, 200);
      sentNow.add(c.key);
      c.last_broadcast = { ts, channel: 'manual', segment: logSeg, text };
      return { phone: c.phone, channel: 'manual', segment: logSeg, text };
    });
    logBroadcast(entries);
    renderRows();
    result.innerHTML = `<p class="bc-res ok">Готово: отмечено ${entries.length} ${plural(entries.length,'человек','человека','человек')} — «${esc(aud.l)}», сегодня.</p>`;
  };
  renderRows();

  // Нажатие Telegram/WhatsApp: чат открывается с готовым текстом, человек сразу попадает в историю рассылок.
  // Если Telegram чат не открыл — просто нажмите WhatsApp в той же строке; в следующий раз Telegram снова доступен.
  function commit(c, msg, channel, row){
    sentNow.add(c.key);
    c.last_broadcast = { ts: new Date().toISOString(), channel, segment: logSeg, text: msg.slice(0, 200) };
    const bb = row && row.querySelector('.rc-badge-box'); if (bb) bb.innerHTML = badgeOf(c);
    resetChatCache();   // в переписке появилось новое сообщение — кеш чатов устарел
    logBroadcast([{ phone:c.phone, channel, segment:logSeg, text:msg.slice(0, 200) }]);
  }

  // «Кто записан»: перед открытием чата спрашиваем процедуру — к напоминанию добавится памятка
  function askProc(c, go){
    const u = (c.upcoming && c.upcoming[0]) || {};
    const ov = document.createElement('div'); ov.className = 'pp-bg';
    ov.innerHTML = `<div class="pp">
      <b>${esc(shownName(c))}</b><i>${u.date ? esc(dayWord(u.date) + ' в ' + u.time) : ''}</i>
      <label>Какая процедура?</label>
      <select><option value="">— выбрать процедуру —</option>${SERVICES.map(x => `<option value="${esc(x.l)}"${u.service === x.l ? ' selected' : ''}>${esc(x.l)}</option>`).join('')}</select>
      <p class="pp-note"></p>
      <button type="button" class="pp-go" disabled>Продолжить</button>
      <button type="button" class="pp-skip">Без памятки — только напоминание</button>
      <button type="button" class="pp-x">Отмена</button></div>`;
    document.body.appendChild(ov);
    const sel = ov.querySelector('select'), go_ = ov.querySelector('.pp-go'), note = ov.querySelector('.pp-note');
    const sync = () => {
      go_.disabled = !sel.value;
      note.textContent = !sel.value ? '' : (PREP_TEXTS[sel.value] ? 'К напоминанию добавится памятка по подготовке.' : 'Для этой процедуры памятки нет — уйдёт только напоминание.');
    };
    sel.onchange = sync; sync();
    const close = () => ov.remove();
    ov.querySelector('.pp-x').onclick = close;
    ov.addEventListener('click', ev => { if (ev.target === ov) close(); });
    ov.querySelector('.pp-skip').onclick = () => { procOf[c.key] = ''; close(); go(); };
    go_.onclick = () => {
      procOf[c.key] = sel.value;
      if (sel.value !== u.service && u.row_number){        // запоминаем процедуру в записи
        u.service = sel.value;
        fetch(`${API}/admin-booking-service-save`, { method:'POST', headers:{'Content-Type':'application/json'},
          body: JSON.stringify({ init_data:initData, user_id:tgUser?.id, row_number:u.row_number, service:sel.value }) }).catch(() => {});
      }
      close(); go();
    };
  }

  rcList.addEventListener('click', e => {
    const btn = e.target.closest('.wa-btn'); if (!btn) return;
    const row = btn.closest('.rc-row');
    const c = base.find(x => x.key === row.dataset.k); if (!c) return;
    if (audKey === 'booked' && !(c.key in procOf)){
      if (!ta.value.trim()){ result.innerHTML = '<p class="bc-res bad">Сначала напишите текст сообщения.</p>'; ta.focus(); return; }
      askProc(c, () => btn.click()); return;
    }
    const msg = composeMsg(c);
    if (msg === null){
      result.innerHTML = '<p class="bc-res bad">Сначала напишите текст сообщения.</p>';
      ta.focus(); return;
    }
    result.innerHTML = '';
    const viaTg = btn.classList.contains('tg-btn');
    if (viaTg){
      const url = `https://t.me/+${c.phone}?text=${encodeURIComponent(msg)}`;
      let opened = false, lastErr = '';
      for (const open of [u => tg?.openTelegramLink?.(u), u => tg?.openLink?.(u), u => window.open(u, '_blank')]){
        try{ open(url); opened = true; break; }catch(err){ lastErr = String(err && err.message || err); }
      }
      if (!opened){
        result.innerHTML = `<p class="bc-res bad">Не удалось открыть чат с ${esc(shownName(c))}${lastErr ? ' (' + esc(lastErr) + ')' : ''}. Попробуйте WhatsApp.</p>`;
        return;
      }
      row.classList.add('sent');
      btn.textContent = 'открыт';
      commit(c, msg, 'tg_manual', row);
      startBusy();
    } else {
      const url = `https://wa.me/${c.phone}?text=${encodeURIComponent(msg)}`;
      if (tg?.openLink) tg.openLink(url); else window.open(url, '_blank');
      row.classList.add('sent');
      btn.textContent = 'открыт';
      commit(c, msg, 'wa', row);
    }
    updateNext();
  });

  // Список выше — снимок на момент открытия. Если за это время набралась новая аудитория
  // (кто-то записался), предлагаем обновить, не теряя текст сообщения.
  LIVE_COMPOSER = null;
  if (aud){
    const newNote = sheet.querySelector('#newNote');
    LIVE_COMPOSER = { check(){
      const known = new Set(base.map(c => c.key));
      const fresh = audienceList(aud).filter(c => !known.has(c.key));
      if (!fresh.length){ newNote.innerHTML = ''; return; }
      newNote.innerHTML = `<div class="new-note"><span>Появилось ${fresh.length} ${plural(fresh.length,'новый','новых','новых')} в списке</span><button type="button">Обновить</button></div>`;
      newNote.querySelector('button').onclick = () => {
        const txt = ta.value, link = btnBox.checked;
        openComposer(audienceList(aud), title, txt, aud);
        const nb = document.getElementById('bcBtn'); if (nb) nb.checked = link;
        document.getElementById('bcText').dispatchEvent(new Event('input'));
      };
    }};
  }

  sheet.querySelector('.sh-x').onclick = closeClient;
  sheet.scrollTop = 0;
  document.getElementById('sheetBg').classList.remove('hidden');
}

// ============================================================
// ВЫРУЧКА — оценка по прайсу с учётом скидки по карте на момент визита
// ============================================================
// Цены и расходники берём из листа «цены» вашей таблицы — они общие
// для всех, кто открывает кабинет. Правка из кабинета пишется туда же.
let PRICES = null;                       // { название: {old, new, cost} }
let _pricesPromise = null;
function fetchPrices(force){
  if (_pricesPromise && !force) return _pricesPromise;
  _pricesPromise = fetch(`${API}/admin-prices?init_data=${encodeURIComponent(initData)}&user_id=${tgUser?.id || ''}`, { cache: 'no-store' })
    .then(r => r.json())
    .then(raw => {
      const d = Array.isArray(raw) ? raw[0] : raw;
      if (d && d.ok && Array.isArray(d.prices)) {
        PRICES = {};
        d.prices.forEach(x => { if (x.label) PRICES[x.label] = x; });
      }
      return PRICES;
    })
    .catch(() => null);
  return _pricesPromise;
}

function costOne(label){
  if (label in COST) return COST[label];
  if (/^Ботулинотерапия Rentox/.test(label))   return Math.round(BOTOX_VIAL / BOTOX_CLIENTS);
  if (/^Ботулинотерапия Релатокс/.test(label)) return Math.round(RELATOX_VIAL / BOTOX_CLIENTS);
  if (/^Ботулинотерапия —/.test(label))        return Math.round(BOTOX_VIAL / BOTOX_CLIENTS);
  return undefined;                              // себестоимость неизвестна
}

// ---- Поиск цены по названию процедуры ----
// Прощаем расхождения в написании: регистр, пробелы, тип тире, «ё».
// Ищем по полному названию, затем по одной второй части («Пилинг Джесснера»),
// затем по первой — но только если совпадение однозначное.
const normSvc = s => String(s || '').toLowerCase().replace(/ё/g,'е').replace(/[^a-zа-я0-9%]/g,'');
const PRICE_FULL = {}, LABEL_FULL = {}, LABEL_DESC = {}, LABEL_NAME = {}, _cnt = { d:{}, n:{} };
SERVICES.forEach(s => {
  const [name, desc] = String(s.l).split(' — ');
  PRICE_FULL[normSvc(s.l)] = s.p; LABEL_FULL[normSvc(s.l)] = s.l;
  if (desc) { const k = normSvc(desc); LABEL_DESC[k] = s.l; _cnt.d[k] = (_cnt.d[k] || 0) + 1; }
  const kn = normSvc(name); LABEL_NAME[kn] = s.l; _cnt.n[kn] = (_cnt.n[kn] || 0) + 1;
});
function labelOf(service){            // точное название из прайса
  const k = normSvc(service);
  if (!k) return undefined;
  if (k in LABEL_FULL) return LABEL_FULL[k];
  if (_cnt.d[k] === 1) return LABEL_DESC[k];
  if (_cnt.n[k] === 1) return LABEL_NAME[k];
  return undefined;
}
// Визит может быть из нескольких процедур: «A + B» — считаем сумму частей
const splitSvc = s => String(s || '').split(/\s+\+\s+(?=[А-ЯA-Z])/).map(x => x.trim()).filter(Boolean);
function priceOf(service, isoDate){
  const old = isoDate && String(isoDate) < PRICE_FROM;
  let sum = 0, known = false;
  splitSvc(service).forEach(part => {
    const lbl = labelOf(part); if (!lbl) return;
    const row = PRICES && PRICES[lbl];
    const fromSheet = row && (old ? row.old : row.new);
    const p = (typeof fromSheet === 'number') ? fromSheet
            : (old && (lbl in OLD_PRICE) ? OLD_PRICE[lbl] : PRICE_FULL[normSvc(lbl)]);
    if (typeof p === 'number') { sum += p; known = true; }
  });
  return known ? sum : undefined;
}
function costOf(service){
  let sum = 0, known = false;
  splitSvc(service).forEach(part => {
    const lbl = labelOf(part); if (!lbl) return;
    const row = PRICES && PRICES[lbl];
    const c = (row && typeof row.cost === 'number') ? row.cost : costOne(lbl);
    if (typeof c === 'number') { sum += c; known = true; }
  });
  return known ? sum : undefined;
}
const PRICE = Object.fromEntries(SERVICES.map(s => [s.l, s.p]));
const DURATION = Object.fromEntries(SERVICES.map(s => [s.l, s.d]));
function durationOf(service){                    // суммарная длительность визита, мин
  let sum = 0, known = false;
  splitSvc(service).forEach(part => {
    const lbl = labelOf(part); if (!lbl) return;
    const d = DURATION[lbl];
    if (typeof d === 'number') { sum += d; known = true; }
  });
  return known ? sum : undefined;
}
const MONTHS_NOM = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
const MONTHS_SH  = ['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек'];
const MONTHS_DAT = ['январю','февралю','марту','апрелю','маю','июню','июлю','августу','сентябрю','октябрю','ноябрю','декабрю'];
let REV_OFFSET = 0, REV_CAT = null;
const rub = n => Math.round(n).toLocaleString('ru-RU') + ' ₽';
const pctOf = prior => prior >= 10 ? 7 : prior >= 6 ? 5 : prior >= 3 ? 3 : 0;

function revVisits(){
  const out = [];
  (CLIENTS || []).forEach(c => {
    const h = (c.history || []).slice().sort((a,b) => String(a.date).localeCompare(String(b.date)));
    // Скидка зависит от числа ПОСЕЩЕНИЙ, а не строк: две процедуры
    // за один день — это один визит
    // В стаж идут только дни с настоящими процедурами
    const seenDays = [];
    h.forEach(v => { const dd = String(v.date).slice(0,10);
      if (countsForLoyalty(v.service) && !seenDays.includes(dd)) seenDays.push(dd); });
    const usedDays = new Set();
    h.forEach(v => {
      const dd  = String(v.date).slice(0,10);
      const iSeen = seenDays.indexOf(dd);
      const idx = iSeen === -1 ? seenDays.filter(d2 => d2 < dd).length : iSeen;
      const firstOfDay = !usedDays.has(dd); usedDays.add(dd);
      // Своя сумма у визита главнее прайса — так учитываются
      // индивидуальные скидки и договорённости
      const ownPrice = typeof v.price === 'number';
      const base  = ownPrice ? v.price : priceOf(v.service, v.date);
      const known = typeof base === 'number';
      // Скидка по карте — с 23.09.2026 и только если сумма не задана вручную
      const pct   = (ownPrice || String(v.date) < DISCOUNT_FROM) ? 0 : pctOf(idx);
      const paid  = known ? (pct ? Math.floor(base * (100 - pct) / 100 / 10) * 10 : base) : 0;
      const cst   = (typeof v.cost === 'number') ? v.cost : costOf(v.service);
      const cat   = careKey(v.service) || (/консультац/i.test(v.service) ? 'consult' : 'other');
      out.push({ ym: String(v.date).slice(0,7), date: String(v.date).slice(0,10), known, base: base || 0, paid,
                 disc: known ? base - paid : 0, cost: cst || 0, costKnown: typeof cst === 'number',
                 cat, key: c.key, first: idx === 0 && firstOfDay, day: dd,
                 own: ownPrice, row: v.row,
                 pay_method: (v.pay_method === 'card' || v.pay_method === 'cash') ? v.pay_method : '',
                 tax_paid: v.tax_paid === true,
                 who: shownName(c), service: v.service,
                 labels: splitSvc(v.service).map(labelOf).filter(Boolean) });
    });
  });
  return out;
}
// Чистая прибыль клиента за всё время — та же логика цен, что и в «Выручке»:
// своя сумма визита важнее прайса, скидка по карте лояльности — только когда
// сумма не задана вручную, расходники — свои или из прайса.
function clientProfit(c){
  const h = (c.history || []).slice().sort((a,b) => String(a.date).localeCompare(String(b.date)));
  const seenDays = [];
  h.forEach(v => { const dd = String(v.date).slice(0,10);
    if (countsForLoyalty(v.service) && !seenDays.includes(dd)) seenDays.push(dd); });
  let profit = 0;
  h.forEach(v => {
    const dd = String(v.date).slice(0,10);
    const iSeen = seenDays.indexOf(dd);
    const idx = iSeen === -1 ? seenDays.filter(d2 => d2 < dd).length : iSeen;
    const ownPrice = typeof v.price === 'number';
    const base  = ownPrice ? v.price : priceOf(v.service, v.date);
    const known = typeof base === 'number';
    const pct   = (ownPrice || String(v.date) < DISCOUNT_FROM) ? 0 : pctOf(idx);
    const paid  = known ? (pct ? Math.floor(base * (100 - pct) / 100 / 10) * 10 : base) : 0;
    const cst   = (typeof v.cost === 'number') ? v.cost : costOf(v.service);
    profit += paid - (cst || 0);
  });
  return profit;
}
function ymShift(off){ const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - off);
  return { ym: `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`, m: d.getMonth(), y: d.getFullYear() }; }

// ---- Ручная правка цены и расходников по процедуре ----
function openVisitEdit(v){
  const labels = v.labels && v.labels.length ? v.labels : [];
  const isOld = v.date < PRICE_FROM;
  const durMin = durationOf(v.service);
  function kpdText(profit){
    if (!durMin) return 'длительность процедуры неизвестна';
    const perMin = profit / durMin;
    return `${rub(perMin)}/мин · ${rub(perMin * 60)}/час`;
  }
  const sheet = document.getElementById('sheet');
  const client = (CLIENTS || []).find(x => x.key === v.key);
  const hist = (client?.history || []).slice().sort((a,b) => String(b.date).localeCompare(String(a.date)));
  const historyHtml = !hist.length ? '' : `
    <div class="sh-block"><h4>История посещений · ${hist.length}</h4>
      ${hist.map(h => `<div class="vh-row${h.row === v.row ? ' on' : ''}">
        <span class="vh-d">${esc(fmtIso(h.date))}</span>
        <span class="vh-s">${esc(h.service)}</span>
        <span class="vh-p">${typeof h.price === 'number' ? rub(h.price) : '—'}</span>
      </div>`).join('')}
    </div>`;
  // Способ оплаты этого визита (нал / карта) + отметка «налог внесён»
  const payBox = `<div class="paybox" id="vPay" data-pay="${esc(v.pay_method || '')}" data-tax="${v.tax_paid ? '1' : ''}">
      <label class="f">Оплата</label>
      <div class="paysel">
        <button type="button" data-pay="cash">Нал</button>
        <button type="button" data-pay="card">Карта</button>
      </div>
      <label class="chk tax-box hidden"><input type="checkbox" class="tax-cb"> Налог внесён</label>
    </div>`;
  const deleteBtnHtml = v.row
    ? `<button type="button" id="vDelete" class="danger-btn">Этой процедуры не было</button>` : '';
  const dateBtnHtml = v.row ? `
    <button type="button" id="vDateBtn" style="width:100%;margin-top:8px">Изменить дату</button>
    <div id="vDateBox" class="hidden" style="margin-top:8px">
      <div class="ed-row"><label>Новая дата</label><input id="vDateInput" type="date" value="${esc(String(v.date).slice(0,10))}"></div>
      <div class="bc-actions"><button type="button" id="vDateSave" class="primary">Сохранить дату</button></div>
    </div>` : '';
  function wireDateChange(){
    const btn = sheet.querySelector('#vDateBtn'); if (!btn) return;
    const box = sheet.querySelector('#vDateBox');
    btn.onclick = () => { box.classList.toggle('hidden'); };
    sheet.querySelector('#vDateSave').onclick = async () => {
      const newDate = sheet.querySelector('#vDateInput').value; if (!newDate) return;
      const sb = sheet.querySelector('#vDateSave'); const was = sb.textContent;
      sb.disabled = true; sb.textContent = 'Сохраняю…';
      try{
        const r = await fetch(`${API}/admin-visit-save`, { method:'POST', headers:{'Content-Type':'application/json'},
          body: JSON.stringify({ init_data:initData, user_id:tgUser?.id, row_number:v.row, date:newDate,
            price: v.known ? v.paid : '', cost: v.cost || '',
            pay_method: vPay ? (vPay.pay || 'none') : 'none', tax_paid: vPay ? vPay.tax : false }) });
        const raw = await r.json(); const d = Array.isArray(raw) ? raw[0] : raw;
        if (!d || d.ok === false) throw new Error();
        CLIENTS = null; _clientsPromise = null;
        await fetchClientsData();
        closeClient(); renderRevenue(); renderCardTab();
        try{ tg?.HapticFeedback?.notificationOccurred('success'); }catch(e){}
      }catch(e){
        sb.disabled = false; sb.textContent = was;
        sheet.insertAdjacentHTML('beforeend',
          '<p class="bc-res bad">Не удалось сохранить дату. Проверьте, что воркфлоу Admin Prices API умеет обновлять поле date.</p>');
      }
    };
  }
  // оплата этого визита: читаем выбор из #vPay, «Сохранить оплату» — для нераспознанной процедуры
  let vPay = null;
  function wireVisitPay(){
    const host = sheet.querySelector('#vPay'); if (!host) return null;
    vPay = wirePay(host, () => {});
    const sb = sheet.querySelector('#vPaySave');
    if (sb) sb.onclick = async () => {
      const was = sb.textContent; sb.disabled = true; sb.textContent = 'Сохраняю…';
      try{
        if (!v.row) throw new Error('no_row');
        const r = await fetch(`${API}/admin-visit-save`, { method:'POST', headers:{'Content-Type':'application/json'},
          body: JSON.stringify({ init_data:initData, user_id:tgUser?.id, row_number:v.row,
            price: '', cost: '',
            pay_method: vPay.pay || 'none', tax_paid: vPay.tax }) });
        const raw = await r.json(); const d = Array.isArray(raw) ? raw[0] : raw;
        if (!d || d.ok === false) throw new Error(d?.reason || 'error');
        CLIENTS = null; _clientsPromise = null;
        await fetchClientsData();
        closeClient(); renderRevenue(); renderCardTab();
        try{ tg?.HapticFeedback?.notificationOccurred('success'); }catch(e){}
      }catch(e){
        sb.disabled = false; sb.textContent = was;
        sheet.insertAdjacentHTML('beforeend', `<p class="bc-res bad">${e.message === 'no_row'
          ? 'У этого визита нет номера строки — обновите воркфлоу Admin Visits.'
          : 'Не удалось сохранить оплату. Проверьте, что SQL 0013 применён и воркфлоу Admin Visits включён.'}</p>`);
      }
    };
    return vPay;
  }
  function wireDelete(){
    const db = sheet.querySelector('#vDelete'); if (!db) return;
    db.onclick = async () => {
      if (!(await confirmBox('Удалить этот визит из истории? Действие нельзя отменить.'))) return;
      const was = db.textContent; db.disabled = true; db.textContent = 'Удаляю…';
      try{
        const r = await fetch(`${API}/admin-visit-delete`, { method:'POST', headers:{'Content-Type':'application/json'},
          body: JSON.stringify({ init_data:initData, user_id:tgUser?.id, row_number:v.row }) });
        const raw = await r.json(); const d = Array.isArray(raw) ? raw[0] : raw;
        if (!d || d.ok === false) throw new Error();
        CLIENTS = null; _clientsPromise = null;
        await fetchClientsData();
        closeClient(); renderRevenue(); renderCardTab();
        try{ tg?.HapticFeedback?.notificationOccurred('success'); }catch(e){}
      }catch(e){
        db.disabled = false; db.textContent = was;
        sheet.insertAdjacentHTML('beforeend',
          '<p class="bc-res bad">Не удалось удалить. Проверьте, что воркфлоу Admin Visit Delete включён.</p>');
      }
    };
  }
  if (!labels.length){
    sheet.innerHTML = `<div class="sh-head"><div><div class="sh-name">${esc(v.who)}</div>
      <div class="sh-phone">${fmtIso(v.date, true)}</div></div>
      <button class="sh-x" type="button">×</button></div>
      <div class="sh-block"><h4>Процедура не распознана</h4><div class="sh-mem">${esc(v.service)}</div>
      <p class="sh-note" style="margin:8px 0 0">Название не совпало с прайсом, поэтому цену подставить не из чего. Поправьте его в таблице визитов.</p>
      ${payBox}
      <div class="bc-actions" style="margin-top:10px"><button type="button" id="vPaySave" class="primary">Сохранить оплату</button></div>
      ${deleteBtnHtml}${dateBtnHtml}</div>${historyHtml}`;
    wireDelete();
    wireDateChange();
    wireVisitPay();
  } else {
    sheet.innerHTML = `
      <div class="sh-head"><div><div class="sh-name">${esc(v.who)}</div>
        <div class="sh-phone">${fmtIso(v.date, true)}${isOld ? ' · старый прайс' : ''}</div></div>
        <button class="sh-x" type="button" aria-label="Закрыть">×</button></div>
      <div class="sh-block">
        <h4>Этот визит${v.own ? ' · сумма изменена вручную' : ''}</h4>
        <div class="ed-svc">${splitSvc(v.service).map(s => {
          const lbl = labelOf(s);
          const pp = lbl ? priceOf(lbl, v.date) : undefined;
          return `<div>${esc(s)}${typeof pp === 'number' ? ` <i>· по прайсу ${rub(pp)}</i>` : ' <i>· нет в прайсе</i>'}</div>`;
        }).join('')}</div>
        <div class="ed-row"><label>Сумма, ₽</label><input id="vPrice" type="number" inputmode="numeric" value="${v.known ? v.paid : ''}"></div>
        <div class="ed-row"><label>Расходники, ₽</label><input id="vCost" type="number" inputmode="numeric" value="${v.cost || 0}"></div>
        <div class="ed-row"><label>Прибыль</label><b class="ed-profit" id="vProfit">${rub((v.known ? v.paid : 0) - (v.cost || 0))}</b></div>
        <div class="ed-row"><label>КПД</label><b class="ed-profit" id="vKpd" style="font-size:14px">${kpdText((v.known ? v.paid : 0) - (v.cost || 0))}</b></div>
        ${payBox}
        <div class="bc-actions" style="margin-top:10px">
          <button type="button" id="vReset"${v.own ? '' : ' disabled'}>Вернуть по прайсу</button>
          <button type="button" id="vSave" class="primary">Сохранить</button>
        </div>
        <p class="sh-note" style="margin:8px 0 0">Меняется только этот визит — у остальных клиентов цена останется прежней.</p>
        ${deleteBtnHtml}${dateBtnHtml}
      </div>${historyHtml}`;
    // ---- сумма этого визита ----
    const vP = sheet.querySelector('#vPrice'), vC = sheet.querySelector('#vCost');
    const vProfit = () => {
      const profit = (+vP.value || 0) - (+vC.value || 0);
      sheet.querySelector('#vProfit').textContent = rub(profit);
      sheet.querySelector('#vKpd').textContent = kpdText(profit);
    };
    vP.addEventListener('input', vProfit); vC.addEventListener('input', vProfit);
    wireVisitPay();
    async function pushVisit(price, cost){
      const btn = sheet.querySelector('#vSave'); const was = btn.textContent;
      btn.disabled = true; btn.textContent = 'Сохраняю…';
      try{
        if (!v.row) throw new Error('no_row');
        const r = await fetch(`${API}/admin-visit-save`, { method:'POST', headers:{'Content-Type':'application/json'},
          body: JSON.stringify({ init_data:initData, user_id:tgUser?.id, row_number:v.row, price, cost,
            pay_method: vPay ? (vPay.pay || 'none') : 'none', tax_paid: vPay ? vPay.tax : false }) });
        const raw = await r.json(); const d = Array.isArray(raw) ? raw[0] : raw;
        if (!d || d.ok === false) throw new Error(d?.reason || 'error');
        CLIENTS = null; _clientsPromise = null;          // перечитаем визиты с новой суммой
        await fetchClientsData();
        closeClient(); renderRevenue(); renderCardTab();
        try{ tg?.HapticFeedback?.notificationOccurred('success'); }catch(e){}
      }catch(e){
        btn.disabled = false; btn.textContent = was;
        sheet.insertAdjacentHTML('beforeend', `<p class="bc-res bad">${e.message === 'no_row'
          ? 'У этого визита нет номера строки — обновите воркфлоу Admin Clients API.'
          : 'Не удалось сохранить. Проверьте, что воркфлоу Admin Prices API включён.'}</p>`);
      }
    }
    sheet.querySelector('#vSave').onclick = () => pushVisit(+vP.value || 0, +vC.value || 0);
    sheet.querySelector('#vReset').onclick = () => pushVisit('', '');
    wireDelete();
    wireDateChange();
  }
  sheet.querySelector('.sh-x').onclick = closeClient;
  sheet.scrollTop = 0;
  document.getElementById('sheetBg').classList.remove('hidden');
}

function rState(title, text){
  const s = document.getElementById('rState'); s.innerHTML = `<b>${title}</b>${text||''}`;
  s.classList.remove('hidden'); s.classList.toggle('is-loading', /Загружаю/.test(title));
  document.getElementById('rMain').classList.add('hidden');
}
async function loadRevenue(){
  if (!tgUser){ rState('Откройте через бота','Раздел работает только внутри Telegram.'); return; }
  if (!CLIENTS || !PRICES){ rState('Загружаю…'); await Promise.all([fetchClientsData(), fetchPrices()]); }
  if (!CLIENTS){ rState('Не загрузилось','Откройте вкладку «Клиенты» — там будет видна причина.'); return; }
  await fetchExpenses(ymShift(REV_OFFSET).ym.slice(0,4));   // доп. расходы выбранного года (таблица expenses)
  document.getElementById('rState').classList.add('hidden');
  document.getElementById('rMain').classList.remove('hidden');
  renderRevenue();
}

// Прочие (доп.) расходы — теперь в таблице Supabase (`expenses`), с подписью «за что».
// Загружаются за год эндпоинтом /admin-visit-expenses; сумма месяца = сумма его записей.
const EXPENSES = { year: null, items: [] };      // { year:'2026', items:[{id,ym,amount,note,spent_at}] }
let _expPromise = null;
function expensesFor(ym){ return EXPENSES.items.filter(x => x.ym === ym); }
function expensesSum(ym){ return expensesFor(ym).reduce((s, x) => s + (Number(x.amount) || 0), 0); }
async function fetchExpenses(year, force){
  if (!tgUser) return null;
  const y = String(year || new Date().getFullYear());
  if (!force && EXPENSES.year === y) return EXPENSES;
  if (_expPromise && !force) return _expPromise;
  _expPromise = fetch(`${API}/admin-visit-expenses?init_data=${encodeURIComponent(initData)}&user_id=${tgUser?.id || ''}&year=${y}`, { cache:'no-store' })
    .then(r => r.text())
    .then(t => {
      let d = null;
      if (String(t || '').trim()){ try{ const raw = JSON.parse(t); d = Array.isArray(raw) ? raw[0] : raw; }catch(e){} }
      if (d && d.ok && Array.isArray(d.items)){ EXPENSES.year = String(d.year || y); EXPENSES.items = d.items; }
      return EXPENSES;
    })
    .catch(() => null)
    .finally(() => { _expPromise = null; });
  return _expPromise;
}
// добавить расход (ym, сумма, «за что», дата) → перечитать и перерисовать
async function addExpense(ym, amount, note, spentAt){
  try{
    const r = await fetch(`${API}/admin-visit-expense-save`, { method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ init_data:initData, user_id:tgUser?.id, ym, amount, note: note || '', spent_at: spentAt || '' }) });
    const raw = await r.json(); const d = Array.isArray(raw) ? raw[0] : raw;
    if (!d || d.ok === false) return { ok:false, reason: d?.reason || 'error' };
    await fetchExpenses(String(ym).slice(0,4), true);
    return { ok:true, id: d.id };
  }catch(e){ return { ok:false, reason:'network' }; }
}
async function removeExpense(id){
  try{
    const r = await fetch(`${API}/admin-visit-expense-delete`, { method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ init_data:initData, user_id:tgUser?.id, id }) });
    const raw = await r.json(); const d = Array.isArray(raw) ? raw[0] : raw;
    if (!d || d.ok === false) return false;
    await fetchExpenses(EXPENSES.year || undefined, true);
    return true;
  }catch(e){ return false; }
}
function openExtraExpense(ym, after){
  const sheet = document.getElementById('sheet');
  const list = expensesFor(ym).slice().sort((a,b) => String(b.spent_at || b.created_at).localeCompare(String(a.spent_at || a.created_at)));
  sheet.innerHTML = `
    <div class="sh-head"><div><div class="sh-name">Доп. расходы · ${MONTHS_NOM[+String(ym).slice(5,7)-1]} ${String(ym).slice(0,4)}</div>
      <div class="sh-phone">вычтется из прибыли за этот месяц</div></div>
      <button class="sh-x" type="button" aria-label="Закрыть">×</button></div>
    <div class="src-chips" style="margin:6px 0 8px">${[1000,2000,5000,10000].map(v => `<button type="button" class="src-chip" data-v="${v}">${v.toLocaleString('ru-RU')}</button>`).join('')}</div>
    <input class="inv-in" id="exAmt" type="number" inputmode="decimal" min="0" step="any" placeholder="Сумма, ₽">
    <label class="f">За что</label>
    <input class="inv-in" id="exNote" type="text" maxlength="300" placeholder="например: крема, перчатки, доставка">
    <label class="f">Дата расхода</label>
    <input class="inv-in" id="exDate" type="date" value="${todayISO()}" max="${todayISO()}">
    <div class="bc-actions" style="margin-top:10px;flex-wrap:wrap">
      <button type="button" id="exOk" class="primary" style="flex:1 1 100%">Добавить</button>
      <button type="button" id="exNo" style="flex:1">Отмена</button>
    </div>
    ${list.length ? `<div class="sh-block" style="margin-top:14px"><h4>Внесённые расходы · ${list.length} на ${rub(expensesSum(ym))}</h4>
      ${list.map(x => `<div class="exp-row">
        <div class="exp-info"><b>${esc(x.note || 'без комментария')}</b>
          <i>${esc(x.spent_at ? fmtIso(x.spent_at) : '')} ${x.spent_at ? '·' : ''} ${rub(Number(x.amount) || 0)}</i></div>
        <button type="button" class="exp-x" data-del="${esc(String(x.id))}" aria-label="Удалить">×</button>
      </div>`).join('')}
    </div>` : ''}`;
  const inp = sheet.querySelector('#exAmt');
  sheet.querySelectorAll('.src-chip').forEach(c => c.onclick = () => { inp.value = c.dataset.v; });
  sheet.querySelector('#exOk').onclick = async () => {
    const v = parseFloat(String(inp.value).replace(',', '.'));
    if (!isFinite(v) || v <= 0){ inp.focus(); return; }
    const note = String(sheet.querySelector('#exNote').value || '').trim();
    if (!note){ sheet.querySelector('#exNote').focus(); return; }
    const btn = sheet.querySelector('#exOk'); btn.disabled = true; btn.textContent = 'Сохраняю…';
    const r = await addExpense(ym, v, note, sheet.querySelector('#exDate').value || '');
    if (!r.ok){ btn.disabled = false; btn.textContent = 'Добавить';
      sheet.insertAdjacentHTML('beforeend', '<p class="bc-res bad">Не удалось добавить расход. Проверьте, что SQL 0014 применён и воркфлоу Admin Visits включён.</p>');
      return; }
    closeClient(); after();
  };
  sheet.querySelectorAll('.exp-x[data-del]').forEach(b => b.onclick = async () => {
    if (!(await confirmBox('Удалить этот расход?'))) return;
    b.disabled = true;
    const ok = await removeExpense(b.dataset.del);
    if (!ok){ b.disabled = false; return; }
    closeClient(); after();
  });
  sheet.querySelector('#exNo').onclick = closeClient;
  sheet.querySelector('.sh-x').onclick = closeClient;
  sheet.scrollTop = 0; document.getElementById('sheetBg').classList.remove('hidden');
  setTimeout(() => inp.focus(), 150);
}
function renderRevenue(){
  const all = revVisits();
  const cur = ymShift(REV_OFFSET), prev = ymShift(REV_OFFSET + 1);
  // доп. расходы грузятся за выбранный год; если год другой — догружаем и перерисовываем
  if (EXPENSES.year !== cur.ym.slice(0,4) && tgUser){
    fetchExpenses(cur.ym.slice(0,4)).then(() => { if (EXPENSES.year === cur.ym.slice(0,4)) renderRevenue(); });
  }
  const inM  = all.filter(v => v.ym === cur.ym);
  const inP  = all.filter(v => v.ym === prev.ym);
  const sum  = a => a.reduce((s,v) => s + v.paid, 0);
  const rev = sum(inM), revP = sum(inP);
  const known = inM.filter(v => v.known && v.base > 0);
  const avg = new Set(known.map(v => v.key + '|' + v.day)).size
    ? rev / new Set(known.map(v => v.key + '|' + v.day)).size : 0;   // чек за визит, а не за процедуру
  const clients = new Set(inM.map(v => v.key)).size;
  const visitDays = new Set(inM.map(v => v.key + '|' + v.day)).size;   // приход = один визит
  const fresh = inM.filter(v => v.first).length;
  const disc = inM.reduce((s,v) => s + v.disc, 0);
  const unknown = inM.filter(v => !v.known).length;
  const cost = inM.reduce((s,v) => s + v.cost, 0);
  // оплаты картой → налог НПД (самозанятые): 4% (ставка с юрлиц/ИП, см. NPD_RATE)
  const cardRev = inM.filter(v => v.pay_method === 'card').reduce((s,v) => s + v.paid, 0);
  const npd = Math.round(cardRev * NPD_RATE / 100);
  const extra = expensesSum(cur.ym);   // доп. расходы месяца (таблица expenses, с «за что»)
  const profit = rev - cost - npd - extra;
  const costKnown = inM.filter(v => v.costKnown).length;
  const margin = rev > 0 ? Math.round(profit / rev * 100) : 0;

  let delta = '';
  if (revP > 0) {
    const d = Math.round((rev - revP) / revP * 100);
    delta = `<span class="rv-delta ${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '+' : ''}${d}% к ${MONTHS_DAT[prev.m]}</span>`;
  }

  // по процедурам
  const byCat = {};
  inM.forEach(v => { const b = byCat[v.cat] = byCat[v.cat] || { n:0, s:0, unk:0 }; b.n++; b.s += v.paid; if (!v.known) b.unk++; });
  const cats = Object.entries(byCat).sort((a,b) => b[1].s - a[1].s || b[1].n - a[1].n);
  const maxS = Math.max(1, ...cats.map(([,b]) => b.s));

  // полгода
  inM.forEach((v, i) => v._i = i);
  const shown = (REV_CAT ? inM.filter(v => v.cat === REV_CAT) : inM)
    .slice().sort((a,b) => b.date.localeCompare(a.date));

  // Откуда пришли клиенты: выручка за всё время, число людей и доля вернувшихся
  const bySrc = {};
  (CLIENTS || []).forEach(c => {
    const src = String(c.source || '').trim();
    if (!src) return;
    const b = bySrc[src] = bySrc[src] || { name: src, clients: 0, back: 0, rev: 0 };
    b.clients++;
    if (c.visits_count > 1) b.back++;
    b.rev += all.filter(v => v.key === c.key).reduce((s, v) => s + v.paid, 0);
  });
  const srcRows = Object.values(bySrc)
    .map(s => ({ ...s, backPct: s.clients ? Math.round(s.back / s.clients * 100) : 0 }))
    .sort((a,b) => b.rev - a.rev);

  const months = [5,4,3,2,1,0].map(o => { const m = ymShift(REV_OFFSET + o);
    return { ...m, s: sum(all.filter(v => v.ym === m.ym)), on: o === 0 }; });
  const maxM = Math.max(1, ...months.map(m => m.s));

  document.getElementById('rMain').innerHTML = `
    <div class="rv-nav">
      <button type="button" id="rvPrev" aria-label="Предыдущий месяц">‹</button>
      <b>${MONTHS_NOM[cur.m]} ${cur.y}</b>
      <button type="button" id="rvNext" aria-label="Следующий месяц" ${REV_OFFSET === 0 ? 'disabled' : ''}>›</button>
    </div>
    <div class="rv-hero"><span>Выручка за месяц</span><b>${rub(rev)}</b>${delta}</div>
    <div class="rv-profit">
      <div><span>Расходники</span><b>− ${rub(cost)}</b></div>
      <div><span>Налог НПД ${NPD_RATE}% с карты</span><b>− ${rub(npd)}</b></div>
      ${extra ? `<div><span>Доп. расходы</span><b>− ${rub(extra)}</b></div>` : ''}
      <div class="pr"${(extra || npd) ? ' style="grid-column:1/-1"' : ''}><span>Прибыль</span><b>${rub(profit)}</b><i>${rev > 0 ? margin + '% от выручки' : ''}</i></div>
    </div>
    <button type="button" class="add" id="addExtraBtn" style="margin-bottom:10px">+ Добавить расход</button>
    ${(() => {
      const exp = expensesFor(cur.ym);
      if (!exp.length) return '';
      return `<div class="sh-block exp-list"><h4>Доп. расходы за ${MONTHS_NOM[cur.m]} · ${exp.length} на ${rub(extra)}</h4>
        ${exp.slice().sort((a,b) => String(b.spent_at || b.created_at).localeCompare(String(a.spent_at || a.created_at))).map(x => `<div class="exp-row">
          <div class="exp-info"><b>${esc(x.note || 'без комментария')}</b>
            <i>${esc(x.spent_at ? fmtIso(x.spent_at) : '')} ${x.spent_at ? '·' : ''} ${rub(Number(x.amount) || 0)}</i></div>
        </div>`).join('')}
        <p class="sh-note" style="margin:8px 0 0">Нажмите «+ Добавить расход», чтобы внести новый или удалить старый.</p>
      </div>`;
    })()}
    <div class="sum">
      <div class="sum-card"><b>${visitDays}</b><span>${plural(visitDays,'визит','визита','визитов')}, процедур ${inM.length}</span></div>
      <div class="sum-card"><b>${known.length ? rub(avg) : '—'}</b><span>средний чек</span></div>
      <div class="sum-card"><b>${clients}</b><span>${plural(clients,'клиент','клиента','клиентов')}, новых ${fresh}</span></div>
      <div class="sum-card"><b>${rub(disc)}</b><span>скидки по картам</span></div>
    </div>
    ${cats.length ? `<div class="sh-block"><h4>По процедурам — нажмите, чтобы посмотреть визиты</h4>${cats.map(([k,b]) => `
      <button type="button" class="rv-cat${REV_CAT === k ? ' on' : ''}" data-cat="${k}">
        <div class="rv-cat-top"><span>${esc(CAT_TITLE[k] || k)} <i>· ${b.n}</i></span><span>${b.s ? rub(b.s) : (b.unk ? '<i>без цены</i>' : rub(0))}</span></div>
        <div class="rv-bar"><div style="width:${Math.max(3, b.s / maxS * 100)}%"></div></div></button>`).join('')}</div>`
      : '<div class="state" style="padding:20px 8px"><b>Визитов нет</b>В этом месяце отмеченных визитов нет.</div>'}
    ${srcRows.length ? `<div class="sh-block"><h4>Откуда пришли клиенты · за всё время</h4>
      ${srcRows.map(s => `<div class="rv-src">
        <b>${esc(s.name)}</b>
        <i>${s.clients} ${plural(s.clients,'клиент','клиента','клиентов')} · вернулись ${s.backPct}%</i>
        <span>${rub(s.rev)}</span></div>`).join('')}
      <p class="sh-note" style="margin:10px 0 0">Считается по колонке «источник» в визитах — она заполняется при отметке новых клиентов. «Вернулись» — доля тех, кто пришёл больше одного раза.</p>
    </div>` : ''}
    <div class="sh-block"><h4>Последние полгода</h4>
      <div class="rv-chart">${months.map(m => `
        <div class="rv-col${m.on ? ' on' : ''}"><em>${m.s ? Math.round(m.s/1000) + 'к' : ''}</em>
          <div class="rv-colbar" style="height:${m.s ? Math.max(4, m.s / maxM * 100) : 0}%"></div>
          <span>${MONTHS_SH[m.m]}</span></div>`).join('')}</div></div>
    <div class="sh-block">
      <h4>${REV_CAT ? `Визиты: ${esc(CAT_TITLE[REV_CAT] || REV_CAT)}` : 'Все визиты за месяц'} · ${shown.length}
        ${REV_CAT ? '<button type="button" id="rvAll" class="rv-clear">показать все</button>' : ''}</h4>
      ${shown.length ? shown.map((v, i) => `
        <button type="button" class="rv-visit" data-i="${v._i}">
          <span class="rv-when">${fmtShort(v.date)}</span>
          <span class="rv-who"><b>${esc(v.who)}</b><i>${splitSvc(v.service).map(s => esc(s)).join('<br>')}</i></span>
          <span class="rv-sum">${v.known ? rub(v.paid) : '—'}${v.own ? '<span class="own">✎</span>' : ''}${v.pay_method === 'card' ? `<span class="rv-pay card" title="Оплата картой${v.tax_paid ? ', налог внесён' : ', налог не внесён'}">💳${v.tax_paid ? '✓' : ''}</span>` : v.pay_method === 'cash' ? '<span class="rv-pay cash" title="Оплата наличными">₽</span>' : ''}</span>
        </button>`).join('') : '<p class="sh-note" style="margin:0">Визитов нет</p>'}
    </div>
    ${unknown ? `<p class="sh-note">${unknown} ${plural(unknown,'визит','визита','визитов')} без распознанной процедуры — в суммы не ${unknown === 1 ? 'вошёл' : 'вошли'}.</p>` : ''}`;

  document.getElementById('addExtraBtn').onclick = () => openExtraExpense(cur.ym, renderRevenue);
  document.getElementById('rvPrev').onclick = () => { REV_OFFSET++; REV_CAT = null; renderRevenue(); };
  document.getElementById('rvNext').onclick = () => { if (REV_OFFSET > 0) { REV_OFFSET--; REV_CAT = null; renderRevenue(); } };
  document.querySelectorAll('.rv-cat[data-cat]').forEach(b => b.onclick = () => {
    REV_CAT = (REV_CAT === b.dataset.cat) ? null : b.dataset.cat; renderRevenue();
  });
  const clr = document.getElementById('rvAll'); if (clr) clr.onclick = () => { REV_CAT = null; renderRevenue(); };
  document.querySelectorAll('.rv-visit[data-i]').forEach(b => b.onclick = () => openVisitEdit(inM[+b.dataset.i]));
}

// ============================================================
// КАРТА — оплаты по карте за год (лимит 2 400 000 ₽) и отметка «налог внесён»
// ============================================================
let CARD_YEAR = new Date().getFullYear();
let CARD_DATA = null;    // { year, items: [{row,date,phone,name,service,price,cost,pay_method,tax_paid}] }
let CARD_ERR = '';
let CARD_LOADING = false;

function kState(title, text){
  const s = document.getElementById('kState');
  s.innerHTML = `<b>${title}</b>${text||''}`;
  s.classList.remove('hidden'); s.classList.toggle('is-loading', /Загружаю/.test(title));
  document.getElementById('kMain').classList.add('hidden');
}

async function loadCard(force){
  if (!tgUser){ kState('Откройте через бота','Раздел работает только внутри Telegram.'); return; }
  if (CARD_DATA && CARD_DATA.year === String(CARD_YEAR) && !force){ renderCardTab(); return; }
  kState('Загружаю…');
  CARD_LOADING = true;
  try{
    const r = await fetch(`${API}/admin-card-payments?init_data=${encodeURIComponent(initData)}&user_id=${tgUser?.id || ''}&year=${CARD_YEAR}`, { cache:'no-store' });
    const txt = await r.text();
    let raw = null;
    if (txt.trim()) raw = JSON.parse(txt);
    else if (r.status === 200) raw = { ok:true, year: String(CARD_YEAR), items: [] };
    const d = Array.isArray(raw) ? raw[0] : raw;
    if (!d || d.ok === false){ CARD_ERR = d?.error === 'forbidden' ? 'Доступ только для администратора.' : 'Сервис не ответил.'; CARD_DATA = null; }
    else { CARD_ERR = ''; CARD_DATA = { year: String(d.year || CARD_YEAR), items: d.items || [] }; }
  }catch(e){
    CARD_ERR = 'Не удалось загрузить оплаты по карте. Попробуйте ещё раз.'; CARD_DATA = null;
  }finally{ CARD_LOADING = false; }

  if (!CARD_DATA){ kState('Не загрузилось', esc(CARD_ERR)); return; }
  document.getElementById('kState').classList.add('hidden');
  document.getElementById('kMain').classList.remove('hidden');
  renderCardTab();
}

document.getElementById('sheetBg').addEventListener('click', e => { if (e.target.id === 'sheetBg') closeClient(); });

// Открыть сразу нужную вкладку: admin.html?tab=clients
{ const t0 = new URLSearchParams(location.search).get('tab'); if (t0 === 'clients' || t0 === 'revenue' || t0 === 'chats') showTab(t0); }
// Открыть сразу карточку клиента (кнопка в уведомлении): admin.html?client=<telegram id>
{ const cid = new URLSearchParams(location.search).get('client');
  if (cid && tgUser){
    showTab('clients');
    fetchClientsData().then(() => {
      const c = (CLIENTS || []).find(x => String(x.user_id) === cid || String(x.chat_id) === cid);
      if (c) openClient(c.key);
    });
  } }

// ============================================================
// КАРТА — расчёт суммы, список и отметка «налог внесён»
// ============================================================

// Сумма, которая идёт в лимит: ручная цена визита, иначе по прайсу с учётом скидки (как в «Выручке»)
function cardAmount(it){
  // точный расчёт уже есть в revVisits — ищем визит по его id (row)
  try{
    const rv = revVisits().find(v => v.row && String(v.row) === String(it.row));
    if (rv && rv.known) return rv.paid;
  }catch(e){}
  if (typeof it.price === 'number') return it.price;
  const p = priceOf(it.service, it.date);
  return typeof p === 'number' ? p : 0;
}

function cardDateTxt(iso){
  const d = parseDMY(iso); if (!d) return String(iso || '');
  return `${pad(d.getDate())}.${pad(d.getMonth()+1)}.${d.getFullYear()}`;
}

// строка списка «Карта»
function cardRowHtml(it){
  const amt = cardAmount(it);
  const on = it.tax_paid === true;
  return `<div class="card-row${on ? ' paid' : ''}">
    <div class="card-row-top">
      <b class="card-row-date">${esc(cardDateTxt(it.date))}</b>
      <span class="card-row-sum">${rub(amt)}</span>
    </div>
    <div class="card-row-who">${esc(it.name || fmtPhone(it.phone) || 'Без имени')}</div>
    <div class="card-row-svc">${esc(it.service || '')}</div>
    <label class="chk card-row-tax"><input type="checkbox" data-taxrow="${esc(String(it.row))}"${on ? ' checked' : ''}> ${on ? 'Налог внесён ✓' : 'Налог внесён'}</label>
  </div>`;
}

// отметить/снять «налог внесён» у визита и способ оплаты — через тот же admin-visit-save
async function saveVisitPayment(row, pay_method, tax_paid){
  try{
    const r = await fetch(`${API}/admin-visit-save`, { method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ init_data:initData, user_id:tgUser?.id, row_number:row,
        price: '', cost: '', pay_method, tax_paid }) });
    const raw = await r.json(); const d = Array.isArray(raw) ? raw[0] : raw;
    if (!d || d.ok === false){
      toast('bad', 'Не удалось сохранить отметку «налог внесён». Проверьте, что SQL 0013 применён и воркфлоу Admin Visits включён.');
      return false;
    }
    // обновим историю в памяти: чтобы «Выручка» и карточка клиента видели изменения
    try{
      (CLIENTS || []).forEach(c => (c.history || []).forEach(h => {
        if (h.row && String(h.row) === String(row)){ h.pay_method = pay_method; h.tax_paid = tax_paid === true; }
      }));
    }catch(e){}
    try{ tg?.HapticFeedback?.notificationOccurred('success'); }catch(e){}
    return true;
  }catch(e){
    toast('bad', 'Не удалось сохранить отметку «налог внесён». Нет связи с сервисом.');
    return false;
  }
}

function renderCardTab(){
  const host = document.getElementById('kMain'); if (!host) return;
  if (!CARD_DATA){ return; }
  const items = (CARD_DATA.items || []).slice();
  const curYear = new Date().getFullYear();
  const total = items.reduce((s, it) => s + cardAmount(it), 0);
  const left  = PAY_LIMIT - total;
  const over  = left < 0;
  const pct   = Math.min(100, Math.round(total / PAY_LIMIT * 100));
  const noTax = items.filter(it => !it.tax_paid);
  const noTaxSum = noTax.reduce((s, it) => s + cardAmount(it), 0);
  // строки: сначала «налог не внесён», потом остальные; внутри — от новых к старым
  const sorted = items.slice().sort((a,b) => (Number(!!a.tax_paid) - Number(!!b.tax_paid)) || String(b.date).localeCompare(String(a.date)));

  host.innerHTML = `
    <div class="rv-nav">
      <button type="button" id="kPrev" aria-label="Предыдущий год">‹</button>
      <b>${CARD_YEAR}</b>
      <button type="button" id="kNext" aria-label="Следующий год" ${CARD_YEAR >= curYear ? 'disabled' : ''}>›</button>
    </div>
    <div class="rv-hero">
      <span>Оплачено картой за ${CARD_YEAR} год</span>
      <b>${rub(total)}</b>
      <span>лимит ${rub(PAY_LIMIT)} · ${over ? `превышен на ${rub(-left)}` : `осталось ${rub(left)}`}</span>
      <span style="display:block;margin-top:4px">налог НПД ${NPD_RATE}% к уплате: ${rub(Math.round(total * NPD_RATE / 100))}</span>
    </div>
    <div class="card-limit${over ? ' over' : ''}">
      <div class="card-limit-bar"><i style="width:${pct}%"></i></div>
      <div class="card-limit-txt"><span>${pct}% лимита</span><span>${rub(total)} / ${rub(PAY_LIMIT)}</span></div>
      ${over ? `<p class="card-limit-warn">⚠️ Сумма по карте превышает годовой лимит на ${rub(-left)}. Часть оплат нужно оформить иначе.</p>` : ''}
    </div>
    ${noTax.length ? `<div class="sh-block card-notax">
      <h4>Не внесён налог · ${noTax.length} ${plural(noTax.length,'визит','визита','визитов')} на ${rub(noTaxSum)}</h4>
      <p class="sh-note" style="margin:0 0 8px">Отметьте, когда внесёте сумму в приложение, — и список опустеет.</p>
      ${noTax.slice().sort((a,b) => String(b.date).localeCompare(String(a.date))).map(cardRowHtml).join('')}
    </div>` : `<div class="sh-block card-allgood"><h4>✓ Налог внесён по всем оплатам картой</h4>
      <p class="sh-note" style="margin:0">Оплат картой без внесённого налога за ${CARD_YEAR} год нет.</p></div>`}
    <div class="sh-block">
      <h4>Все оплаты картой · ${items.length}</h4>
      ${sorted.length ? sorted.map(cardRowHtml).join('') : '<p class="sh-note" style="margin:0">Оплат картой за этот год нет.</p>'}
    </div>`;

  host.querySelector('#kPrev').onclick = () => { CARD_YEAR--; CARD_DATA = null; loadCard(true); };
  host.querySelector('#kNext').onclick = () => { if (CARD_YEAR < curYear){ CARD_YEAR++; CARD_DATA = null; loadCard(true); } };
  host.querySelectorAll('[data-taxrow]').forEach(cb => cb.onchange = async () => {
    const it = items.find(x => String(x.row) === cb.dataset.taxrow); if (!it) return;
    const next = cb.checked;
    cb.disabled = true;
    const ok = await saveVisitPayment(it.row, 'card', next);
    cb.disabled = false;
    if (!ok){ cb.checked = !next; return; }
    it.tax_paid = next;
    renderCardTab();
  });
}

