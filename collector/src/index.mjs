/* Scheda Politica: raccolta statistica anonima e facoltativa.
   Cosa salva: città, versione del questionario, risposte (0-5), domande segnate "conta molto", giorno (UTC, senza ora).
   Cosa NON salva: indirizzo IP, user-agent, cookie, identificativi, ora esatta. */

const CITIES = new Set(['bologna', 'rimini', 'parma', 'piacenza', 'napoli', 'milano', 'varese', 'roma', 'palermo', 'torino', 'verona', 'todi', 'nazionale']);
const MAX_BODY = 16384;
const MAX_Q = 250;

function corsHeaders(origin, env) {
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return null;
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(body, status, extra) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(extra || {}) },
  });
}

export function validate(p) {
  if (!p || typeof p !== 'object') return null;
  if (!CITIES.has(p.city)) return null;
  const version = typeof p.v === 'string' ? p.v : '';
  if (!/^[A-Za-z0-9._-]{1,32}$/.test(version)) return null;
  if (!p.a || typeof p.a !== 'object' || Array.isArray(p.a)) return null;
  const keys = Object.keys(p.a);
  if (keys.length < 10 || keys.length > MAX_Q) return null;
  const answers = {};
  let given = 0;
  for (const k of keys) {
    if (!/^\d{1,3}$/.test(k)) return null;
    const n = Number(k);
    if (n < 1 || n > MAX_Q) return null;
    const val = p.a[k];
    if (!Number.isInteger(val) || val < 0 || val > 5) return null;
    answers[n] = val;
    if (val > 0) given++;
  }
  if (given < 10) return null;
  const imp = Array.isArray(p.imp) ? p.imp : [];
  if (imp.length > MAX_Q) return null;
  const important = [];
  for (const n of imp) {
    if (!Number.isInteger(n) || !(n in answers) || answers[n] === 0) return null;
    if (!important.includes(n)) important.push(n);
  }
  return { city: p.city, version, answers, important };
}

export function validatePing(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  for (const k of Object.keys(p)) {
    if (k !== 'city' && k !== 'v') return null;
  }
  if (!CITIES.has(p.city)) return null;
  const version = typeof p.v === 'string' ? p.v : '';
  if (!/^[A-Za-z0-9._-]{1,32}$/.test(version)) return null;
  return { city: p.city, version };
}

const SPECIAL_PAGES = {
  hub: 'hub',
  privacy: 'privacy',
  index: 'bologna',
  'bologna-estratto': 'bologna',
};

const BOT_UA_RE = /\b(bot|crawl|crawler|spider|slurp|mediapartners|facebookexternalhit|facebot|whatsapp|telegrambot|twitterbot|linkedinbot|discordbot|slackbot|redditbot|applebot|bingpreview|googleother|google-inspectiontool|lighthouse|pagespeed|headlesschrome|phantomjs|playwright|puppeteer|selenium|curl|wget|python-requests|httpx|axios|go-http-client|java\/|ahrefs|semrush|mj12bot|dotbot|bytespider|petalbot|gptbot|claudebot|anthropic-ai|ccbot|yandex|baiduspider|duckduckbot|sogou|exabot|ia_archiver)\b/i;

export function validateVisit(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  for (const k of Object.keys(p)) {
    if (k !== 'page') return null;
  }
  const page = typeof p.page === 'string' ? p.page.toLowerCase().trim() : '';
  if (!/^[a-z0-9-]{1,48}$/.test(page)) return null;
  if (Object.prototype.hasOwnProperty.call(SPECIAL_PAGES, page)) {
    return { page, city: SPECIAL_PAGES[page] };
  }
  if (CITIES.has(page)) return { page, city: page };
  const m = page.match(/^([a-z]+)-(metodo|fonti)$/);
  if (m && CITIES.has(m[1])) return { page, city: m[1] };
  return null;
}

export function isBotRequest(request) {
  const ua = request.headers.get('User-Agent') || '';
  if (!ua || ua.length < 15) return true;
  if (BOT_UA_RE.test(ua)) return true;
  if (request.cf && request.cf.verifiedBotCategory) return true;
  return false;
}

