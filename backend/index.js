const fs = require('fs'), path = require('path');
const DATA = process.argv[2] || __dirname, TOKEN = process.argv[3] || '';
process.env.DATA_DIR = DATA;
if (!globalThis.crypto) globalThis.crypto = require('crypto').webcrypto;
const express = require('express'), { WebSocketServer } = require('ws'), pino = require('pino');
let B; // Baileys ESM: import() ile yuklenir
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
app.get('/api/chats/:jid/messages', (q, r) => r.json(list(q.params.jid)));
app.get('/api/statuses', (q, r) => r.json(list('status@broadcast').reverse().map((m) => ({ ...m, sender: m.author ? title(m.author) : m.sender }))));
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

// View-once wrappers must not be normalized into ordinary media.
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
function parse(m) {
  if (isViewOnce(m.message)) return null;
  const c = B.normalizeMessageContent(m.message), jid = m.key.remoteJid;
  if (!c || c.protocolMessage || !jid) return null;
  const type = KINDS.find((t) => c[t + 'Message']) || 'text', text = textOf(c);
  if (type === 'text' && !text) return null;
  const pn = m.key.remoteJidAlt || m.key.senderPn;
  if (!jid.endsWith('@g.us') && jid !== 'status@broadcast')
    store.chat(jid, { name: !m.key.fromMe && m.pushName, phone: pn?.endsWith('@s.whatsapp.net') && '+' + pn.split(/[@:]/)[0] });
  const msg = { id: m.key.id, chatJid: jid, fromMe: !!m.key.fromMe, sender: m.pushName || '', author: m.key.participant || '',
    type, text, fileName: c.documentMessage?.fileName || '', mediaPath: null, timestamp: Number(m.messageTimestamp) * 1000 };
  if (type !== 'text') msg.raw = Buffer.from(B.proto.WebMessageInfo.encode(m).finish()).toString('base64');
  return msg;
}

async function fetchMedia(msg) {
  if (!msg?.raw || msg.mediaPath) return;
  const m = B.proto.WebMessageInfo.decode(Buffer.from(msg.raw, 'base64'));
  const buf = await B.downloadMediaMessage(m, 'buffer', {}, { logger: pino({ level: 'silent' }), reuploadRequest: sock.updateMediaMessage });
  const ext = { image: 'jpg', video: 'mp4', audio: 'ogg', sticker: 'webp' }[msg.type] || (msg.fileName.split('.').pop() || 'bin');
  const name = safe(msg.id) + '.' + safe(ext);
  fs.writeFileSync(path.join(MEDIA, name), buf);
  msg.mediaPath = '/media/' + name;
  store.save();
}

async function onMessage(m) {
  if (isViewOnce(m.message)) return;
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

function prune() { // durumlar: 24 saat + 24 saat ek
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
    sock = (B.makeWASocket || B.default)({ auth, version, logger: pino({ level: 'silent' }), browser: B.Browsers.ubuntu('Chrome') });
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
        // 515: eslestirme sonrasi zorunlu yeniden baslatma, beklemeden baglan
        timer = setTimeout(start, code === B.DisconnectReason.restartRequired ? 0 : 3000);
      }
    });
    sock.ev.on('messaging-history.set', ({ chats = [], contacts = [], messages = [] }) => importHistory([...chats, ...contacts], messages));
    sock.ev.on('contacts.upsert', (l) => importHistory(l, []));
    sock.ev.on('contacts.update', (l) => importHistory(l, []));
    sock.ev.on('messages.upsert', async ({ messages }) => {
      for (const m of messages) await onMessage(m).catch((e) => (lastError = e.message));
    });
  } catch (e) { state = 'closed'; lastError = e.message; console.log(e.stack);
    fs.appendFileSync(path.join(DATA, 'log.txt'), 'HATA: ' + e.stack + '\n'); timer = setTimeout(start, 3000); }
}
start();
