// 화면: 주소의 # 뒤 경로(#/items/3 등)를 보고 해당 화면을 그린다. 데이터는 모두 서버 API에서 가져온다.
const app = document.getElementById('app');
const nav = document.getElementById('nav');

const ITEM_STATUS = { STORED: '보관 중', PENDING_HANDOVER: '인계 대기', HANDED_OVER: '인계 완료', DISPOSED: '폐기' };
const CLAIM_STATUS = { REQUESTED: '신청 중', APPROVED: '승인', REJECTED: '거절', CANCELED: '취소' };
const CATEGORIES = ['지갑', '전자기기', '카드·신분증', '가방', '열쇠', '의류', '책·문구', '기타'];

// ---------- 공통 도우미 ----------
// 로그인 정보는 localStorage 에 저장 → 새로고침해도 유지
const session = {
  get token() { return localStorage.getItem('token'); },
  get user() { return JSON.parse(localStorage.getItem('user') || 'null'); },
  save(token, user) { localStorage.setItem('token', token); localStorage.setItem('user', JSON.stringify(user)); },
  clear() { localStorage.removeItem('token'); localStorage.removeItem('user'); },
};

// API 호출: 주소는 상대경로(/api/...)라서 배포 서버에서도 그대로 동작한다.
// 실패하면 서버가 준 message 로 오류를 던진다.
async function api(method, url, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (session.token) headers.Authorization = `Bearer ${session.token}`;
  const res = await fetch(`/api${url}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && session.token) { session.clear(); renderNav(); }
  if (!res.ok) throw new Error(data.message || `요청 실패 (${res.status})`);
  return data;
}

// 사용자가 입력한 글자를 HTML 로 해석하지 않도록 바꾼다 (XSS 방지)
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const badge = (status, names) => `<span class="badge s-${status}">${names[status] || status}</span>`;
const msgBox = (text, kind = 'error') => (text ? `<div class="msg ${kind}">${esc(text)}</div>` : '');
const formData = (form) => Object.fromEntries(new FormData(form));

// 화면을 다시 그리면서 메시지 표시 (성공 메시지는 다음 화면에 한 번만)
let flash = '';
function go(hash, message = '') { flash = message; if (location.hash === hash) route(); else location.hash = hash; }

function renderNav() {
  const user = session.user;
  nav.innerHTML = user
    ? `<a href="#/">분실물 목록</a><a href="#/new">분실물 등록</a><a href="#/my">내 신청</a>
       ${user.role === 'ADMIN' ? '<a href="#/admin">관리자</a>' : ''}
       <span class="who">${esc(user.name)}${user.role === 'ADMIN' ? ' (관리자)' : ''}</span>
       <a href="#" id="logout">로그아웃</a>`
    : '<a href="#/">분실물 목록</a><a href="#/login">로그인</a><a href="#/signup">회원가입</a>';
  const logout = document.getElementById('logout');
  if (logout) logout.onclick = (e) => { e.preventDefault(); session.clear(); renderNav(); go('#/', '로그아웃했습니다.'); };
}

// ---------- 화면들 ----------
async function listPage(params) {
  const status = params.get('status') || '';
  const category = params.get('category') || '';
  const q = params.get('q') || '';
  // 현재 조건 중 하나만 바꾼 주소 만들기 (필터 버튼 링크용)
  const link = (change) => {
    const next = new URLSearchParams({ status, category, q, ...change });
    for (const [k, v] of [...next]) if (!v) next.delete(k);
    return `#/?${next}`;
  };
  const query = new URLSearchParams({ status, category, q });
  for (const [k, v] of [...query]) if (!v) query.delete(k);
  const items = await api('GET', `/items?${query}`);
  const tabs = [['', '전체'], ...Object.entries(ITEM_STATUS)]
    .map(([v, name]) => `<a href="${link({ status: v })}" class="${v === status ? 'on' : ''}">${name}</a>`).join('');
  app.innerHTML = `
    <h1>분실물 목록</h1>
    ${msgBox(flash, 'ok')}
    <form id="search" class="row" style="display:flex;margin-bottom:12px">
      <input name="q" value="${esc(q)}" placeholder="물건 이름, 장소로 검색" style="flex:1;min-width:180px" aria-label="검색어">
      <select name="category" aria-label="종류"><option value="">모든 종류</option>
        ${CATEGORIES.map((c) => `<option ${c === category ? 'selected' : ''}>${c}</option>`).join('')}</select>
      <button>검색</button>
    </form>
    <div class="filters">${tabs}</div>
    ${items.length ? items.map((it) => `
      <a class="card row" href="#/items/${it.id}" style="color:inherit">
        <div>
          <strong>${esc(it.title)}</strong>
          <div class="muted">${esc(it.category)} · ${esc(it.found_place)} · ${esc(it.found_at)} 습득</div>
        </div>
        <div>${it.request_count ? `<span class="muted">신청 ${it.request_count}건</span> ` : ''}${badge(it.status, ITEM_STATUS)}</div>
      </a>`).join('') : `<div class="card empty">해당하는 분실물이 없습니다.${q || category ? ' <a href="#/">조건 지우기</a>' : ''}</div>`}`;
  flash = '';
  const form = document.getElementById('search');
  form.onsubmit = (e) => {
    e.preventDefault();
    const data = formData(form);
    location.hash = link({ q: data.q.trim(), category: data.category });
  };
}