function aggregate(rows) {
  const out = {};
  for (const r of rows) {
    const c = (out[r.city] = out[r.city] || { n: 0, versions: {}, questions: {} });
    c.n++;
    c.versions[r.version] = (c.versions[r.version] || 0) + 1;
    const answers = JSON.parse(r.answers);
    const important = new Set(JSON.parse(r.important));
    for (const [q, v] of Object.entries(answers)) {
      const s = (c.questions[q] = c.questions[q] || { dist: [0, 0, 0, 0, 0, 0], important: 0 });
      s.dist[v]++;
      if (important.has(Number(q))) s.important++;
    }
  }
  for (const c of Object.values(out)) {
    for (const s of Object.values(c.questions)) {
      const given = s.dist.slice(1).reduce((a, b) => a + b, 0);
      s.mean = given ? Number((s.dist.reduce((a, b, i) => a + b * i, 0) / given).toFixed(2)) : null;
    }
  }
  return out;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(request.headers.get('Origin'), env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: cors ? 204 : 403, headers: cors || {} });
    }

    if (url.pathname === '/submit' && request.method === 'POST') {
      if (!cors) return json({ error: 'origin' }, 403);
      const text = await request.text();
      if (text.length > MAX_BODY) return json({ error: 'size' }, 413, cors);
      let payload;
      try {
        payload = JSON.parse(text);
      } catch {
        return json({ error: 'json' }, 400, cors);
      }
      const d = validate(payload);
      if (!d) return json({ error: 'invalid' }, 400, cors);
      const day = new Date().toISOString().slice(0, 10);
      await env.DB.prepare('INSERT INTO submissions (day, city, version, answers, important) VALUES (?1, ?2, ?3, ?4, ?5)')
        .bind(day, d.city, d.version, JSON.stringify(d.answers), JSON.stringify(d.important))
        .run();
      return json({ ok: true }, 201, cors);
    }

    if (url.pathname === '/ping' && request.method === 'POST') {
      if (!cors) return json({ error: 'origin' }, 403);
      const text = await request.text();
      if (text.length > 256) return json({ error: 'size' }, 413, cors);
      let payload;
      try {
        payload = JSON.parse(text);
      } catch {
        return json({ error: 'json' }, 400, cors);
      }
      const d = validatePing(payload);
      if (!d) return json({ error: 'invalid' }, 400, cors);
      const day = new Date().toISOString().slice(0, 10);
      await env.DB.prepare(
        'INSERT INTO activity_counts (day, city, version, count) VALUES (?1, ?2, ?3, 1) ON CONFLICT(day, city, version) DO UPDATE SET count = count + 1'
      )
        .bind(day, d.city, d.version)
        .run();
      return json({ ok: true }, 200, cors);
    }

    if (url.pathname === '/visit' && request.method === 'POST') {
      if (!cors) return json({ error: 'origin' }, 403);
      const text = await request.text();
      if (text.length > 256) return json({ error: 'size' }, 413, cors);
      let payload;
      try {
        payload = JSON.parse(text);
      } catch {
        return json({ error: 'json' }, 400, cors);
      }
      const d = validateVisit(payload);
      if (!d) return json({ error: 'invalid' }, 400, cors);
      if (isBotRequest(request)) return json({ ok: true, ignored: true }, 200, cors);
      const day = new Date().toISOString().slice(0, 10);
      await env.DB.prepare(
        'INSERT INTO page_views (day, page, city, count) VALUES (?1, ?2, ?3, 1) ON CONFLICT(day, page) DO UPDATE SET count = count + 1'
      )
        .bind(day, d.page, d.city)
        .run();
      return json({ ok: true }, 200, cors);
    }

    if (url.pathname === '/visits' && request.method === 'GET') {
      const auth = request.headers.get('Authorization') || '';
      if (!env.ADMIN_TOKEN || auth !== 'Bearer ' + env.ADMIN_TOKEN) return json({ error: 'unauthorized' }, 401);
      const city = url.searchParams.get('city');
      const validCity = city && (CITIES.has(city) || city === 'hub' || city === 'privacy');
      const stmt = validCity
        ? env.DB.prepare('SELECT day, page, city, count FROM page_views WHERE city = ?1 ORDER BY day DESC, count DESC, page ASC LIMIT 5000').bind(city)
        : env.DB.prepare('SELECT day, page, city, count FROM page_views ORDER BY day DESC, count DESC, page ASC LIMIT 5000');
      const { results } = await stmt.all();
      const byCity = {};
      let total = 0;
      for (const r of results || []) {
        total += r.count;
        byCity[r.city] = (byCity[r.city] || 0) + r.count;
      }
      return json({ total, byCity, rows: results || [] }, 200);
    }

    if (url.pathname === '/activity' && request.method === 'GET') {
      const auth = request.headers.get('Authorization') || '';
      if (!env.ADMIN_TOKEN || auth !== 'Bearer ' + env.ADMIN_TOKEN) return json({ error: 'unauthorized' }, 401);
      const city = url.searchParams.get('city');
      const stmt = city && CITIES.has(city)
        ? env.DB.prepare('SELECT day, city, version, count FROM activity_counts WHERE city = ?1 ORDER BY day DESC, version ASC LIMIT 5000').bind(city)
        : env.DB.prepare('SELECT day, city, version, count FROM activity_counts ORDER BY day DESC, city ASC, version ASC LIMIT 5000');
      const { results } = await stmt.all();
      const byCity = {};
      let total = 0;
      for (const r of results || []) {
        total += r.count;
        byCity[r.city] = (byCity[r.city] || 0) + r.count;
      }
      return json({ total, byCity, rows: results || [] }, 200);
    }

    if (url.pathname === '/stats' && request.method === 'GET') {
      const auth = request.headers.get('Authorization') || '';
      if (!env.ADMIN_TOKEN || auth !== 'Bearer ' + env.ADMIN_TOKEN) return json({ error: 'unauthorized' }, 401);
      const city = url.searchParams.get('city');
      const stmt = city && CITIES.has(city)
        ? env.DB.prepare('SELECT day, city, version, answers, important FROM submissions WHERE city = ?1 LIMIT 50000').bind(city)
        : env.DB.prepare('SELECT day, city, version, answers, important FROM submissions LIMIT 50000');
      const { results } = await stmt.all();
      return json(aggregate(results || []), 200);
    }

    return json({ error: 'not found' }, 404, cors || {});
  },
};
