// 알림 종: 안 읽은 수 배지 + 눌렀을 때 펼쳐지는 알림 목록
let notiUnread = 0;
const NOTI_ICON = { CLAIM_NEW: 'inbox', CLAIM_APPROVED: 'check', CLAIM_REJECTED: 'x', MESSAGE: 'chat', MATCH: 'flag', TAG_FOUND: 'qr', SIGHTING: 'eye' };

function renderBell() {
  const html = session.user
    ? `<button class="icon-btn bell" data-bell aria-label="알림${notiUnread ? ` ${notiUnread}개` : ''}" title="알림">${icon('bell')}${notiUnread ? `<span class="badge">${notiUnread > 99 ? '99+' : notiUnread}</span>` : ''}</button>`
    : '';
  document.getElementById('bell').innerHTML = html;
  document.getElementById('bell-m').innerHTML = html;
  document.querySelectorAll('[data-bell]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); toggleNotiPanel(); }; });
}

async function refreshNoti() {
  if (!session.user) return;
  try {
    const { unread } = await api('GET', '/notifications');
    if (unread !== notiUnread) { notiUnread = unread; renderBell(); }
  } catch { /* 배지는 실패해도 화면에 영향 없음 */ }
}

const panel = () => document.getElementById('noti-panel');

async function toggleNotiPanel() {
  if (!panel().hidden) { panel().hidden = true; return; }
  panel().hidden = false;
  panel().innerHTML = '<p class="sub" style="padding:16px">불러오는 중…</p>';
  try {
    const { unread, items } = await api('GET', '/notifications');
    notiUnread = unread; renderBell();
    panel().innerHTML = `
      <div class="noti-head"><b>알림</b>${unread ? '<button class="link-s" data-read-all>모두 읽음</button>' : ''}</div>
      ${items.length ? `<div class="noti-list">${items.map((n) => `
        <a href="${esc(n.link) || '#/'}" class="noti ${n.read ? '' : 'new'}" data-noti="${n.id}">
          <span class="ic">${icon(NOTI_ICON[n.type] || 'bell')}</span>
          <span class="txt"><b>${esc(n.title)}</b>${n.body ? `<span>${esc(n.body)}</span>` : ''}<small>${shortTime(n.created_at)}</small></span>
        </a>`).join('')}</div>` : '<p class="sub" style="padding:8px 16px 18px">새 알림이 없어요.</p>'}`;
    panel().querySelectorAll('[data-noti]').forEach((a) => {
      a.onclick = () => { panel().hidden = true; if (a.classList.contains('new')) api('POST', `/notifications/${a.dataset.noti}/read`).then(refreshNoti).catch(() => {}); };
    });
    panel().querySelector('[data-read-all]')?.addEventListener('click', async () => {
      await api('POST', '/notifications/read'); notiUnread = 0; renderBell(); panel().hidden = true;
    });
  } catch (err) { panel().innerHTML = `<p class="sub" style="padding:16px">${esc(err.message)}</p>`; }
}

// 바깥을 누르거나 화면을 옮기면 닫기
document.addEventListener('click', (e) => { if (!panel().hidden && !panel().contains(e.target)) panel().hidden = true; });
window.addEventListener('hashchange', () => { panel().hidden = true; });
setInterval(refreshNoti, 30000);
