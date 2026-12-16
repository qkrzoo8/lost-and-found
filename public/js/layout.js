// 메뉴 그리기: PC 위쪽 가운데 알약 메뉴, 모바일 상단 바·하단 메뉴. 현재 주소에 맞는 메뉴를 강조한다.
let unread = 0; // 안 읽은 메시지 수

function menuItems() {
  const user = session.user;
  const items = [
    { href: '#/', icon: 'map', label: '홈' },
    { href: '#/list', icon: 'grid', label: '목록' },
    { href: '#/reports', icon: 'flag', label: '분실 신고' },
  ];
  if (user) {
    items.push({ href: '#/new', icon: 'plus', label: '등록' });
    items.push({ href: '#/messages', icon: 'chat', label: '메시지', badge: unread });
    items.push({ href: '#/my', icon: 'inbox', label: '내 신청' });
    if (user.role === 'ADMIN') items.push({ href: '#/admin', icon: 'shield', label: '관리' });
  }
  // 로그인은 오른쪽 위 버튼에 있으니 메뉴에는 '이용 안내'를 둔다
  items.push({ href: '#/guide', icon: 'info', label: '이용 안내' });
  return items;
}

function currentMenu() {
  const path = (location.hash.slice(1) || '/').split('?')[0];
  const first = `#/${path.split('/')[1] || ''}`;
  if (first === '#/items') return '#/list';
  if (first === '#/map') return '#/';
  if (first === '#/signup') return '#/login';
  return first;
}

function renderLayout() {
  const user = session.user;
  const now = currentMenu();
  const items = menuItems();
  const badge = (n) => (n ? `<span class="badge">${n > 99 ? '99+' : n}</span>` : '');
  document.getElementById('logo').innerHTML = icon('search');
  document.getElementById('logo-m').innerHTML = icon('search');

  document.getElementById('nav').innerHTML = items.map((m) =>
    `<a href="${m.href}" class="${m.href === now ? 'on' : ''}">${m.label}${badge(m.badge)}</a>`).join('');
  // 모바일 하단 메뉴: '내 신청'·'관리'는 자리가 좁아서 아이콘만
  document.getElementById('tabbar').innerHTML = items.map((m) =>
    `<a href="${m.href}" class="${m.href === now ? 'on' : ''}" aria-label="${m.label}" title="${m.label}">${icon(m.icon)}${badge(m.badge)}</a>`).join('');

  const role = user?.role === 'ADMIN' ? '관리자' : '학생';
  document.getElementById('who').innerHTML = user
    ? `${avatar(user.name, user.id)}<div><b>${esc(user.name)}</b><small>${role}</small></div>`
    : '<a class="btn small ghost" href="#/login">로그인</a><a class="btn small" href="#/signup">회원가입</a>';
  document.getElementById('who-m').innerHTML = user
    ? `<a href="#" data-logout aria-label="로그아웃 (${esc(user.name)})" title="로그아웃">${avatar(user.name, user.id)}</a>`
    : '<a class="btn small" href="#/login">로그인</a>';
  document.getElementById('rail-me').innerHTML = user
    ? `<a href="#" class="icon-btn" data-logout title="로그아웃" aria-label="로그아웃">${icon('logout')}</a>` : '';

  // 다크 모드 버튼 (지금이 다크면 해 아이콘)
  const dark = document.documentElement.dataset.theme === 'dark';
  const themeBtn = `<button class="icon-btn" data-theme-toggle aria-label="${dark ? '밝은 화면으로' : '어두운 화면으로'}" title="${dark ? '밝은 화면' : '어두운 화면'}">${icon(dark ? 'sun' : 'moon')}</button>`;
  document.getElementById('theme-btn').innerHTML = themeBtn;
  document.getElementById('theme-btn-m').innerHTML = themeBtn;
  document.querySelectorAll('[data-theme-toggle]').forEach((b) => { b.onclick = toggleTheme; });
  renderBell();

  document.querySelectorAll('[data-logout]').forEach((a) => {
    a.onclick = (e) => {
      e.preventDefault();
      if (!confirm('로그아웃할까요?')) return;
      session.clear(); unread = 0; notiUnread = 0; renderLayout(); go('#/', '로그아웃했습니다.');
    };
  });
}

// 안 읽은 메시지 수를 서버에서 가져와 메뉴 배지를 갱신 (화면 이동 때 + 30초마다)
async function refreshUnread() {
  if (!session.user) return;
  try {
    const { count } = await api('GET', '/messages/unread');
    if (count !== unread) { unread = count; renderLayout(); }
  } catch { /* 배지는 실패해도 화면에 영향 없음 */ }
}
setInterval(refreshUnread, 30000);

// 다크 모드 바꾸기: 브라우저에 저장해서 다음에도 유지
function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('theme', next);
  document.querySelector('meta[name=theme-color]').content = next === 'dark' ? '#000000' : '#f8f8f3';
  renderLayout();
}
