// 공통 도우미: 로그인 정보, API 호출, 글자 처리, 상태 표시, 사진 줄이기
const app = document.getElementById('app');

const ITEM_STATUS = { STORED: '보관 중', PENDING_HANDOVER: '인계 대기', HANDED_OVER: '인계 완료', DISPOSED: '폐기' };
const CLAIM_STATUS = { REQUESTED: '신청 중', APPROVED: '승인', REJECTED: '거절', CANCELED: '취소' };
const CATEGORIES = ['지갑', '전자기기', '카드·신분증', '가방', '열쇠', '의류', '책·문구', '기타'];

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
  if (res.status === 401 && session.token) { session.clear(); renderLayout(); }
  if (!res.ok) throw new Error(data.message || `요청 실패 (${res.status})`);
  return data;
}

// 사용자가 입력한 글자를 HTML 로 해석하지 않도록 바꾼다 (XSS 방지)
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const formData = (form) => Object.fromEntries(new FormData(form));

const tag = (status, names) => `<span class="tag t-${status}"><span class="dot"></span>${names[status] || status}</span>`;
// 보관 기한이 지났는데 아직 보관 중인 물건 (서버가 dispose_soon 으로 알려 줌)
const dueTag = (it) => (it.dispose_soon ? `<span class="tag t-DUE" title="보관 기한 ${esc(it.keep_until)} 지남"><span class="dot"></span>폐기 예정</span>` : '');
const msgBox = (text, kind = 'error') =>
  (text ? `<div class="msg ${kind}">${icon(kind === 'ok' ? 'check' : 'alert')}<span>${esc(text)}</span></div>` : '');
const emptyBox = (iconName, text) => `<div class="empty"><div class="big">${icon(iconName)}</div>${text}</div>`;

// 이름 첫 글자로 만든 동그란 프로필 (사람마다 색이 다름)
const avatar = (name = '?', id = 0) => `<span class="avatar alt${id % 4}">${esc(name.slice(0, 1))}</span>`;

// 물건 사진 (없으면 종류 아이콘). 주소 뒤 ?v= 는 사진을 바꿨을 때 새로 받기 위한 값
function photoOf(item) {
  return item.has_photo
    ? `<img src="/api/items/${item.id}/photo?v=${encodeURIComponent(item.updated_at)}" alt="${esc(item.title)} 사진" loading="lazy">`
    : `<div class="placeholder">${icon(CATEGORY_ICON[item.category] || 'box')}</div>`;
}

// 화면 위쪽 경로 표시(PC) 바꾸기
function setCrumb(...parts) {
  document.getElementById('crumb').innerHTML = ['<a href="#/">대동분실지도</a>', ...parts.slice(0, -1), `<b>${esc(parts[parts.length - 1])}</b>`]
    .join(` ${icon('chevron')} `);
}

// 제목 + 설명 + (선택) 오른쪽 버튼
function pageHead(crumb, title, sub = '', right = '') {
  setCrumb(crumb);
  return `<div class="head"><div><h1>${esc(title)}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div>${right}</div>`;
}

// 등록 시각(UTC 저장)을 한국 시간 '2026.12.16 09:00' 으로
function postedAt(text) {
  const d = new Date(`${text.replace(' ', 'T')}Z`);
  const p = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
  const v = (t) => p.find((x) => x.type === t).value;
  return `${v('year')}.${v('month')}.${v('day')} ${v('hour')}:${v('minute')}`;
}

// 날짜·시간을 짧게: 오늘이면 시:분, 아니면 월.일
function shortTime(text) {
  if (!text) return '';
  const d = new Date(`${text.replace(' ', 'T')}Z`);
  const now = new Date();
  return d.toDateString() === now.toDateString()
    ? d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })
    : `${d.getMonth() + 1}.${d.getDate()}`;
}

// 사진 줄이기: 휴대폰 사진(수 MB)을 긴 변 1280px JPEG 로 줄여서 보낸다 → 업로드가 빠르고 2MB 제한 안에 들어감
function shrinkPhoto(file, maxSide = 1280) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return reject(new Error('JPG, PNG, WEBP 사진만 올릴 수 있습니다.'));
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => reject(new Error('사진을 읽을 수 없습니다.'));
    img.src = URL.createObjectURL(file);
  });
}

// 화면 이동 + 다음 화면에 한 번만 보여 줄 메시지
let flash = '';
function go(hash, message = '') { flash = message; if (location.hash === hash) route(); else location.hash = hash; }
function takeFlash() { const m = flash; flash = ''; return m; }

// 폼 제출 공통 처리: 버튼 잠금 → 실행 → 실패하면 서버 메시지 표시
async function submit(e, action, successMessage) {
  e.preventDefault();
  const button = e.target.querySelector('button[type=submit], button:not([type])');
  button.disabled = true; // 연속 클릭으로 같은 요청이 두 번 가는 것 방지
  try {
    await action();
    if (successMessage) go(location.hash, successMessage);
  } catch (err) {
    showError(err.message);
    button.disabled = false;
  }
}

function showError(message) {
  const box = document.getElementById('msg');
  if (box) { box.innerHTML = msgBox(message); box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
}

// data-action 버튼 (관리자 승인·거절·인계·폐기, 신청 취소): 확인 → API → 같은 화면 다시 그리기
function bindActions() {
  app.querySelectorAll('[data-action]').forEach((btn) => {
    btn.onclick = async (e) => {
      e.preventDefault();
      if (btn.dataset.confirm && !confirm(btn.dataset.confirm)) return;
      btn.disabled = true;
      try { await api('POST', btn.dataset.action, btn.dataset.body ? JSON.parse(btn.dataset.body) : undefined); go(location.hash, btn.dataset.done); }
      catch (err) { showError(err.message); btn.disabled = false; }
    };
  });
  // 입력이 필요한 작업 (인계 코드, 신고 이유): 폼 내용을 그대로 보낸다
  app.querySelectorAll('form[data-action-form]').forEach((form) => {
    form.onsubmit = (e) => submit(e, () => api(form.dataset.method || 'POST', form.dataset.actionForm, formData(form)),
      form.dataset.done || '처리했습니다.');
  });
}
