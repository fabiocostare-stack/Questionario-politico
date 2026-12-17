(function () {
  var K = 'sp_no_analytics';
  try {
    var q = new URLSearchParams(location.search);
    if (q.get('notrack') === '1') {
      localStorage.setItem(K, '1');
      q.delete('notrack');
      var clean = location.pathname + (q.toString() ? '?' + q.toString() : '') + location.hash;
      history.replaceState(null, '', clean);
      alert('Esclusione attivata su questo browser: le tue visite su ' + location.host + ' non verranno più contate nelle statistiche.');
      return;
    }
    if (q.get('notrack') === '0') {
      localStorage.removeItem(K);
      q.delete('notrack');
      var clean0 = location.pathname + (q.toString() ? '?' + q.toString() : '') + location.hash;
      history.replaceState(null, '', clean0);
      alert('Esclusione disattivata su questo browser: le visite tornano a essere contate.');
    }
    if (localStorage.getItem(K) === '1') return;
  } catch (e) {}
  if (!/^https?:/.test(location.protocol) || /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return;
  try {
    if (!navigator.webdriver) {
      var seg = (location.pathname || '/').replace(/\/+$/, '').split('/').pop() || '';
      if (!seg || seg === 'Questionario-politico') seg = 'index';
      var page = seg.replace(/\.html?$/i, '').toLowerCase();
      if (/^[a-z0-9-]{1,48}$/.test(page)) {
        var vk = 'sp_visit_' + page;
        var sent = false;
        try { sent = sessionStorage.getItem(vk) === '1'; } catch (e) {}
        if (!sent) {
          try { sessionStorage.setItem(vk, '1'); } catch (e) {}
          fetch('https://scheda-politica-stats.fabio-costa-re.workers.dev/visit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ page: page }),
            keepalive: true
          }).catch(function () {});
        }
      }
    }
  } catch (e) {}
  var s = document.createElement('script');
  s.type = 'module';
  s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  s.setAttribute('data-cf-beacon', '{"token": "b952176d8a574cd6a9ab1e1a6d46c25d"}');
  document.head.appendChild(s);
})();
