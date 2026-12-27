const fs = require('fs'), path = require('path');
const DATA = process.argv[2] || __dirname, TOKEN = process.argv[3] || '';
process.env.DATA_DIR = DATA;
if (!globalThis.crypto) globalThis.crypto = require('crypto').webcrypto;
const express = require('express'), { WebSocketServer } = require('ws'), pino = require('pino');
let B;
const store = require('./store');
const QRCode = require('qrcode');
let qrImage = '';
const MEDIA = process.argv[4] || path.join(DATA, 'media');
fs.mkdirSync(path.join(MEDIA, 'avatars'), { recursive: true });
const SET = path.join(DATA, 'settings.json');
let settings = { auto: true };
try { settings = JSON.parse(fs.readFileSync(SET, 'utf8')); } catch {}
const https = require('https'), tried = new Set();
const safe = (x) => x.replace(/[^\w-]/g, '');

let sock, timer, state = 'connecting', lastError = '', onReady = null;
const AUTH = path.join(DATA, 'auth');
const authed = (req) => !TOKEN || (req.headers.cookie || '').includes('t=' + TOKEN);
const app = express();
app.use((req, res, next) => {
  if (TOKEN && req.query.t === TOKEN) { res.setHeader('Set-Cookie', `t=${TOKEN}; HttpOnly; SameSite=Strict`); return next(); }
  authed(req) ? next() : res.sendStatus(403);
});
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/media', express.static(MEDIA));
app.get('/api/status', (q, r) => r.json({ state, registered: !!sock?.authState.creds.account, qr: qrImage, error: lastError }));
app.post('/api/link', async (q, r) => {
  try {
    let phone = String(q.body.phone || '').replace(/\D/g, '').replace(/^00/, '');
    if (q.body.mode === 'code' && phone.length < 10) throw new Error('Numarayı ülke koduyla yaz');
    if (sock?.authState.creds.account) throw new Error('Zaten bağlı');
    const ready = new Promise((ok, fail) => { onReady = ok; setTimeout(() => fail(new Error(lastError || 'WhatsApp sunucusuna ulaşılamadı')), 20000); });
    ready.catch(() => {});
    clearTimeout(timer);
    sock?.ev.removeAllListeners();
    sock?.end(undefined);
    qrImage = '';
    fs.rmSync(AUTH, { recursive: true, force: true });
    await start();
    await ready;
    r.json({ code: q.body.mode === 'code' ? await sock.requestPairingCode(phone) : null });
  } catch (e) { r.status(500).json({ error: e.message }); }
});
app.post('/api/reconnect', (q, r) => { if (state === 'closed') start(); r.end(); });
const clean = ({ raw, ...m }) => ({ ...m, more: !!raw && !m.mediaPath });
const title = (jid) => { const c = store.db().chats[jid] || {}; return c.saved || c.name || c.phone || jid.split('@')[0]; };
app.get('/api/chats', (q, r) => {
  const last = {};
  for (const m of store.all()) if (m.chatJid !== 'status@broadcast' && !(last[m.chatJid]?.timestamp > m.timestamp)) last[m.chatJid] = m;
  for (const jid in last) if (jid.endsWith('@g.us') && !store.db().chats[jid]?.name && state === 'open' && !tried.has(jid)) {
    tried.add(jid); sock.groupMetadata(jid).then((g) => store.chat(jid, { name: g.subject })).catch(() => {});
  }
  r.json(Object.values(last).sort((a, b) => b.timestamp - a.timestamp).map((m) => ({ jid: m.chatJid, name: title(m.chatJid), last: clean(m) })));
});
const list = (jid) => store.all().filter((m) => m.chatJid === jid).sort((a, b) => a.timestamp - b.timestamp).map(clean);
const EXP = 24 * 3600e3;
app.get('/api/chats/:jid/messages', (q, r) => r.json(list(q.params.jid)));
app.get('/api/statuses', (q, r) => {
  const items = list('status@broadcast').reverse().map((m) => ({
    ...m, sender: m.author ? title(m.author) : m.sender,
    expired: !m.deleted && Date.now() - m.timestamp > EXP,
    viewers: (m.viewers || []).map((v) => title(v)),
  }));
  r.json(items);
});
app.post('/api/statuses/:id/download-all', async (q, r) => {
  const items = store.all().filter((m) => m.chatJid === 'status@broadcast' && m.author === q.params.id);
  for (const m of items) try { await fetchMedia(m); } catch {}
  r.json({ count: items.length });
});
app.post('/api/fetch/:id', async (q, r) => {
  try { await fetchMedia(store.get(q.params.id)); r.json({}); } catch (e) { r.status(500).json({ error: 'İndirilemedi: ' + e.message }); }
});
app.get('/api/avatar/:jid', async (q, r) => {
  const jid = q.params.jid, file = path.join(MEDIA, 'avatars', safe(jid) + '.jpg');
  if (!fs.existsSync(file) && state === 'open' && !tried.has(file)) {
    tried.add(file);
    try {
      const url = await sock.profilePictureUrl(jid, 'image');
      await new Promise((ok, no) => https.get(url, (res) => {
        if (res.statusCode !== 200) return no(new Error('foto yok'));
        const parts = []; res.on('data', (d) => parts.push(d)); res.on('end', () => { fs.writeFileSync(file, Buffer.concat(parts)); ok(); });
      }).on('error', no));
    } catch {}
  }
  fs.existsSync(file) ? r.sendFile(file) : r.sendStatus(404);
});
const PDFDocument = require('pdfkit');
function escapeHtml(t) { return String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }
app.get('/api/chats/:jid/export.html', (q, r) => {
  const jid = decodeURIComponent(q.params.jid), name = title(jid);
  const rows = list(jid).map((m) => {
    const who = m.fromMe ? 'Ben' : (m.sender || name);
    const img = m.mediaPath && m.type === 'image' ? `<br><img src="cid:${path.basename(m.mediaPath)}">` : '';
    return `<div class="m ${m.fromMe ? 'me' : ''}"><b>${escapeHtml(who)}</b> <span class="t">${new Date(m.timestamp).toLocaleString('tr-TR')}</span>${m.deleted ? ' 🗑️' : ''}<div>${escapeHtml(m.text || m.fileName || '(' + m.type + ')')}${img}</div></div>`;
  }).join('\n');
  r.set('Content-Type', 'text/html; charset=utf-8').send(`<!doctype html><meta charset=utf-8><title>${escapeHtml(name)}</title>
<style>body{font-family:sans-serif;background:#0b0f1f;color:#e8ecff;padding:16px}.m{max-width:80%;margin:6px 0;padding:8px 12px;border-radius:12px;background:#151d45}.m.me{margin-left:auto;background:#2a2f86}.t{opacity:.6;font-size:11px}img{max-width:100%;border-radius:8px;margin-top:6px}</style>
<h2>${escapeHtml(name)}</h2>${rows}`);
});
app.get('/api/chats/:jid/export.pdf', (q, r) => {
  const jid = decodeURIComponent(q.params.jid), name = title(jid);
  const doc = new PDFDocument({ margin: 36 });
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  doc.on('end', () => r.set('Content-Type', 'application/pdf').send(Buffer.concat(chunks)));
  doc.fontSize(16).text(name, { underline: true }).moveDown();
  for (const m of list(jid)) {
    const who = m.fromMe ? 'Ben' : (m.sender || name);
    const when = new Date(m.timestamp).toLocaleString('tr-TR');
    doc.fontSize(9).fillColor('#888').text(`${who} · ${when}${m.deleted ? ' · silindi' : ''}`);
    doc.fontSize(11).fillColor('#000').text(m.text || m.fileName || `(${m.type})`).moveDown(0.5);
  }
  doc.end();
});
app.get('/api/search', (q, r) => {
  const needle = String(q.query.q || '').toLocaleLowerCase('tr');
  if (needle.length < 2) return r.json([]);
  const hits = store.all().filter((m) => m.chatJid !== 'status@broadcast' && (m.text || '').toLocaleLowerCase('tr').includes(needle));
  hits.sort((a, b) => b.timestamp - a.timestamp);
  r.json(hits.slice(0, 100).map((m) => ({ ...clean(m), chatName: title(m.chatJid) })));
});
app.get('/api/storage', (q, r) => {
  const files = fs.readdirSync(MEDIA, { withFileTypes: true }).filter((f) => f.isFile());
  const size = files.reduce((t, f) => t + fs.statSync(path.join(MEDIA, f.name)).size, 0);
  r.json({ bytes: size, files: files.length });
});
app.post('/api/storage/clear-old', (q, r) => {
  const days = Number(q.body.days) || 30, cutoff = Date.now() - days * 86400e3;
  let removed = 0;
  for (const m of store.all()) if (m.mediaPath && m.timestamp < cutoff) {
    fs.rmSync(path.join(MEDIA, path.basename(m.mediaPath)), { force: true });
    m.mediaPath = null; removed++;
  }
  store.save();
  r.json({ removed });
});
app.get('/api/chats/:jid/export', (q, r) => {
  const jid = decodeURIComponent(q.params.jid);
  const lines = list(jid).map((m) => `[${new Date(m.timestamp).toLocaleString('tr-TR')}] ${m.fromMe ? 'Ben' : (m.sender || title(jid))}: ${m.text || m.fileName || ('(' + m.type + ')')}${m.deleted ? ' [silindi]' : ''}`);
  r.set('Content-Type', 'text/plain; charset=utf-8').send(lines.join('\n'));
});
app.get('/api/settings', (q, r) => r.json(settings));
app.post('/api/settings', (q, r) => { settings = { auto: !!q.body.auto }; fs.writeFileSync(SET, JSON.stringify(settings)); r.json(settings); });
app.get('/api/notifications', (q, r) => {
  let lines = [];
  try { lines = fs.readFileSync(path.join(DATA, 'notifications.jsonl'), 'utf8').trim().split('\n'); } catch {}
  r.json(lines.slice(-500).reverse().flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }));
});

