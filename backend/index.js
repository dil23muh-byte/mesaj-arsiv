const fs = require('fs'), path = require('path');
const DATA = process.argv[2] || __dirname, TOKEN = process.argv[3] || '';
process.env.DATA_DIR = DATA;
if (!globalThis.crypto) globalThis.crypto = require('crypto').webcrypto;
const express = require('express'), { WebSocketServer } = require('ws'), pino = require('pino');
let B; // Baileys ESM: import() ile yuklenir
const store = require('./store');
const QRCode = require('qrcode');
let qrImage = '';
const MEDIA = path.join(DATA, 'media');
fs.mkdirSync(MEDIA, { recursive: true });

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
    if (/^0?5\d{9}$/.test(phone)) phone = '90' + phone.replace(/^0/, '');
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
app.get('/api/chats', (q, r) => r.json(store.getChats()));
app.get('/api/chats/:jid/messages', (q, r) => r.json(store.getMessagesForChat(q.params.jid)));
app.get('/api/notifications', (q, r) => {
  let lines = [];
  try { lines = fs.readFileSync(path.join(DATA, 'notifications.jsonl'), 'utf8').trim().split('\n'); } catch {}
  r.json(lines.slice(-500).reverse().flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }));
});

const server = app.listen(3000, '127.0.0.1', () => console.log('http://localhost:3000'));
const wss = new WebSocketServer({ server, verifyClient: ({ req }) => authed(req) });
const broadcast = (e) => wss.clients.forEach((c) => c.readyState === 1 && c.send(JSON.stringify(e)));

function parse(m) {
  const content = B.normalizeMessageContent(m.message);
  if (!content || content.protocolMessage) return null;
  const type = ['image', 'video', 'audio', 'sticker'].find((t) => content[t + 'Message']) || 'text';
  const text = content.conversation || content.extendedTextMessage?.text ||
    content.imageMessage?.caption || content.videoMessage?.caption || '';
  const jid = m.key.remoteJid;
  if ((type === 'text' && !text) || !jid || jid === 'status@broadcast') return null;
  return { id: m.key.id, chatJid: jid, fromMe: !!m.key.fromMe, sender: m.pushName || jid,
    type, text, mediaPath: null, timestamp: Number(m.messageTimestamp) * 1000 };
}

async function onMessage(m) {
  const content = B.normalizeMessageContent(m.message);
  if (!content) return;
  const p = content.protocolMessage;
  if (p) {
    if (p.type === 0) { const u = store.markDeleted(p.key?.id); if (u) broadcast({ type: 'deleted', message: u }); }
    return;
  }
  const saved = parse(m);
  if (!saved) return;
  const { type, chatJid: jid } = saved;
  store.upsertChat(jid, !m.key.fromMe && !jid.endsWith('@g.us') ? m.pushName : undefined);
  store.saveMessage(saved); // once metin, sonra medya: silme arada gelirse kayit hazir olsun
  if (type !== 'text') {
    try {
      const buf = await B.downloadMediaMessage(m, 'buffer', {});
      const name = m.key.id.replace(/\W/g, '') + { image: '.jpg', video: '.mp4', audio: '.ogg', sticker: '.webp' }[type];
      fs.writeFileSync(path.join(MEDIA, name), buf);
      store.setMedia(saved.id, '/media/' + name);
    } catch (e) { lastError = 'Medya indirilemedi: ' + e.message; }
  }
  broadcast({ type: 'new', message: store.getMessage(saved.id) });
}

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
    sock.ev.on('messaging-history.set', ({ chats = [], contacts = [], messages = [] }) => {
      store.importHistory([...contacts, ...chats], messages.flatMap((m) => parse(m) || []));
    });
    sock.ev.on('contacts.upsert', (list) => store.importHistory(list, []));
    sock.ev.on('messages.upsert', async ({ messages }) => {
      for (const m of messages) await onMessage(m).catch((e) => (lastError = e.message));
    });
  } catch (e) { state = 'closed'; lastError = e.message; console.log(e.stack);
    fs.appendFileSync(path.join(DATA, 'log.txt'), 'HATA: ' + e.stack + '\n'); timer = setTimeout(start, 3000); }
}
start();