async function detailPage(id) {
  const user = session.user;
  const item = await api('GET', `/items/${id}`);
  const isAdmin = user?.role === 'ADMIN';
  const isFinder = user && user.id === item.finder_id;
  const claims = isAdmin ? await api('GET', `/admin/items/${id}/claims`) : [];

  app.innerHTML = `
    <p><a href="#/">← 목록으로</a></p>
    <div id="msg">${msgBox(flash, 'ok')}</div>
    <div class="card">
      <div class="row"><h1 style="margin:0">${esc(item.title)}</h1>${badge(item.status, ITEM_STATUS)}</div>
      <dl style="margin-top:12px">
        <dt>종류</dt><dd>${esc(item.category)}</dd>
        <dt>습득 장소</dt><dd>${esc(item.found_place)}</dd>
        <dt>습득 날짜</dt><dd>${esc(item.found_at)}</dd>
        <dt>등록자</dt><dd>${esc(item.finder_name)}</dd>
        <dt>설명</dt><dd>${esc(item.description) || '<span class="muted">없음</span>'}</dd>
      </dl>
      ${item.secret_detail !== undefined ? `<div class="secret"><strong>숨긴 특징</strong> (관리자·등록자만 보임)<br>${esc(item.secret_detail)}</div>` : ''}
    </div>
    ${claimSection(item, user, isFinder)}
    ${isAdmin ? adminSection(item, claims) : ''}`;
  flash = '';

  // 소유 신청
  const claimForm = document.getElementById('claim-form');
  if (claimForm) claimForm.onsubmit = (e) => submit(e, () => api('POST', `/items/${id}/claims`, formData(claimForm)),
    '소유 신청을 보냈습니다. 관리자가 확인한 뒤 결과를 알려 드립니다.');
  // 관리자 버튼: data-action 에 API 경로가 들어 있다
  app.querySelectorAll('[data-action]').forEach((btn) => {
    btn.onclick = async () => {
      if (btn.dataset.confirm && !confirm(btn.dataset.confirm)) return;
      btn.disabled = true;
      try { await api('POST', btn.dataset.action); go(location.hash, btn.dataset.done); }
      catch (err) { document.getElementById('msg').innerHTML = msgBox(err.message); btn.disabled = false; }
    };
  });
}

function claimSection(item, user, isFinder) {
  if (!user) return `<div class="card">내 물건이라면 <a href="#/login">로그인</a> 후 소유 신청을 할 수 있습니다.</div>`;
  if (isFinder) return '<div class="card muted">내가 등록한 분실물입니다. 신청 처리는 관리자가 합니다.</div>';
  if (item.my_claim) return `<div class="card row"><span>이 물건에 소유 신청을 했습니다.</span>
    <span>${badge(item.my_claim.status, CLAIM_STATUS)} <a href="#/my">내 신청 보기</a></span></div>`;
  if (user.role === 'ADMIN' || item.status !== 'STORED') return '';
  return `
    <div class="card">
      <h2 style="margin-top:0">내 물건이에요</h2>
      <form id="claim-form">
        <label>물건의 특징 <span class="hint">공개 설명에 없는 특징(안에 든 것, 흠집, 스티커 등)을 적으면 확인이 빨라요.</span>
          <textarea name="proof_text" required minlength="5" maxlength="500"></textarea></label>
        <div><button>소유 신청 보내기</button></div>
      </form>
    </div>`;
}