const server = app.listen(3000, '127.0.0.1', () => console.log('http://localhost:3000'));
const wss = new WebSocketServer({ server, verifyClient: ({ req }) => authed(req) });
const broadcast = (e) => wss.clients.forEach((c) => c.readyState === 1 && c.send(JSON.stringify(e)));

const KINDS = ['image', 'video', 'audio', 'sticker', 'document'];
const textOf = (c) => c?.conversation || c?.extendedTextMessage?.text || c?.imageMessage?.caption || c?.videoMessage?.caption || c?.documentMessage?.caption || '';

function isViewOnce(message) {
  if (!message) return false;
  for (const key of ['viewOnceMessage','viewOnceMessageV2','viewOnceMessageV2Extension']) {
    if (message[key]) return true;
  }
  if (Object.values(message).some(v => v && typeof v === 'object' && v.viewOnce === true)) return true;
  for (const key of ['ephemeralMessage','documentWithCaptionMessage','deviceSentMessage']) {
    if (isViewOnce(message[key]?.message)) return true;
  }
  return false;
}

function unwrapViewOnce(message) {
  if (!message) return null;
  for (const key of ['viewOnceMessage','viewOnceMessageV2','viewOnceMessageV2Extension']) {
    if (message[key]?.message) return message[key].message;
  }
  for (const key of ['ephemeralMessage','documentWithCaptionMessage','deviceSentMessage']) {
    if (message[key]?.message) {
      const inner = unwrapViewOnce(message[key].message);
      if (inner) return inner;
    }
  }
  return null;
}

