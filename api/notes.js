const crypto = require('crypto');

const PATH = 'notes.json';

function okPass(given) {
  const real = process.env.NOTE_PASSCODE || '';
  if (!real || typeof given !== 'string') return false;
  const a = crypto.createHash('sha256').update(given).digest();
  const b = crypto.createHash('sha256').update(real).digest();
  return crypto.timingSafeEqual(a, b);
}

async function load() {
  const { get } = await import('@vercel/blob');
  const r = await get(PATH, { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200) return {};
  const text = await new Response(r.stream).text();
  try { return JSON.parse(text) || {}; } catch (e) { return {}; }
}

async function save(notes) {
  const { put } = await import('@vercel/blob');
  await put(PATH, JSON.stringify(notes), {
    access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json'
  });
}

function clean(n) {
  if (!n || typeof n.id !== 'string' || typeof n.body !== 'string' || typeof n.at !== 'number') return null;
  const o = { id: n.id.slice(0, 40), at: n.at, body: n.body.slice(0, 20000), createdAt: Number(n.createdAt) || n.at, updatedAt: Number(n.updatedAt) || Date.now() };
  ['doing', 'bodyState', 'feel', 'place'].forEach((f) => { o[f] = typeof n[f] === 'string' ? n[f].slice(0, 500) : ''; });
  return o;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!okPass(req.headers['x-passcode'])) { res.status(401).json({ error: 'passcode' }); return; }
  try {
    const notes = await load();
    if (req.method === 'GET') { res.status(200).json({ notes }); return; }
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const incoming = Array.isArray(body.notes) ? body.notes : [];
      let changed = false;
      incoming.slice(0, 2000).forEach((raw) => {
        const n = clean(raw);
        if (!n) return;
        const cur = notes[n.id];
        if (!cur || (cur.updatedAt || 0) < n.updatedAt) { notes[n.id] = n; changed = true; }
      });
      if (changed) await save(notes);
      res.status(200).json({ notes });
      return;
    }
    res.status(405).json({ error: 'method' });
  } catch (e) {
    res.status(500).json({ error: 'server' });
  }
};
