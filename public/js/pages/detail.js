// 분실물 상세: 왼쪽 정보 패널 + 오른쪽 큰 사진(습득 위치 작은 지도), 아래에 신청·대화
async function detailPage(id) {
  const user = session.user;
  const item = await api('GET', `/items/${id}`);
  const isAdmin = user?.role === 'ADMIN';
  const isFinder = !!user && user.id === item.finder_id;
  // 습득자와 관리자는 신청 목록을 본다 (승인·거절 버튼은 관리자만)
  const claims = isAdmin || isFinder ? await api('GET', `/items/${id}/claims`) : [];
  const hasPlace = item.found_lat !== null && item.found_lat !== undefined;
  setCrumb('<a href="#/list">분실물 목록</a>', item.title);

  app.innerHTML = `
    <div id="msg">${msgBox(takeFlash(), 'ok')}</div>
    <section class="detail">
      <div class="info">
        <div class="bar"><a class="round" href="#/list" aria-label="목록으로">${icon('back')}</a>${tag(item.status, ITEM_STATUS)}${dueTag(item)}</div>
        <div>
          <h1>${esc(item.title)}</h1>
          <div class="meta">${icon('pin')}<span>${esc(item.found_place)}</span></div>
          <div class="meta">${icon('calendar')}<span>${postedAt(item.created_at)} 등록</span></div>
          ${item.storage_place ? `<div class="meta">${icon('box')}<span>보관: ${esc(item.storage_place)}${item.storage_slot ? ` · ${esc(item.storage_slot)}번 보관함` : ''}</span></div>` : ''}
        </div>
        <div class="facts">
          <div><small>종류</small><b>${esc(item.category)}</b></div>
          <div><small>습득일</small><b>${esc(item.found_at.slice(5).replace('-', '.'))}</b></div>
          <div><small>소유 신청</small><b>${item.request_count}건</b></div>
          <div><small>보관 기한</small><b>${esc(item.keep_until.slice(5).replace('-', '.'))}</b></div>
        </div>
        <p class="desc">${esc(item.description) || '등록자가 남긴 설명이 없어요.'}</p>
        ${item.secret_detail !== undefined
          ? `<div class="secret"><b>${icon('lock')}숨긴 특징</b>${esc(item.secret_detail)}<div style="font-size:12px;opacity:.7">관리자와 등록자만 볼 수 있어요.</div></div>` : ''}
        <div class="person">${avatar(item.finder_name, item.finder_id)}<div><small>주운 사람</small><b>${esc(item.finder_name)}</b></div></div>
        <div class="cta">${ctaOf(item, user, isFinder)}</div>
      </div>
      <div class="visual">
        ${photoOf(item)}
        ${hasPlace ? '<div class="mini-map" id="mini-map" aria-label="습득 위치 지도"></div>' : ''}
        ${(isFinder || isAdmin) && !['HANDED_OVER', 'DISPOSED'].includes(item.status)
          ? `<div class="photo-btn"><label class="btn small">${icon('camera')}${item.has_photo ? '사진 바꾸기' : '사진 올리기'}
              <input type="file" id="photo-change" accept="image/jpeg,image/png,image/webp" hidden></label></div>` : ''}
      </div>
    </section>
    ${timelineBox(item)}
    <div class="detail-tools">
      <button type="button" class="btn ghost" id="share-btn">${icon('share')}공유 이미지 만들기</button>
      ${isAdmin && !['HANDED_OVER', 'DISPOSED'].includes(item.status) ? storageForm(item) : ''}
    </div>
    ${(isFinder || isAdmin) && item.status === 'STORED' ? editForm(item) : ''}
    ${claimForm(item, user, isFinder)}
    ${isAdmin || isFinder ? claimList(item, claims, isAdmin) : ''}`;

  if (hasPlace) {
    const map = createMap(document.getElementById('mini-map'), { zoom: 17, interactive: false });
    map.setView([item.found_lat, item.found_lng], 17);
    L.marker([item.found_lat, item.found_lng], { icon: pinIcon(item.status) }).addTo(map);
  }
  const form = document.getElementById('claim-form');
  if (form) form.onsubmit = (e) => submit(e, () => api('POST', `/items/${id}/claims`, formData(form)),
    '소유 신청을 보냈습니다. 메시지로 습득자·관리자와 이야기할 수 있어요.');
  const photoInput = document.getElementById('photo-change');
  if (photoInput) photoInput.onchange = async () => {
    try {
      await api('PUT', `/items/${id}/photo`, { photo: await shrinkPhoto(photoInput.files[0]) });
      go(location.hash, '사진을 바꿨습니다.');
    } catch (err) { showError(err.message); }
  };
  document.getElementById('share-btn').onclick = () => shareImage(item).catch((err) => showError(err.message));
  bindActions();
}

