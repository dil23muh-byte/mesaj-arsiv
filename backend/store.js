const fs = require('fs'), path = require('path');
const FILE = path.join(process.env.DATA_DIR || __dirname, 'db.json');
let db = { chats: {}, messages: {} }, t;
try { db = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch {}
const save = () => { clearTimeout(t); t = setTimeout(() => { fs.writeFileSync(FILE + '.tmp', JSON.stringify(db)); fs.renameSync(FILE + '.tmp', FILE); }, 300); };
const chat = (jid, info = {}) => {
  const c = (db.chats[jid] = db.chats[jid] || { jid });
  for (const [k, v] of Object.entries(info)) if (v) c[k] = v;
  save(); return c;
};
const put = (m) => {
  const old = db.messages[m.id];
  // Eski kayit varsa birlestir: eski alanlar korunur, yeni alanlar eklenir/ezilir
  db.messages[m.id] = old ? { ...old, ...m } : { ...m };
  chat(m.chatJid);
  save();
};
const get = (id) => db.messages[id];
const all = () => Object.values(db.messages);
const remove = (id) => { delete db.messages[id]; save(); };
module.exports = { db: () => db, chat, put, get, all, remove, save };