function parse(m) {
  let raw = m.message;
  let viewOnce = false;

  if (isViewOnce(raw)) {
    const inner = unwrapViewOnce(raw);
    if (!inner) return null;
    raw = inner;
    viewOnce = true;
  }

  const c = B.normalizeMessageContent(raw), jid = m.key.remoteJid;
  if (!c || c.protocolMessage || !jid) return null;
  const type = KINDS.find((t) => c[t + 'Message']) || 'text', text = textOf(c);
  if (type === 'text' && !text) return null;
  const pn = m.key.remoteJidAlt || m.key.senderPn;
  if (!jid.endsWith('@g.us') && jid !== 'status@broadcast')
    store.chat(jid, { name: !m.key.fromMe && m.pushName, phone: pn?.endsWith('@s.whatsapp.net') && '+' + pn.split(/[@:]/)[0] });
  const ext = c.extendedTextMessage || {};
  const msg = { id: m.key.id, chatJid: jid, fromMe: !!m.key.fromMe, sender: m.pushName || '', author: m.key.participant || '',
    type, text, fileName: c.documentMessage?.fileName || '', mediaPath: null, timestamp: Number(m.messageTimestamp) * 1000,
    viewOnce,
    ...(jid === 'status@broadcast' && (ext.backgroundArgb || ext.font != null) && { bg: ext.backgroundArgb, font: ext.font }) };
  if (type !== 'text') msg.raw = Buffer.from(B.proto.WebMessageInfo.encode(m).finish()).toString('base64');
  return msg;
}