// 글 수정: 보관 중일 때만 (서버도 같은 조건을 검사)
function editForm(item) {
  return `<details class="edit-box"><summary>${icon('edit')}글 수정</summary>
    <form data-action-form="/items/${item.id}" data-method="PATCH" data-done="수정했어요.">
      <label class="field">물건 이름<input name="title" required maxlength="60" value="${esc(item.title)}"></label>
      <label class="field">습득 장소<input name="found_place" required maxlength="100" value="${esc(item.found_place)}"></label>
      <label class="field">공개 설명<textarea name="description" maxlength="500" rows="3">${esc(item.description || '')}</textarea></label>
      <p class="sub">종류·습득 날짜·숨긴 특징은 소유 확인 기준이라 바꿀 수 없어요. 주인이 확인되면 수정이 잠겨요.</p>
      <button class="btn">저장</button>
    </form></details>`;
}

// 스마트 보관소: 관리자가 보관 장소와 보관함 번호를 기록
const STORAGE_PLACES = ['학생지원팀 분실물 보관함', '중앙도서관 안내데스크', '학생회관 분실물 보관함', '단과대학 행정실'];
function storageForm(item) {
  return `<form class="storage-form" data-action-form="/admin/items/${item.id}/storage" data-method="PUT" data-done="보관 장소를 기록했어요.">
    <label class="field">보관 장소<input name="place" required maxlength="60" list="storage-places" value="${esc(item.storage_place || '')}" placeholder="보관 장소"></label>
    <datalist id="storage-places">${STORAGE_PLACES.map((p) => `<option value="${p}">`).join('')}</datalist>
    <label class="field" style="max-width:120px">보관함 번호<input name="slot" maxlength="10" value="${esc(item.storage_slot || '')}" placeholder="예: A-12"></label>
    <button class="btn">${icon('box')}보관 기록</button>
  </form>`;
}

