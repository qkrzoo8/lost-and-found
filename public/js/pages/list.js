// 분실물 목록: 검색어·종류·상태로 거르고, 사진 카드로 보여 준다
async function listPage(params) {
  const status = params.get('status') || '';
  const category = params.get('category') || '';
  const q = params.get('q') || '';

  // 현재 조건에서 하나만 바꾼 주소 (빈 값은 빼기)
  const link = (change) => {
    const next = new URLSearchParams({ status, category, q, ...change });
    for (const [k, v] of [...next]) if (!v) next.delete(k);
    return `#/?${next}`;
  };
  const query = link({}).slice(3);
  const items = await api('GET', `/items${query ? `?${query}` : ''}`);

  const chips = [['', '전체'], ...Object.entries(ITEM_STATUS)].map(([v, name]) =>
    `<a href="${link({ status: v })}" class="${v === status ? 'on' : ''}">${v ? `<span class="dot bg-${v}"></span>` : ''}${name}</a>`).join('');

  const user = session.user;
  app.innerHTML = `
    ${pageHead('grid', '분실물 목록', '분실물 목록', '캠퍼스에서 주운 물건을 확인하고, 내 물건이면 소유 신청을 보내세요.',
      user ? `<a class="btn" href="#/new">${icon('plus')}분실물 등록</a>` : '')}
    ${msgBox(takeFlash(), 'ok')}
    <form id="search" class="toolbar" role="search">
      <label class="search">${icon('search')}<input name="q" value="${esc(q)}" placeholder="물건 이름, 장소로 검색" aria-label="검색어"></label>
      <select name="category" class="select" aria-label="종류">
        <option value="">모든 종류</option>
        ${CATEGORIES.map((c) => `<option ${c === category ? 'selected' : ''}>${c}</option>`).join('')}
      </select>
    </form>
    <div class="chips">${chips}</div>
    ${items.length ? `<div class="grid">${items.map(itemCard).join('')}</div>`
      : emptyBox('search', `해당하는 분실물이 없습니다.${q || category || status ? '<br><a href="#/">조건 지우기</a>' : ''}`)}`;

  const form = document.getElementById('search');
  form.onsubmit = (e) => { e.preventDefault(); const d = formData(form); location.hash = link({ q: d.q.trim(), category: d.category }); };
  form.category.onchange = () => form.requestSubmit();
}

// 카드 하나: 상태별 파스텔 배경 + 사진 + 이름·장소·날짜
function itemCard(it) {
  return `
    <a class="item bg-${it.status}" href="#/items/${it.id}">
      <div class="ph">${photoOf(it)}${tag(it.status, ITEM_STATUS)}</div>
      <div class="body">
        <strong>${esc(it.title)}</strong>
        <div class="meta">${icon('pin')}<span>${esc(it.found_place)}</span></div>
        <div class="meta">${icon('calendar')}<span>${esc(it.found_at)} 습득</span></div>
      </div>
      <div class="foot"><span class="pill">${icon(CATEGORY_ICON[it.category] || 'box')}${esc(it.category)}</span>
        ${it.request_count ? `<span class="pill">신청 ${it.request_count}</span>` : ''}</div>
    </a>`;
}
