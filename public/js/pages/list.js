// 분실물 목록: 검색·종류·상태 필터 + 사진 카드
async function listPage(params) {
  const status = params.get('status') || '';
  const category = params.get('category') || '';
  const q = params.get('q') || '';
  const posted = params.get('posted') || ''; // 달력에서 고른 등록일

  // 현재 조건에서 하나만 바꾼 주소 (빈 값은 빼기)
  const link = (change) => {
    const next = new URLSearchParams({ status, category, q, posted, ...change });
    for (const [k, v] of [...next]) if (!v) next.delete(k);
    return `#/list?${next}`;
  };
  const query = link({}).split('?')[1];
  const [items, all] = await Promise.all([
    api('GET', `/items${query ? `?${query}` : ''}`),
    query ? api('GET', '/items') : null,
  ]);
  const every = all || items;
  const count = (s) => every.filter((it) => it.status === s).length;
  const user = session.user;

  const chips = [['', '전체'], ...Object.entries(ITEM_STATUS)].map(([v, name]) =>
    `<a href="${link({ status: v })}" class="${v === status ? 'on' : ''}">${name}</a>`).join('');

  app.innerHTML = `
    ${msgBox(takeFlash(), 'ok')}
    ${pageHead('분실물 목록', '분실물 목록', `지금까지 ${every.length}건이 등록됐어요. 보관 중 ${count('STORED')}건, 인계 대기 ${count('PENDING_HANDOVER')}건.`,
      `<div class="row-btns"><a class="btn ghost" href="#/route">${icon('route')}이동 경로로 찾기</a>${user ? `<a class="btn" href="#/new">${icon('plus')}주운 물건 등록</a>` : ''}</div>`)}
    <form id="search" class="toolbar" role="search">
      <label class="search">${icon('search')}<input name="q" value="${esc(q)}" placeholder="물건 이름, 장소로 검색" aria-label="검색어"></label>
      <select name="category" class="select" aria-label="종류">
        <option value="">모든 종류</option>
        ${CATEGORIES.map((c) => `<option ${c === category ? 'selected' : ''}>${c}</option>`).join('')}
      </select>
      <button type="button" class="btn ghost cal-btn ${posted ? 'on' : ''}" id="cal-toggle" aria-expanded="${posted ? 'true' : 'false'}">${icon('calendar')}${posted ? postedLabel(posted) : '등록일'}</button>
    </form>
    <div class="cal-panel panel" id="cal" ${posted ? '' : 'hidden'}></div>
    <div class="chips">${chips}${posted ? `<a href="${link({ posted: '' })}" class="on cal-chip">${postedLabel(posted)} 등록 ${icon('x')}</a>` : ''}</div>
    ${items.length ? `<div class="grid">${items.map(itemCard).join('')}</div>`
      : emptyBox('search', `해당하는 분실물이 없습니다.${q || category || status || posted ? '<br><a href="#/list">조건 지우기</a>' : ''}`)}`;

  // 달력: 열 때 그 달의 날짜별 등록 수를 가져와 그린다
  const calBox = document.getElementById('cal');
  let month = (posted || todayKst()).slice(0, 7);
  async function drawCalendar() {
    calBox.innerHTML = calendarHtml(month, await api('GET', `/items/calendar?month=${month}`), posted, (d) => link({ posted: d }));
    calBox.querySelectorAll('[data-month]').forEach((b) => { b.onclick = () => { month = shiftMonth(month, Number(b.dataset.month)); drawCalendar(); }; });
  }
  document.getElementById('cal-toggle').onclick = (e) => {
    calBox.hidden = !calBox.hidden;
    e.currentTarget.setAttribute('aria-expanded', String(!calBox.hidden));
    if (!calBox.hidden) drawCalendar();
  };
  if (posted) drawCalendar();

  const form = document.getElementById('search');
  form.onsubmit = (e) => { e.preventDefault(); const d = formData(form); location.hash = link({ q: d.q.trim(), category: d.category }); };
  form.category.onchange = () => form.requestSubmit();
}

// 카드 하나: 사진을 꽉 채우고 아래쪽에 이름·장소·날짜
function itemCard(it) {
  return `
    <a class="item" href="#/items/${it.id}">
      <div class="ph">${photoOf(it)}</div>
      <div class="top">${tag(it.status, ITEM_STATUS)}${dueTag(it)}${it.request_count ? `<span class="count">신청 ${it.request_count}</span>` : ''}</div>
      <div class="body">
        <strong>${esc(it.title)}</strong>
        <div class="meta">${icon('pin')}<span>${esc(it.found_place)}</span></div>
        <div class="meta">${icon('calendar')}<span>${esc(it.found_at)} · ${esc(it.category)}</span></div>
      </div>
    </a>`;
}

// ---------- 등록일 달력 ----------
// 한국 시간 오늘 (YYYY-MM-DD)
const todayKst = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const postedLabel = (d) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
function shiftMonth(month, delta) {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

// 월 달력: 등록이 있는 날은 개수를 보여 주고 누르면 그날 등록된 물건만 본다
function calendarHtml(month, counts, selected, hrefOf) {
  const byDate = Object.fromEntries(counts.map((c) => [c.date, c.count]));
  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0 = 일요일
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const today = todayKst();
  const cells = Array.from({ length: first }, () => '<span></span>');
  for (let d = 1; d <= days; d += 1) {
    const date = `${month}-${String(d).padStart(2, '0')}`;
    const n = byDate[date] || 0;
    const cls = [n ? 'has' : '', date === selected ? 'sel' : '', date === today ? 'today' : ''].join(' ');
    cells.push(n
      ? `<a class="${cls}" href="${hrefOf(date)}" title="${postedLabel(date)} 등록 ${n}건"><b>${d}</b><small>${n}건</small></a>`
      : `<span class="${cls}"><b>${d}</b></span>`);
  }
  const total = counts.reduce((a, c) => a + c.count, 0);
  return `
    <div class="cal-head">
      <button type="button" class="icon-btn" data-month="-1" aria-label="이전 달">${icon('back')}</button>
      <b>${y}년 ${m}월</b><small>${total}건 등록</small>
      <button type="button" class="icon-btn" data-month="1" aria-label="다음 달">${icon('chevron')}</button>
    </div>
    <div class="cal-grid">${['일', '월', '화', '수', '목', '금', '토'].map((w) => `<i>${w}</i>`).join('')}${cells.join('')}</div>`;
}