// 공유 이미지: 서버가 만든 SVG 카드를 PNG 로 바꿔서, 휴대폰이면 공유 창, PC 면 내려받기
async function shareImage(item) {
  const svg = await (await fetch(`/api/items/${item.id}/share.svg`)).text();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const img = new Image();
  await new Promise((ok, fail) => { img.onload = ok; img.onerror = () => fail(new Error('이미지를 만들지 못했어요.')); img.src = url; });
  const canvas = Object.assign(document.createElement('canvas'), { width: 1080, height: 1350 });
  canvas.getContext('2d').drawImage(img, 0, 0);
  URL.revokeObjectURL(url);
  const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/png'));
  const file = new File([blob], `분실물-${item.id}.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file], title: item.title });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name });
  a.click();
}

// 왼쪽 패널 맨 아래: 지금 상태와 할 수 있는 일
function ctaOf(item, user, isFinder) {
  const state = { STORED: '주인을 기다리는 중', PENDING_HANDOVER: '주인 확인, 인계 준비 중', HANDED_OVER: '주인에게 돌아갔어요', DISPOSED: '보관 기간이 지나 폐기됐어요' }[item.status];
  const left = `<div class="state">지금 상태<b>${state}</b></div>`;
  if (!user) return `${left}<a class="btn lime" href="#/login">로그인하고 신청하기</a>`;
  if (item.my_claim) return `${left}<a class="btn lime" href="#/messages/${item.my_claim.id}">${icon('chat')}메시지</a>`;
  if (!isFinder && user.role !== 'ADMIN' && item.status === 'STORED') return `${left}<a class="btn lime" href="#claim" onclick="document.getElementById('claim-form').scrollIntoView({behavior:'smooth'});return false">내 물건이에요</a>`;
  return left;
}

function claimForm(item, user, isFinder) {
  if (!user || isFinder || user.role === 'ADMIN' || item.status !== 'STORED') return '';
  if (item.my_claim) return `
    <div class="panel" style="margin-top:18px"><div class="head" style="margin:0;align-items:center">
      <div><h3>소유 신청을 보냈어요</h3><p class="sub">진행 상황은 내 신청에서, 궁금한 점은 메시지로 물어보세요.</p></div>
      ${tag(item.my_claim.status, CLAIM_STATUS)}</div></div>`;
  return `
    <form id="claim-form" class="panel stack" style="margin-top:18px">
      <div><h3>내 물건이에요</h3><p class="sub">공개 설명에 없는 특징(안에 든 것, 흠집, 스티커 등)을 적으면 관리자가 확인하기 쉬워요.</p></div>
      <label class="field">물건의 특징<textarea name="proof_text" required minlength="5" maxlength="500" placeholder="예: 안쪽에 영화표 2장이 들어 있어요"></textarea></label>
      <div><button class="btn" type="submit">${icon('check')}소유 신청 보내기</button></div>
    </form>`;
}

// 신청 목록: 습득자는 보기와 대화만, 관리자는 승인·거절·인계·폐기까지
function claimList(item, claims, isAdmin) {
  const handover = isAdmin && item.status === 'PENDING_HANDOVER'
    ? `<form class="code-form" data-action-form="/admin/items/${item.id}/handover" data-done="인계 완료로 처리했습니다.">
        <label class="field">인계 확인 코드 <span class="hint">신청자의 '내 신청' 화면에 있는 6자리</span>
          <input name="code" inputmode="numeric" pattern="\\d{6}" maxlength="6" required placeholder="000000" autocomplete="off"></label>
        <button class="btn" type="submit">${icon('check')}코드 확인하고 인계 완료</button>
      </form>` : '';
  const dispose = isAdmin && item.status === 'STORED'
    ? `<button class="btn danger" data-action="/admin/items/${item.id}/dispose" data-done="폐기로 처리했습니다." data-confirm="이 물건을 폐기 처리할까요? 되돌릴 수 없습니다.">${icon('x')}폐기 처리</button>` : '';
  return `
    <h2>소유 신청 <span class="n">${claims.length}건</span></h2>
    ${!isAdmin ? '<p class="sub" style="margin:-6px 0 14px">승인과 거절은 학생지원팀(관리자)이 해요. 궁금한 점은 메시지로 물어볼 수 있어요.</p>' : ''}
    ${claims.length ? claims.map((c) => `
      <div class="claim">
        ${avatar(c.claimant_name, c.claimant_id)}
        <div><b>${esc(c.claimant_name)}</b> ${c.claimant_email ? `<span class="sub" style="font-size:13px">${esc(c.claimant_email)}</span>` : ''}
          <p>${esc(c.proof_text)}</p>
          <div class="sub" style="font-size:12.5px;margin-top:6px">${esc(c.created_at)} 신청${c.decided_at ? ` · ${esc(c.decided_at)} 처리` : ''}</div></div>
        ${tag(c.status, CLAIM_STATUS)}
        <div class="actions">
          <a class="btn small ghost" href="#/messages/${c.id}">${icon('chat')}대화</a>
          ${isAdmin && c.status === 'REQUESTED' && item.status === 'STORED' ? `
            <button class="btn small" data-action="/admin/claims/${c.id}/approve" data-done="승인했습니다. 나머지 신청은 자동으로 거절되었습니다." data-confirm="${esc(c.claimant_name)} 님의 신청을 승인할까요? 나머지 신청은 거절됩니다.">${icon('check')}승인</button>
            <button class="btn small danger" data-action="/admin/claims/${c.id}/reject" data-done="거절했습니다.">${icon('x')}거절</button>` : ''}
        </div>
        ${!isAdmin && ['REQUESTED', 'APPROVED'].includes(c.status) && item.status !== 'HANDED_OVER' ? `
          <details class="report-claim">
            <summary>${icon('flag')}허위 신청 신고</summary>
            <form data-action-form="/claims/${c.id}/report" data-done="신고했어요. 학생지원팀이 확인할게요.">
              <label class="field">신고 이유<textarea name="reason" required minlength="5" maxlength="300" placeholder="예: 숨긴 특징과 전혀 다른 설명이에요"></textarea></label>
              <button class="btn small danger" type="submit">신고하기</button>
            </form>
          </details>` : ''}
      </div>`).join('') : emptyBox('inbox', '아직 신청이 없습니다.')}
    ${handover || dispose ? `<div class="actions" style="margin-top:16px">${handover}${dispose}</div>` : ''}`;
}

// 반환 진행 기록: 주움 → 등록 → 소유 신청 → 주인 확인 → 주인에게 돌아감 (또는 폐기)
function timelineBox(item) {
  if (!item.timeline) return '';
  const last = item.timeline.filter((t) => t.done).at(-1);
  return `
    <div class="panel timeline">
      <h3>반환 진행</h3>
      <ol class="steps" style="grid-template-columns:repeat(${item.timeline.length},1fr)">
        ${item.timeline.map((t) => `<li class="${t.done ? 'done' : ''}${t === last ? ' now' : ''}"><span></span>${esc(t.label)}<small>${t.at ? esc(String(t.at).slice(5, 10).replace('-', '.')) : ''}</small></li>`).join('')}
      </ol>
    </div>`;
}
