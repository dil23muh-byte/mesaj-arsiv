const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || '', textContent: text || '' });
const get = async (u) => (await fetch(u)).json();
let screen = 'home', chat = null, status = {};

document.querySelectorAll('.app img').forEach((img) => {
  img.onerror = () => img.replaceWith(el('span', '', img.dataset.alt));
  img.src = img.getAttribute('src');
});

function show(name, title) {
  screen = name;
  ['home', 'link', 'list', 'chat'].forEach((s) => ($(s).hidden = s !== name));
  $('back').hidden = name === 'home';
  if (title) $('title').textContent = title; else $('title').innerHTML = 'indelible<b>ID</b>';
  scrollTo(0, 0);
}
window.goBack = () => {
  if (screen === 'home') return false;
  if (screen === 'chat') openList(); else show('home');
  return true;
};
$('back').onclick = goBack;

const label = (m) => m.text || { image: '📷 Fotoğraf', video: '🎥 Video', audio: '🎵 Ses', sticker: 'Çıkartma' }[m.type] || '';
function row(title, sub, onclick) {
  const r = el('div', 'row'), box = el('div');
  box.append(el('b', '', title), el('small', '', sub));
  r.append(el('i', '', [...title][0]), box);
  r.onclick = onclick;
  return r;
}
async function openList() {
  chat = null;
  const chats = await get('/api/chats');
  show('list', 'WhatsApp');
  $('list').replaceChildren(...chats.map((c) => {
    const name = c.name || c.jid.split('@')[0];
    return row(name, (c.last.deleted ? '🗑️ ' : '') + label(c.last), () => openChat(c.jid, name));
  }));
  if (!chats.length) $('list').append(el('p', 'hint', 'Sohbetler eşitleniyor, yeni mesajlar burada görünecek.'));
}
async function openChat(jid, name) {
  chat = { jid, name, seen: '' };
  show('chat', name);
  await refreshChat(true);
}
async function refreshChat(first) {
  const msgs = await get('/api/chats/' + encodeURIComponent(chat.jid) + '/messages');
  const sig = JSON.stringify(msgs);
  if (sig === chat.seen) return;
  chat.seen = sig;
  $('chat').replaceChildren(...msgs.slice(-200).map((m) => {
    const b = el('div', 'msg' + (m.fromMe ? ' me' : ''));
    const tag = { image: 'img', sticker: 'img', video: 'video', audio: 'audio' }[m.type];
    if (m.mediaPath && tag) b.append(Object.assign(el(tag), { src: m.mediaPath, controls: true }));
    b.append(el('span', '', m.mediaPath ? m.text : label(m)));
    const time = new Date(m.timestamp).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    b.append(el('time', '', (m.deleted ? '🗑️ ' : '') + time));
    return b;
  }));
  if (first) scrollTo(0, document.body.scrollHeight);
}

$('wa').onclick = () => (status.registered ? openList() : show('link', 'WhatsApp’ı bağla'));
$('notif').onclick = async () => {
  const list = await get('/api/notifications');
  show('list', 'Bildirimler');
  $('list').replaceChildren(...list.map((n) => row(n.title, n.text)));
};
async function link(mode) {
  $('code').textContent = 'Bekle…';
  const res = await fetch('/api/link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode, phone: (mode === 'code' && !$('phone').value.trim().startsWith('+') && !$('phone').value.trim().startsWith('00') ? window.dialCode + $('phone').value.replace(/^0+/, '') : $('phone').value) }) });
  const d = await res.json();
  $('code').textContent = d.error || (d.code ? d.code.replace(/(.{4})/, '$1-') : '');
  $('qr').dataset.on = mode === 'qr' ? '1' : ''; $('qr').hidden = mode !== 'qr';
}
$('byCode').onclick = () => link('code');
$('byQr').onclick = () => link('qr');

async function poll() {
  try {
    status = await get('/api/status');
    $('status').textContent = status.state === 'open' ? '● Bağlı' : '○ Bağlı değil' + (status.error ? ' · ' + status.error : '');
    $('qr').hidden = !($('qr').dataset.on && status.qr);
    if (status.qr) $('qr').src = status.qr;
    if (screen === 'link' && status.state === 'open' && status.registered) await openList();
    else if (screen === 'chat') await refreshChat();
  } catch(e) { $('status').textContent='Bağlantı bekleniyor'; } finally { setTimeout(poll, 2000); }
}
poll();
