// store.js
// Mesajlari ve medya referanslarini diskte (db.json) saklayan basit depo.
// Bir mesaj "Herkese Sil" ile silinse bile buradaki kayit SILINMEZ,
// sadece deleted=true ve deletedAt alanlari eklenir.

const low = require('lowdb');
const FileSync = require('lowdb/adapters/FileSync');
const path = require('path');

const adapter = new FileSync(path.join(process.env.DATA_DIR || __dirname, 'db.json'));
const db = low(adapter);

db.defaults({ chats: {}, messages: {} }).write();

function upsertChat(jid, name) {
  const chats = db.get('chats').value();
  if (!chats[jid] || (name && chats[jid].name !== name)) {
    db.set(`chats.${jid}`, { jid, name: name || chats[jid]?.name || jid }).write();
  }
}

function saveMessage(msg) {
  // msg: { id, chatJid, fromMe, sender, type: 'text'|'image'|'video'|..., text, mediaPath, timestamp }
  db.set(`messages.${msg.id}`, {
    ...msg,
    deleted: false,
    deletedAt: null,
    ...(db.get(`messages.${msg.id}`).value()?.deleted && { deleted: true, deletedAt: Date.now() }),
  }).write();
}

function markDeleted(messageId) {
  const existing = db.get(`messages.${messageId}`).value();
  if (!existing) return null; // mesaji hic yakalamadiysak elimizde bir sey yok
  db.set(`messages.${messageId}.deleted`, true)
    .set(`messages.${messageId}.deletedAt`, Date.now())
    .write();
  return db.get(`messages.${messageId}`).value();
}

function importHistory(chats, messages) {
  const state = db.getState();
  for (const c of chats) {
    const name = c.name || c.notify;
    if (c.id && (name || !state.chats[c.id])) state.chats[c.id] = { jid: c.id, name: name || state.chats[c.id]?.name };
  }
  for (const m of messages) {
    state.chats[m.chatJid] = state.chats[m.chatJid] || { jid: m.chatJid };
    state.messages[m.id] = state.messages[m.id] || { ...m, deleted: false, deletedAt: null };
  }
  db.write();
}

function getChats() {
  const last = {};
  for (const m of Object.values(db.get('messages').value()))
    if (!last[m.chatJid] || m.timestamp > last[m.chatJid].timestamp) last[m.chatJid] = m;
  return Object.values(db.get('chats').value())
    .filter((c) => last[c.jid])
    .map((c) => ({ ...c, last: last[c.jid] }))
    .sort((a, b) => b.last.timestamp - a.last.timestamp);
}

function getMessagesForChat(jid) {
  const all = Object.values(db.get('messages').value() || {});
  return all
    .filter((m) => m.chatJid === jid)
    .sort((a, b) => a.timestamp - b.timestamp);
}

const getMessage = (id) => db.get(`messages.${id}`).value();
const setMedia = (id, p) => db.set(`messages.${id}.mediaPath`, p).write();

module.exports = { importHistory, getMessage, setMedia, upsertChat, saveMessage, markDeleted, getChats, getMessagesForChat };
