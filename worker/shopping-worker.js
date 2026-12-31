/* 大家的購物清單 — 全家共用同步（獨立 Worker，不必動 arcar）
 *
 * KV 綁定：變數名稱 BLESSING_KV，選「齊聲祝福」用的同一個命名空間。
 * 這裡只讀寫 shop: 開頭的 key，不會碰到齊聲祝福（a: c: t: p:）和阿公說故事（sm: sa: voice:）的資料。
 *
 * GET  /          狀態檢查
 * POST /new       建立共用清單 → { id }
 * GET  /l/:id     讀取 → { items, del }
 * POST /l/:id     送上自己的清單，合併後回傳 → { items, del }
 * 同一樣東西以較晚修改的為準；刪除記號保留 60 天。
 */
const ORIGINS = ['https://kftseng2oo1.github.io'];
const MAX_BODY = 300000, MAX_ITEMS = 1000, KEEP = 60 * 86400000;

function reply(data, status, origin) {
  const h = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Vary': 'Origin' };
  if (origin) h['Access-Control-Allow-Origin'] = origin;
  return new Response(JSON.stringify(data), { status: status || 200, headers: h });
}
function newId() {
  const a = 'abcdefghjkmnpqrstuvwxyz23456789', b = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(b, x => a[x % a.length]).join('');
}
function clean(d) {
  const now = Date.now(), r = { items: [], del: {} };
  const time = t => Math.min(Math.max(0, +t || 0), now + 300000);
  (Array.isArray(d && d.items) ? d.items : []).slice(0, MAX_ITEMS).forEach(x => {
    if (!x || !/^\w{4,24}$/.test(x.id) || !x.n || !x.p) return;
    r.items.push({ id: x.id, p: String(x.p).slice(0, 12), n: String(x.n).slice(0, 80), q: String(x.q || '').slice(0, 30), d: x.d ? 1 : 0, u: time(x.u) });
  });
  Object.keys((d && d.del) || {}).slice(0, 3000).forEach(k => {
    const t = time(d.del[k]);
    if (/^\w{4,24}$/.test(k) && t > now - KEEP) r.del[k] = t;
  });
  return r;
}
function merge(a, b) {
  const m = new Map(), del = Object.assign({}, a.del);
  Object.keys(b.del).forEach(k => { if (!(del[k] >= b.del[k])) del[k] = b.del[k]; });
  a.items.concat(b.items).forEach(x => { const y = m.get(x.id); if (!y || x.u > y.u) m.set(x.id, x); });
  const items = Array.from(m.values()).filter(x => !(del[x.id] >= x.u));
  items.forEach(x => { delete del[x.id]; });
  return { items: items.slice(0, MAX_ITEMS), del };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '', path = new URL(request.url).pathname;
    if (origin && ORIGINS.indexOf(origin) < 0) return reply({ error: '不允許的來源' }, 403);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: {
      'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', 'Vary': 'Origin' } });
    const kv = env.BLESSING_KV;
    if (path === '/') return reply({ status: 'ok', worker: 'shopping', version: '1.0', kv: !!kv }, 200, origin);
    if (!origin) return reply({ error: '請從 App 使用' }, 403);
    if (!kv) return reply({ error: 'BLESSING_KV 尚未綁定' }, 500, origin);
    try {
      if (path === '/new' && request.method === 'POST') {
        const id = newId();
        await kv.put('shop:' + id, JSON.stringify({ items: [], del: {} }));
        return reply({ id }, 200, origin);
      }
      const m = /^\/l\/([a-z0-9]{24})$/.exec(path);
      if (!m) return reply({ error: 'Not Found' }, 404, origin);
      const key = 'shop:' + m[1], raw = await kv.get(key);
      if (request.method === 'GET') return raw ? reply(JSON.parse(raw), 200, origin) : reply({ error: '找不到這份清單' }, 404, origin);
      if (request.method !== 'POST') return reply({ error: 'Method Not Allowed' }, 405, origin);
      const body = await request.text();
      if (body.length > MAX_BODY) return reply({ error: '清單太大' }, 413, origin);
      let d; try { d = JSON.parse(body); } catch (e) { return reply({ error: '格式錯誤' }, 400, origin); }
      // 剛建立的清單，KV 可能要一分鐘才會到各地，所以讀不到時請 App 稍後再試
      if (!raw) return reply({ error: '找不到這份清單' }, 404, origin);
      const out = merge(clean(JSON.parse(raw)), clean(d)), s = JSON.stringify(out);
      if (s !== raw) await kv.put(key, s);
      return reply(out, 200, origin);
    } catch (e) {
      console.log('[shopping]', e && e.message);
      return reply({ error: '雲端忙碌，稍後會再試' }, 503, origin);
    }
  }
};
