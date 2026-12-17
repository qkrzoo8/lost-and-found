// 내 신청: 소유 신청 목록(취소 가능) + 내가 등록한 분실물
async function myPage() {
  if (!session.user) return go('#/login');
  const [claims, items] = await Promise.all([api('GET', '/my/claims'), api('GET', '/my/items')]);
  const waiting = claims.filter((c) => c.status === 'REQUESTED').length;
  const ready = claims.filter((c) => c.status === 'APPROVED' && c.item_status === 'PENDING_HANDOVER').length;

  app.innerHTML = `
    ${pageHead('내 신청', '내 신청', '소유 신청 결과와 내가 등록한 분실물을 확인하세요.', `<a class="btn ghost" href="#/tags">${icon('qr')}내 물품 사전 등록·QR</a>`)}
    <div id="msg">${msgBox(takeFlash(), 'ok')}</div>
    <div class="stats">
      <div class="stat dark"><b>${waiting}</b><span>확인 기다리는 신청</span></div>
      <div class="stat lime"><b>${ready}</b><span>받으러 갈 물건</span></div>
      <div class="stat sky"><b>${items.length}</b><span>내가 등록한 분실물</span></div>
    </div>
    <h2>소유 신청 <span class="n">${claims.length}</span></h2>
    ${claims.length ? `<div class="rows">${claims.map(claimRow).join('')}</div>`
      : emptyBox('inbox', '아직 소유 신청한 물건이 없습니다.<br><a href="#/">목록에서 찾아보기</a>')}
    <h2>내가 등록한 분실물 <span class="n">${items.length}</span></h2>
    ${items.length ? `<div class="rows">${items.map(itemRow).join('')}</div>`
      : emptyBox('box', '등록한 분실물이 없습니다.<br><a href="#/new">분실물 등록하기</a>')}`;
  bindActions();
}

function claimRow(c) {
  const item = { id: c.item_id, title: c.item_title, has_photo: c.has_photo, category: c.category, updated_at: c.item_updated_at };
  const note = c.status === 'APPROVED' && c.item_status === 'PENDING_HANDOVER' ? ' · <b style="color:var(--stored)">학생지원팀에서 받아 가세요</b>' : '';
  // 인계 확인 코드: 받으러 갈 때 학생지원팀에 알려 주는 6자리 (본인에게만 보임)
  const where = c.storage_place ? `<span>보관 장소: <b style="font-size:inherit;letter-spacing:0">${esc(c.storage_place)}${c.storage_slot ? ` ${esc(c.storage_slot)}번 보관함` : ''}</b></span>` : '';
  const code = c.handover_code ? `<div class="handover-code"><small>인계 확인 코드</small><b>${esc(c.handover_code)}</b>${where}<span>받으러 갈 때 학생지원팀에 알려 주세요. 다른 사람에게 보여 주지 마세요.</span></div>` : '';
  return `
    <div class="row-card">
      <a class="thumb" href="#/items/${c.item_id}">${photoOf(item)}</a>
      <div class="txt"><a href="#/items/${c.item_id}"><strong>${esc(c.item_title)}</strong></a>
        <span class="sub" style="font-size:13px">${esc(c.proof_text)}</span>
        <span class="sub" style="font-size:12.5px">${esc(c.created_at)} 신청 · 물건 ${ITEM_STATUS[c.item_status]}${note}</span>${code}</div>
      <div class="side">${tag(c.status, CLAIM_STATUS)}
        <a class="btn small ghost" href="#/messages/${c.id}">${icon('chat')}대화</a>
        ${c.status === 'REQUESTED' ? `<button class="btn small ghost" data-action="/claims/${c.id}/cancel" data-done="신청을 취소했습니다." data-confirm="이 신청을 취소할까요?">취소</button>` : ''}</div>
    </div>`;
}

function itemRow(it) {
  return `
    <a class="row-card" href="#/items/${it.id}">
      <span class="thumb">${photoOf(it)}</span>
      <div class="txt"><strong>${esc(it.title)}</strong><span class="sub" style="font-size:13px">${esc(it.found_place)} · ${esc(it.found_at)}</span></div>
      <div class="side">${dueTag(it)}${it.request_count ? `<span class="tag t-REQUESTED">신청 ${it.request_count}</span>` : ''}${tag(it.status, ITEM_STATUS)}</div>
    </a>`;
}