function adminSection(item, claims) {
  const handover = item.status === 'PENDING_HANDOVER'
    ? `<button data-action="/admin/items/${item.id}/handover" data-done="인계 완료로 처리했습니다." data-confirm="주인에게 물건을 전달했나요?">인계 완료 처리</button>` : '';
  const dispose = item.status === 'STORED'
    ? `<button class="danger" data-action="/admin/items/${item.id}/dispose" data-done="폐기로 처리했습니다." data-confirm="이 물건을 폐기 처리할까요? 되돌릴 수 없습니다.">폐기 처리</button>` : '';
  return `
    <h2>관리자: 소유 신청 ${claims.length}건</h2>
    ${claims.length ? claims.map((c) => `
      <div class="card">
        <div class="row"><strong>${esc(c.claimant_name)} <span class="muted">${esc(c.claimant_email)}</span></strong>${badge(c.status, CLAIM_STATUS)}</div>
        <p>${esc(c.proof_text)}</p>
        <div class="muted">${esc(c.created_at)} 신청${c.decided_at ? ` · ${esc(c.decided_at)} 처리` : ''}</div>
        ${c.status === 'REQUESTED' && item.status === 'STORED' ? `<div class="actions" style="margin-top:8px">
          <button data-action="/admin/claims/${c.id}/approve" data-done="승인했습니다. 나머지 신청은 자동으로 거절되었습니다.">승인</button>
          <button class="danger" data-action="/admin/claims/${c.id}/reject" data-done="거절했습니다.">거절</button></div>` : ''}
      </div>`).join('') : '<div class="card empty">아직 신청이 없습니다.</div>'}
    <div class="actions">${handover}${dispose}</div>`;
}

function newItemPage() {
  if (!session.user) return go('#/login', '');
  const today = new Date().toISOString().slice(0, 10);
  app.innerHTML = `
    <h1>분실물 등록</h1>
    <div id="msg"></div>
    <form id="item-form" class="card">
      <label>물건 이름<input name="title" required maxlength="60" placeholder="예: 검은색 반지갑"></label>
      <label>종류<select name="category" required>${CATEGORIES.map((c) => `<option>${c}</option>`).join('')}</select></label>
      <label>습득 장소<input name="found_place" required maxlength="100" placeholder="예: 중앙도서관 3층"></label>
      <label>습득 날짜<input type="date" name="found_at" required value="${today}" max="${today}"></label>
      <label>공개 설명 <span class="hint">누구나 볼 수 있어요.</span><textarea name="description" maxlength="500"></textarea></label>
      <label>숨긴 특징 <span class="hint">주인 확인용. 관리자와 나만 볼 수 있어요.</span>
        <textarea name="secret_detail" required maxlength="300" placeholder="예: 안쪽에 노란 포스트잇"></textarea></label>
      <div><button>등록하기</button></div>
    </form>`;
  const form = document.getElementById('item-form');
  form.onsubmit = (e) => submit(e, async () => {
    const item = await api('POST', '/items', formData(form));
    go(`#/items/${item.id}`, '분실물을 등록했습니다.');
  });
}

async function myPage() {
  if (!session.user) return go('#/login');
  const [claims, items] = await Promise.all([api('GET', '/my/claims'), api('GET', '/my/items')]);
  app.innerHTML = `
    <h1>내 신청</h1>
    <div id="msg">${msgBox(flash, 'ok')}</div>
    ${claims.length ? claims.map((c) => `
      <div class="card">
        <div class="row"><a href="#/items/${c.item_id}"><strong>${esc(c.item_title)}</strong></a>${badge(c.status, CLAIM_STATUS)}</div>
        <p class="muted">${esc(c.proof_text)}</p>
        <div class="row"><span class="muted">${esc(c.created_at)} 신청 · 물건 상태: ${ITEM_STATUS[c.item_status]}</span>
          ${c.status === 'REQUESTED' ? `<button class="secondary" data-cancel="${c.id}">신청 취소</button>` : ''}</div>
        ${c.status === 'APPROVED' && c.item_status === 'PENDING_HANDOVER' ? '<div class="msg ok" style="margin:8px 0 0">승인되었습니다. 학생지원팀에서 물건을 받아 가세요.</div>' : ''}
      </div>`).join('') : '<div class="card empty">아직 소유 신청한 물건이 없습니다. <a href="#/">목록에서 찾아보기</a></div>'}
    <h2>내가 등록한 분실물</h2>
    ${items.length ? items.map((it) => `
      <a class="card row" href="#/items/${it.id}" style="color:inherit"><strong>${esc(it.title)}</strong>${badge(it.status, ITEM_STATUS)}</a>`).join('')
    : '<div class="card empty">등록한 분실물이 없습니다.</div>'}`;
  flash = '';
  app.querySelectorAll('[data-cancel]').forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm('이 신청을 취소할까요?')) return;
      try { await api('POST', `/claims/${btn.dataset.cancel}/cancel`); go('#/my', '신청을 취소했습니다.'); }
      catch (err) { document.getElementById('msg').innerHTML = msgBox(err.message); }
    };
  });
}

