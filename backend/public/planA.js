// Plan A: app.js islevlerini genisletir, mevcut tasarim siniflarini kullanir
const nat = window.Native;
const labelOf = (m) => m.text || m.fileName || { image: '📷 Fotoğraf', video: '🎥 Video', audio: '🎵 Ses', sticker: 'Çıkartma', document: '📄 Belge' }[m.type] || '';
const avatar = (jid) => '/api/avatar/' + encodeURIComponent(jid);
const note = (t) => ($('status').textContent = t);
const saveFile = (p) => note(nat.save(p.replace('/media/', ''), p.split('/').pop()));
const head = el('img'); head.id = 'head'; $('title').before(head);
const sheet = el('div'); sheet.id = 'menu'; sheet.hidden = true; document.body.append(sheet);

function menu(items) {
  sheet.replaceChildren(...[...items, ['Kapat', () => {}]].map(([name, fn]) =>
    Object.assign(el('button', '', name), { onclick: () => { sheet.hidden = true; fn(); } })));
  sheet.hidden = false;
}
const baseShow = show;
show = (name, title) => { baseShow(name, title); head.hidden = true; sheet.hidden = true; };
head.hidden = true;
window.goBack = () => {
  if (screen === 'home') return false;
  if (screen === 'chat' && chat) openList(); else show('home');
  return true;
};
$('back').onclick = () => window.goBack();

row = (name, sub, onclick, jid) => {
  const r = el('div', 'row'), box = el('div'), icon = el('i', '', [...(name || '?')][0]);
  box.append(el('b', '', name), el('small', '', sub));
  if (jid) { const img = el('img'); img.onload = () => icon.replaceChildren(img); img.src = avatar(jid); }
  r.append(icon, box);
  r.onclick = onclick;
  return r;
};
openList = async () => {
  chat = null;
  const chats = await get('/api/chats');
  show('list', 'WhatsApp');
  $('list').replaceChildren(...chats.map((c) => row(c.name, (c.last.deleted ? '🗑️ ' : '') + labelOf(c.last), () => openChat(c.jid, c.name), c.jid)));
  if (!chats.length) $('list').append(el('p', 'hint', 'Sohbetler eşitleniyor, yeni mesajlar burada görünecek.'));
};
function bubble(m, who) {
  const b = el('div', 'msg' + (m.fromMe ? ' me' : ''));
  if (who) b.append(el('span', 'who', who));
  const tag = { image: 'img', sticker: 'img', video: 'video', audio: 'audio' }[m.type];
  if (m.mediaPath && tag) b.append(Object.assign(el(tag), { src: m.mediaPath, controls: true }));
  (m.edits || []).forEach((old) => b.append(el('span', 'old', old)));
  b.append(el('span', '', m.mediaPath && m.type !== 'document' ? m.text : labelOf(m)));
  if (m.more) b.append(Object.assign(el('button', '', '⬇ İndir'), { onclick: async () => {
    const d = await (await fetch('/api/fetch/' + encodeURIComponent(m.id), { method: 'POST' })).json();
    if (d.error) note(d.error); else if (chat) refreshChat(); else openStatus();
  } }));
  const time = new Date(m.timestamp).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  b.append(el('time', '', (m.deleted ? '🗑️ ' : '') + (m.edits ? 'düzenlendi ' : '') + time));
  b.oncontextmenu = (e) => {
    e.preventDefault();
    menu([...(m.mediaPath ? [['İndir', () => saveFile(m.mediaPath)]] : []), ...(m.text ? [['Kopyala', () => nat.copy(m.text)]] : [])]);
  };
  return b;
}
openChat = async (jid, name) => {
  chat = { jid, name, seen: '' };
  show('chat', name);
  head.onload = () => (head.hidden = chat?.jid !== jid);
  head.onclick = () => menu([['Profil fotoğrafını indir', () => saveFile('avatars/' + jid.replace(/[^\w-]/g, '') + '.jpg')]]);
  head.src = avatar(jid);
  await refreshChat(true);
};
refreshChat = async (first) => {
  if (!chat) return;
  const jid = chat.jid, msgs = await get('/api/chats/' + encodeURIComponent(jid) + '/messages');
  const sig = JSON.stringify(msgs);
  if (chat?.jid !== jid || sig === chat.seen) return;
  chat.seen = sig;
  $('chat').replaceChildren(...msgs.slice(-200).map((m) => bubble(m, jid.endsWith('@g.us') && !m.fromMe ? m.sender : '')));
  if (first) scrollTo(0, document.body.scrollHeight);
};
async function openStatus() {
  chat = null;
  const items = await get('/api/statuses');
  show('chat', 'Durumlar');
  $('chat').replaceChildren(...items.map((m) => bubble(m, m.fromMe ? 'Ben' : m.sender)));
  if (!items.length) $('chat').append(el('p', 'hint', 'Henüz durum yok.'));
}
async function openSettings() {
  chat = null;
  const s = await get('/api/settings');
  show('list', 'Ayarlar');
  const auto = Object.assign(el('input'), { type: 'checkbox', checked: s.auto });
  auto.style.width = 'auto';
  auto.onchange = () => fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ auto: auto.checked }) });
  const theme = el('select');
  [['', 'Gece'], ['black', 'Siyah'], ['light', 'Açık']].forEach(([v, t]) => theme.add(new Option(t, v)));
  theme.value = localStorage.getItem('theme') || '';
  theme.onchange = () => localStorage.setItem('theme', (document.documentElement.dataset.theme = theme.value));
  const a = el('label', 'setting', 'Medyayı otomatik indir'), t = el('label', 'setting', 'Tema');
  a.prepend(auto); t.append(theme);
  $('list').replaceChildren(a, el('p', 'hint', 'Kapalıyken, silinen medya sonradan indirilemeyebilir.'), t);
}
document.documentElement.dataset.theme = localStorage.getItem('theme') || '';
const quick = document.querySelector('.quick');
quick.append(Object.assign(el('button', '', '◎ Durumlar'), { onclick: openStatus }), Object.assign(el('button', '', '⚙ Ayarlar'), { onclick: openSettings }));
if (nat) document.querySelector('footer').textContent = 'indelibleID · ' + nat.version();
