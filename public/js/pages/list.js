// 분실물 목록: 검색·종류·상태 필터 + 사진 카드
async function listPage(params) {
  const status = params.get('status') || '';
  const category = params.get('category') || '';
  const q = params.get('q') || '';

  // 현재 조건에서 하나만 바꾼 주소 (빈 값은 빼기)
  const link = (change) => {
    const next = new URLSearchParams({ status, category, q, ...change });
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
      user ? `<a class="btn" href="#/new">${icon('plus')}주운 물건 등록</a>` : '')}
    <form id="search" class="toolbar" role="search">
      <label class="search">${icon('search')}<input name="q" value="${esc(q)}" placeholder="물건 이름, 장소로 검색" aria-label="검색어"></label>
      <select name="category" class="select" aria-label="종류">
        <option value="">모든 종류</option>
        ${CATEGORIES.map((c) => `<option ${c === category ? 'selected' : ''}>${c}</option>`).join('')}
      </select>
    </form>
    <div class="chips">${chips}</div>
    ${items.length ? `<div class="grid">${items.map(itemCard).join('')}</div>`
      : emptyBox('search', `해당하는 분실물이 없습니다.${q || category || status ? '<br><a href="#/list">조건 지우기</a>' : ''}`)}`;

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
