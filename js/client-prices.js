// client-prices.js — P2.1: единый источник цен из Supabase (prices)
//
// Подтягивает /prices-public (MiniApp API → Supabase prices) и ПЕРЕЗАПИСЫВАЕТ
// price у услуг в SERVICES (client-data.js). Сопоставление: prices.procedure
// ↔ SERVICES: name + drug (если есть).
//
// Фолбэк: если /prices-public недоступен/ошибка — работают статичные цены
// из client-data.js (ничего не ломается).
//
// Подключается одним <script src="js/client-prices.js"> после client.js.
// Повторно вызывает render(...) после обновления цен.

(function () {
  var API_BASE = (typeof API === 'string') ? API : 'https://unikon777.app.n8n.cloud/webhook';
  var URL = API_BASE + '/prices-public';

  function norm(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim();
  }

  async function refreshPrices() {
    if (typeof SERVICES === 'undefined' || !Array.isArray(SERVICES)) return;
    var tg = window.Telegram && window.Telegram.WebApp;
    var initData = (tg && tg.initData) || '';
    if (!initData) return; // не из Telegram-МиниАппа — оставляем статический прайс
    try {
      var res = await fetch(URL + '?init_data=' + encodeURIComponent(initData), { cache: 'no-store' });
      var raw = await res.json();
      var d = Array.isArray(raw) ? (raw[0] || {}) : (raw || {});
      if (!d || !d.ok || !d.prices) return;
      var prices = d.prices || {};
      // Индекс: norm(procedure) → {price, duration_min}
      var idx = {};
      Object.keys(prices).forEach(function (k) { idx[norm(k)] = prices[k]; });
      var updated = 0;
      SERVICES.forEach(function (sv) {
        var p = idx[norm(sv.name)]
          || idx[norm(sv.name + ' — ' + (sv.drug || ''))]
          || (sv.drug ? idx[norm(sv.drug + ' — ' + sv.name)] : null);
        if (!p) {
          // substring-фолбэк: procedure содержит name и drug
          var nm = norm(sv.name), dr = norm(sv.drug || '');
          var found = Object.keys(idx).find(function (k) {
            return k.indexOf(nm) !== -1 && (!dr || k.indexOf(dr) !== -1);
          });
          if (found) p = idx[found];
        }
        if (p && typeof p.price === 'number' && p.price !== sv.price) {
          sv.price = p.price;
          updated++;
        }
        // длительность: sv.duration = "20 мин" — если пришло число, обновим
        if (p && typeof p.duration_min === 'number') {
          var durStr = sv.duration || '';
          var curMin = parseInt(durStr, 10);
          if (!isNaN(curMin) && curMin !== p.duration_min) sv.duration = p.duration_min + ' мин';
        }
      });
      if (updated > 0) {
        // перерисовать текущую категорию
        try {
          var sel = document.querySelector('select.cat-select');
          var cat = (sel && sel.value) || 'consultation';
          if (typeof render === 'function' && cat) render(cat);
        } catch (e) {}
      }
      window.__prices_updated = updated;
    } catch (e) { /* тихо — статический прайс остаётся */ }
  }

  // в Telegram WebApp — ждём, пока client.js инициализирует SERVICES
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(refreshPrices, 0); });
  } else {
    setTimeout(refreshPrices, 0);
  }
  window.refreshPrices = refreshPrices;
})();
