// 메뉴 그리기: PC 사이드바, 모바일 상단 바·하단 메뉴. 현재 주소에 맞는 메뉴를 강조한다.
function menuItems() {
  const user = session.user;
  const items = [{ href: '#/', icon: 'grid', label: '분실물 목록', short: '목록' }];
  if (user) {
    items.push({ href: '#/new', icon: 'plus', label: '분실물 등록', short: '등록', primary: true });
    items.push({ href: '#/my', icon: 'inbox', label: '내 신청', short: '내 신청' });
    if (user.role === 'ADMIN') items.push({ href: '#/admin', icon: 'shield', label: '관리자', short: '관리' });
  } else {
    items.push({ href: '#/login', icon: 'login', label: '로그인', short: '로그인' });
  }
  return items;
}

function currentMenu() {
  const path = (location.hash.slice(1) || '/').split('?')[0];
  if (path === '/new') return '#/new';
  if (path === '/my') return '#/my';
  if (path === '/admin') return '#/admin';
  if (path === '/login' || path === '/signup') return '#/login';
  return '#/';
}

function renderLayout() {
  const user = session.user;
  const now = currentMenu();
  const items = menuItems();
  document.getElementById('brand-mark').innerHTML = icon('search');
  document.getElementById('brand-mark-m').innerHTML = icon('search');

  document.getElementById('nav').innerHTML = items
    .map((m) => `<a href="${m.href}" class="${m.href === now ? 'on' : ''}">${icon(m.icon)}${m.label}</a>`).join('');

  // 모바일 하단 메뉴: 가운데 '등록'은 검은 동그라미 버튼
  document.getElementById('tabbar').innerHTML = items
    .map((m) => `<a href="${m.href}" class="${m.primary ? 'primary' : ''} ${m.href === now ? 'on' : ''}" aria-label="${m.label}">
      ${icon(m.icon)}${m.primary ? '' : `<span>${m.short}</span>`}</a>`).join('');

  const role = user?.role === 'ADMIN' ? '관리자' : '학생';
  document.getElementById('account').innerHTML = user
    ? `<div class="me">${avatar(user.name, user.id)}<div><b>${esc(user.name)}</b><small>${role}</small></div>
        <a href="#" class="logout" data-logout title="로그아웃" aria-label="로그아웃">${icon('logout')}</a></div>`
    : `<a class="btn ghost" href="#/signup" style="width:100%">회원가입</a>`;
  document.getElementById('account-m').innerHTML = user
    ? `<a href="#" data-logout aria-label="로그아웃 (${esc(user.name)})" title="로그아웃">${avatar(user.name, user.id)}</a>`
    : '<a class="btn small ghost" href="#/signup">회원가입</a>';

  document.querySelectorAll('[data-logout]').forEach((a) => {
    a.onclick = (e) => {
      e.preventDefault();
      if (!confirm('로그아웃할까요?')) return;
      session.clear(); renderLayout(); go('#/', '로그아웃했습니다.');
    };
  });
}