async function fetchMedia(msg) {
  if (!msg?.raw || msg.mediaPath) return;
  let m = B.proto.WebMessageInfo.decode(Buffer.from(msg.raw, 'base64'));

  if (isViewOnce(m.message)) {
    const inner = unwrapViewOnce(m.message);
    if (inner) m = { ...m, message: inner };
  }

  const buf = await B.downloadMediaMessage(m, 'buffer', {}, {
    logger: pino({ level: 'silent' }),
    reuploadRequest: sock.updateMediaMessage
  });
  const ext = { image: 'jpg', video: 'mp4', audio: 'ogg', sticker: 'webp' }[msg.type] || (msg.fileName.split('.').pop() || 'bin');
  const name = safe(msg.id) + '.' + safe(ext);
  fs.writeFileSync(path.join(MEDIA, name), buf);
  msg.mediaPath = '/media/' + name;
  store.save();
}

async function onMessage(m) {
  const p = B.normalizeMessageContent(m.message)?.protocolMessage;
  if (p) {
    const old = store.get(p.key?.id);
    if (!old) return;
    if (p.type === 0) { old.deleted = true; old.deletedAt = Date.now(); }
    if (p.type === 14) {
      const text = textOf(B.normalizeMessageContent(p.editedMessage));
      if (text && text !== old.text) { (old.edits = old.edits || []).push(old.text); old.text = text; }
    }
    return store.save();
  }
  const msg = parse(m);
  if (!msg) return;
  store.put(msg);
  if (settings.auto) await fetchMedia(store.get(msg.id));
}

function importHistory(contacts, messages) {
  for (const c of contacts) for (const id of [c.id, c.lid, c.jid])
    if (id && (c.name || c.notify)) store.chat(id, { saved: c.name, name: c.notify });
  for (const m of messages) { const x = parse(m); if (x) store.put(x); }
}

function prune() {
  for (const m of store.all()) if (m.chatJid === 'status@broadcast' && Date.now() - m.timestamp > 48 * 3600e3) {
    if (m.mediaPath) fs.rmSync(path.join(MEDIA, path.basename(m.mediaPath)), { force: true });
    store.remove(m.id);
  }
}
prune(); setInterval(prune, 3600e3);

