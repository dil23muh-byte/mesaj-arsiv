// Plan A: app.js islevlerini genisletir, mevcut tasarim siniflarini kullanir
const nat = window.Native;
const labelOf = (m) => (m.type === 'system' ? m.text : m.text) || m.fileName || { image: '📷 Fotoğraf', video: '🎥 Video', audio: '🎵 Ses', sticker: 'Çıkartma', document: '📄 Belge' }[m.type] || '';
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
  if (m.type === 'system') return el('div', 'daySys', m.text);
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
let statusTab = 'active';
async function openStatus() {
  chat = null;
  show('chat', 'Durumlar');
  const wrap = el('div', 'statusWrap');
  const tabs = el('div', 'statusTabs');
  const tabActive = Object.assign(el('button', statusTab === 'active' ? 'on' : '', '🟢 Aktif'), { onclick: () => { statusTab = 'active'; openStatus(); } });
  const tabExpired = Object.assign(el('button', statusTab === 'expired' ? 'on' : '', '🗑️ Süresi dolan'), { onclick: () => { statusTab = 'expired'; openStatus(); } });
  tabs.append(tabActive, tabExpired);
  const body = el('div', 'statusBody');
  wrap.append(tabs, body);
  $('chat').replaceChildren(wrap);

  const items = (await get('/api/statuses')).filter((m) => (statusTab === 'expired') === (!!m.deleted || !!m.expired));
  if (!items.length) { body.append(el('p', 'hint', statusTab === 'active' ? 'Henüz aktif durum yok.' : 'Süresi dolan/silinen durum yok.')); return; }

  const bySender = {};
  items.forEach((m) => (bySender[m.author || m.sender] = bySender[m.author || m.sender] || []).push(m));
  for (const key in bySender) {
    const list = bySender[key], first = list[0];
    const group = el('div', 'statusGroup');
    const head = el('div', 'statusHead');
    const img = el('img'); img.onerror = () => img.replaceWith(el('span', '', '⭕')); img.src = avatar(first.author || '');
    head.append(img, el('b', '', first.fromMe ? 'Ben' : first.sender));
    if (first.author) head.append(Object.assign(el('button', 'dlAll', '⬇ Tümünü indir'), { onclick: async () => {
      await fetch('/api/statuses/' + encodeURIComponent(first.author) + '/download-all', { method: 'POST' });
      openStatus();
    } }));
    group.append(head);
    list.forEach((m) => {
      const b = statusBubble(m);
      group.append(b);
    });
    body.append(group);
  }
}
function statusBubble(m) {
  const b = el('div', 'msg status' + (m.expired || m.deleted ? ' expired' : ''));
  if (m.type === 'text' && m.bg != null) {
    const rgb = (m.bg >>> 0).toString(16).padStart(8, '0');
    b.style.background = '#' + rgb.slice(2) + rgb.slice(0, 2);
  }
  const tag = { image: 'img', video: 'video' }[m.type];
  if (m.mediaPath && tag) b.append(Object.assign(el(tag), { src: m.mediaPath, controls: m.type === 'video' }));
  b.append(el('span', '', m.mediaPath ? m.text : labelOf(m)));
  if (m.more) b.append(Object.assign(el('button', '', '⬇ İndir'), { onclick: async () => {
    const d = await (await fetch('/api/fetch/' + encodeURIComponent(m.id), { method: 'POST' })).json();
    if (d.error) note(d.error); else openStatus();
  } }));
  const time = new Date(m.timestamp).toLocaleString('tr-TR', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' });
  const foot = el('div', 'statusFoot');
  foot.append(el('time', '', ((m.expired || m.deleted) ? '🗑️ ' : '') + time));
  if (m.mediaPath) foot.append(Object.assign(el('button', '', '⬇'), { onclick: () => saveFile(m.mediaPath) }));
  b.append(foot);
  if ((m.viewers || []).length) {
    const v = el('div', 'viewers', '👁 ' + m.viewers.slice(0, 6).join(', ') + (m.viewers.length > 6 ? ' +' + (m.viewers.length - 6) : ''));
    b.append(v);
  }
  return b;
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

  const stats = await get('/api/storage');
  const mb = (stats.bytes / 1024 / 1024).toFixed(1);
  const clearBtn = Object.assign(el('button', '', '30 günden eski medyayı temizle'), { onclick: async () => {
    const d = await (await fetch('/api/storage/clear-old', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ days: 30 }) })).json();
    note(d.removed + ' dosya silindi'); openSettings();
  } });

  const lockOn = nat && nat.hasPin && nat.hasPin();
  const lockBtn = Object.assign(el('button', '', lockOn ? 'Kilidi kaldır' : 'Uygulama kilidi koy (PIN)'), {
    onclick: () => {
      if (!nat) return;
      if (lockOn) { if (nat.clearPin()) openSettings(); return; }
      const pin = prompt('4 haneli PIN belirle:');
      if (pin && /^\d{4}$/.test(pin)) { nat.setPin(pin); openSettings(); }
      else if (pin) note('PIN 4 haneli rakam olmalı');
    },
  });
  const lockRow = el('div', 'setting'); lockRow.append(lockBtn);

  const bioRow = el('div', 'setting');
  if (lockOn && nat && nat.biometricAvailable && nat.biometricAvailable()) {
    const bio = Object.assign(el('input'), { type: 'checkbox', checked: nat.getBiometric() });
    bio.style.width = 'auto';
    bio.onchange = () => nat.setBiometric(bio.checked);
    const l = el('label', 'setting', 'Parmak izi / yüz ile aç'); l.prepend(bio);
    bioRow.append(l);
  }

  const autoLockRow = el('label', 'setting', 'Otomatik kilit');
  const autoLockSel = el('select');
  [[0, 'Hemen'], [60, '1 dakika sonra'], [300, '5 dakika sonra'], [900, '15 dakika sonra']]
    .forEach(([v, t]) => autoLockSel.add(new Option(t, v)));
  if (nat) { autoLockSel.value = nat.getLockAfter(); autoLockSel.onchange = () => nat.setLockAfter(Number(autoLockSel.value)); }
  autoLockRow.append(autoLockSel);

  const shotRow = el('label', 'setting', 'Ekran görüntüsünü engelle');
  const shot = Object.assign(el('input'), { type: 'checkbox', checked: nat ? nat.getScreenshotBlock() : true });
  shot.style.width = 'auto';
  shot.onchange = () => nat && nat.setScreenshotBlock(shot.checked);
  shotRow.prepend(shot);

  const verRow = el('div', 'setting');
  verRow.append(el('p', 'hint', nat ? 'Sürüm ' + nat.version() : ''));
  const repo = localStorage.getItem('repo') || '';
  const repoInput = Object.assign(el('input'), { placeholder: 'kullanici/repo (güncelleme kontrolü için)', value: repo });
  repoInput.onchange = () => localStorage.setItem('repo', repoInput.value.trim());
  const checkBtn = Object.assign(el('button', '', 'Güncelleme kontrol et'), {
    onclick: async () => {
      const r = repoInput.value.trim();
      if (!r) return note('Önce repo adını yaz (ör: kullanici/mesaj-arsiv)');
      try {
        const rel = await (await fetch('https://api.github.com/repos/' + r + '/releases/latest')).json();
        const latest = rel.tag_name || rel.name;
        const mine = nat ? nat.version() : '?';
        note(latest ? `Son sürüm: ${latest} (senin: ${mine})` : 'Sürüm bulunamadı');
      } catch { note('Kontrol edilemedi, internet/isim yanlış olabilir'); }
    },
  });

  $('list').replaceChildren(
    a, el('p', 'hint', 'Kapalıyken, silinen medya sonradan indirilemeyebilir.'), t,
    el('p', 'hint', `Medya deposu: ${mb} MB (${stats.files} dosya)`), clearBtn,
    lockRow, bioRow, autoLockRow, shotRow,
    repoInput, checkBtn, verRow,
  );
}
document.documentElement.dataset.theme = localStorage.getItem('theme') || '';
const search = el('input'); search.placeholder = 'Sohbetlerde ara…'; search.id = 'searchBox';
let searchT;
search.oninput = () => { clearTimeout(searchT); searchT = setTimeout(doSearch, 250); };
async function doSearch() {
  const q = search.value.trim();
  if (q.length < 2) { if (screen === 'list' && chat === 'search') openList(); return; }
  const hits = await get('/api/search?q=' + encodeURIComponent(q));
  chat = 'search';
  show('list', 'Arama: ' + q);
  $('list').replaceChildren(...hits.map((m) => row(m.chatName, (m.deleted ? '🗑️ ' : '') + labelOf(m), () => openChat(m.chatJid, m.chatName))));
  if (!hits.length) $('list').append(el('p', 'hint', 'Sonuç yok.'));
}
const quick = document.querySelector('.quick');
quick.before(search);
quick.append(Object.assign(el('button', '', '🟢 Durumlar'), { onclick: openStatus }), Object.assign(el('button', '', '⚙️ Ayarlar'), { onclick: openSettings }));
if (nat) document.querySelector('footer').textContent = 'indelibleID · ' + nat.version();
