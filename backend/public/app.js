const screens = {
  home: document.getElementById('home'),
  chatList: document.getElementById('chatList'),
  chatView: document.getElementById('chatView'),
};
function show(name) {
  Object.values(screens).forEach((s) => s.classList.add('hidden'));
  screens[name].classList.remove('hidden');
}

let currentChatJid = null;

document.querySelectorAll('.app-tile').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (btn.dataset.app === 'whatsapp') loadChats();
  });
});
document.getElementById('backToHome').onclick = () => show('home');
document.getElementById('backToList').onclick = () => show('chatList');

async function loadChats() {
  const res = await fetch('/api/chats');
  const chats = await res.json();
  const ul = document.getElementById('chats');
  ul.innerHTML = '';
  chats.forEach((c) => {
    const li = document.createElement('li');
    li.textContent = c.name || c.jid;
    li.onclick = () => openChat(c.jid, c.name);
    ul.appendChild(li);
  });
  show('chatList');
}

async function openChat(jid, name) {
  currentChatJid = jid;
  document.getElementById('chatTitle').textContent = name || jid;
  const res = await fetch(`/api/chats/${encodeURIComponent(jid)}/messages`);
  const msgs = await res.json();
  renderMessages(msgs);
  show('chatView');
}

function renderMessages(msgs) {
  const ul = document.getElementById('messages');
  ul.innerHTML = '';
  msgs.forEach((m) => ul.appendChild(messageEl(m)));
  ul.scrollTop = ul.scrollHeight;
}

function messageEl(m) {
  const li = document.createElement('li');
  li.className = 'bubble' + (m.fromMe ? ' me' : '') + (m.mediaPath ? ' has-media' : '');
  li.dataset.id = m.id;

  if (m.mediaPath && m.type === 'image') {
    li.innerHTML += `<img src="${m.mediaPath}" />`;
  } else if (m.mediaPath && m.type === 'video') {
    li.innerHTML += `<video src="${m.mediaPath}" controls></video>`;
  }
  if (m.text) {
    const p = document.createElement('div');
    p.textContent = m.text;
    li.appendChild(p);
  }
  const meta = document.createElement('div');
  meta.className = 'meta';
  meta.textContent = new Date(m.timestamp).toLocaleString('tr-TR');
  li.appendChild(meta);

  if (m.deleted) addTrashBadge(li, m.deletedAt);
  return li;
}

function addTrashBadge(li, deletedAt) {
  if (li.querySelector('.deleted-badge')) return;
  const badge = document.createElement('span');
  badge.className = 'deleted-badge';
  badge.textContent = '🗑️';
  badge.title = deletedAt ? `Silindi: ${new Date(deletedAt).toLocaleString('tr-TR')}` : 'Silindi';
  li.appendChild(badge);
}

// Canli guncellemeler (yeni mesaj / silme bildirimi)
const ws = new WebSocket(`ws://${location.host}`);
ws.onmessage = (ev) => {
  const data = JSON.parse(ev.data);
  if (data.type === 'new' && data.message.chatJid === currentChatJid) {
    document.getElementById('messages').appendChild(messageEl(data.message));
  }
  if (data.type === 'deleted' && data.message.chatJid === currentChatJid) {
    const li = document.querySelector(`#messages li[data-id="${data.message.id}"]`);
    if (li) addTrashBadge(li, data.message.deletedAt);
  }
};

const $ = (id) => document.getElementById(id);
$('pair').onclick = async () => {
  const res = await fetch('/api/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: $('phone').value }) });
  const d = await res.json();
  $('code').textContent = d.code || d.error;
};
async function poll() {
  const s = await (await fetch('/api/status')).json();
  $('status').textContent = (s.state === 'open' ? 'Bağlı' : 'Bağlanıyor / bağlı değil') + (s.error ? ' · ' + s.error : '');
  $('phone').hidden = $('pair').hidden = $('code').hidden = s.registered || s.state === 'open';
}
setInterval(poll, 3000); poll();
$('notifBtn').onclick = async () => {
  const list = await (await fetch('/api/notifications')).json();
  currentChatJid = null;
  $('chats').innerHTML = '';
  list.forEach((n) => {
    const li = document.createElement('li');
    li.textContent = `${n.title}: ${n.text} (${new Date(n.time).toLocaleString('tr-TR')})`;
    $('chats').appendChild(li);
  });
  show('chatList');
};