async function adminPage() {
  if (session.user?.role !== 'ADMIN') return go('#/');
  const items = await api('GET', '/items');
  const waiting = items.filter((it) => it.status === 'STORED' && it.request_count > 0);
  const handover = items.filter((it) => it.status === 'PENDING_HANDOVER');
  const row = (it) => `<a class="card row" href="#/items/${it.id}" style="color:inherit">
      <div><strong>${esc(it.title)}</strong><div class="muted">${esc(it.found_place)} · ${esc(it.found_at)}</div></div>
      <div>${it.request_count ? `<span class="muted">신청 ${it.request_count}건</span> ` : ''}${badge(it.status, ITEM_STATUS)}</div></a>`;
  app.innerHTML = `
    <h1>관리자</h1>
    <h2>확인할 신청이 있는 물건 (${waiting.length})</h2>
    ${waiting.map(row).join('') || '<div class="card empty">확인할 신청이 없습니다.</div>'}
    <h2>인계 대기 (${handover.length})</h2>
    ${handover.map(row).join('') || '<div class="card empty">인계 대기 중인 물건이 없습니다.</div>'}`;
}

function authPage(mode) {
  const signup = mode === 'signup';
  app.innerHTML = `
    <h1>${signup ? '회원가입' : '로그인'}</h1>
    <div id="msg">${msgBox(flash, 'ok')}</div>
    <form id="auth-form" class="card" style="max-width:420px">
      ${signup ? '<label>이름<input name="name" required maxlength="30"></label>' : ''}
      <label>이메일<input type="email" name="email" required autocomplete="email"></label>
      <label>비밀번호 ${signup ? '<span class="hint">8자 이상</span>' : ''}
        <input type="password" name="password" required ${signup ? 'minlength="8"' : ''} autocomplete="${signup ? 'new-password' : 'current-password'}"></label>
      <div><button>${signup ? '가입하기' : '로그인'}</button></div>
      <div class="muted">${signup ? '이미 계정이 있나요? <a href="#/login">로그인</a>' : '처음인가요? <a href="#/signup">회원가입</a>'}</div>
    </form>`;
  flash = '';
  const form = document.getElementById('auth-form');
  form.onsubmit = (e) => submit(e, async () => {
    const body = formData(form);
    if (signup) await api('POST', '/auth/signup', body);
    const { token, user } = await api('POST', '/auth/login', { email: body.email, password: body.password });
    session.save(token, user);
    renderNav();
    go('#/', signup ? '가입을 환영합니다!' : '');
  });
}

// 폼 제출 공통 처리: 버튼 잠금 → 실행 → 실패하면 서버 메시지 표시
async function submit(e, action, successMessage) {
  e.preventDefault();
  const button = e.target.querySelector('button');
  button.disabled = true; // 연속 클릭으로 같은 요청이 두 번 가는 것 방지
  try {
    await action();
    if (successMessage) go(location.hash, successMessage);
  } catch (err) {
    document.getElementById('msg').innerHTML = msgBox(err.message);
    button.disabled = false;
  }
}

// ---------- 라우터 ----------
async function route() {
  const [path, query] = (location.hash.slice(1) || '/').split('?');
  const params = new URLSearchParams(query);
  const itemMatch = path.match(/^\/items\/(\d+)$/);
  try {
    if (itemMatch) await detailPage(itemMatch[1]);
    else if (path === '/new') newItemPage();
    else if (path === '/my') await myPage();
    else if (path === '/admin') await adminPage();
    else if (path === '/login') authPage('login');
    else if (path === '/signup') authPage('signup');
    else await listPage(params);
  } catch (err) {
    app.innerHTML = msgBox(err.message);
  }
}

window.addEventListener('hashchange', route);
renderNav();
route();