async function start() {
  clearTimeout(timer);
  state = 'connecting';
  try {
    B = B || await import('@whiskeysockets/baileys');
    const { state: auth, saveCreds } = await B.useMultiFileAuthState(AUTH);
    const { version } = await (B.fetchLatestWaWebVersion || B.fetchLatestBaileysVersion)();

   // Eşleştirme durumuna göre kimlik seçimi
const getBrowserIdentity = (registered) => {
  if (registered) {
    // Eşleştirme tamamlandı: Android kimliği kullan (tek seferlik medya için)
    return B.Browsers?.android?.('14') || ['indelibleID', 'Android', '14'];
  }
  // Eşleştirme aşaması: Chrome/Safari kimliği kullan (eşleştirme kodunun çalışması için)
  return B.Browsers?.macOS?.('Safari') || ['indelibleID', 'Chrome', '1.0'];
};

sock = (B.makeWASocket || B.default)({
  auth, version,
  logger: pino({ level: 'silent' }),
  browser: getBrowserIdentity(auth.creds.registered),
  getMessage: async (key) => {
    const m = store.get(key.id);
    if (!m?.raw) return undefined;
    return B.proto.WebMessageInfo.decode(Buffer.from(m.raw, 'base64')).message;
  }
});
    sock.ev.on('creds.update', saveCreds);
    sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
      if (qr) QRCode.toDataURL(qr, { margin: 2, width: 280 }).then((u) => (qrImage = u)).catch((e) => (lastError = e.message));
      if (qr && onReady) { onReady(); onReady = null; }
      if (connection === 'open') qrImage = '';
      if (connection === 'open') { state = 'open'; lastError = ''; }
      if (connection === 'close') {
        state = 'closed';
        lastError = lastDisconnect?.error?.message || '';
        const code = lastDisconnect?.error?.output?.statusCode;
        if (code === B.DisconnectReason.loggedOut) fs.rmSync(AUTH, { recursive: true, force: true });
        timer = setTimeout(start, code === B.DisconnectReason.restartRequired ? 0 : 3000);
      }
    });
    sock.ev.on('messaging-history.set', ({ chats = [], contacts = [], messages = [] }) => importHistory([...chats, ...contacts], messages));
    sock.ev.on('contacts.upsert', (l) => importHistory(l, []));
    sock.ev.on('contacts.update', (l) => importHistory(l, []));
    sock.ev.on('group-participants.update', ({ id, participants, action }) => {
      const verb = { add: 'katıldı', remove: 'çıkarıldı/ayrıldı', promote: 'yönetici yapıldı', demote: 'yöneticilikten alındı' }[action] || action;
      const text = participants.map((p) => title(p)).join(', ') + ' ' + verb;
      store.put({ id: 'sys-' + id + '-' + Date.now(), chatJid: id, fromMe: false, sender: '', author: '',
        type: 'system', text, fileName: '', mediaPath: null, timestamp: Date.now() });
    });
    sock.ev.on('message-receipt.update', (updates) => {
      for (const { key, receipt } of updates) {
        if (key?.remoteJid !== 'status@broadcast' || receipt?.receiptTimestamp == null) continue;
        const m = store.get(key.id);
        if (!m) continue;
        m.viewers = m.viewers || [];
        if (!m.viewers.includes(receipt.userJid)) m.viewers.push(receipt.userJid);
        store.save();
      }
    });
    sock.ev.on('messages.upsert', async ({ messages }) => {
      for (const m of messages) await onMessage(m).catch((e) => (lastError = e.message));
    });
    sock.ev.on('messages.update', async (updates) => {
      for (const { key, update } of updates) {
        if (update?.protocolMessage?.type === 0 || update?.message === null) {
          const old = store.get(update?.protocolMessage?.key?.id || key.id);
          if (old) { old.deleted = true; old.deletedAt = Date.now(); store.save(); }
        }
      }
    });
  } catch (e) { state = 'closed'; lastError = e.message; console.log(e.stack);
    fs.appendFileSync(path.join(DATA, 'log.txt'), 'HATA: ' + e.stack + '\n'); timer = setTimeout(start, 3000); }
}
start();