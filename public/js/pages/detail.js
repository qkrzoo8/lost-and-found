// 분실물 상세: 사진, 정보, 소유 신청 폼(학생), 신청 목록과 처리 버튼(관리자)
async function detailPage(id) {
  const user = session.user;
  const item = await api('GET', `/items/${id}`);
  const isAdmin = user?.role === 'ADMIN';
  const isFinder = !!user && user.id === item.finder_id;
  const claims = isAdmin ? await api('GET', `/admin/items/${id}/claims`) : [];

  app.innerHTML = `
    <div class="crumb"><a href="#/">${icon('back')} 분실물 목록</a> ${icon('chevron')} <b>${esc(item.title)}</b></div>
    <div id="msg">${msgBox(takeFlash(), 'ok')}</div>
    <div class="detail">
      <div>
        <div class="photo-lg bg-${item.status}">${photoOf(item)}</div>
        ${isFinder || isAdmin ? photoChanger(item) : ''}
      </div>
      <div>
        ${tag(item.status, ITEM_STATUS)}
        <h1 style="margin-top:10px">${esc(item.title)}</h1>
        <div class="facts">
          ${fact('tag', '종류', item.category)}
          ${fact('pin', '습득 장소', item.found_place)}
          ${fact('calendar', '습득 날짜', item.found_at)}
          ${fact('user', '등록자', item.finder_name)}
        </div>
        <p class="desc">${esc(item.description) || '<span class="sub">설명이 없습니다.</span>'}</p>
        ${item.secret_detail !== undefined
          ? `<div class="secret"><b>${icon('lock')}숨긴 특징</b>${esc(item.secret_detail)}<div class="sub" style="font-size:12.5px">관리자와 등록자만 볼 수 있어요.</div></div>` : ''}
        ${claimSection(item, user, isFinder)}
      </div>
    </div>
    ${isAdmin ? adminSection(item, claims) : ''}`;

  const claimForm = document.getElementById('claim-form');
  if (claimForm) claimForm.onsubmit = (e) => submit(e, () => api('POST', `/items/${id}/claims`, formData(claimForm)),
    '소유 신청을 보냈습니다. 관리자가 확인한 뒤 결과를 알려 드립니다.');
  const photoInput = document.getElementById('photo-change');
  if (photoInput) photoInput.onchange = async () => {
    try {
      const photo = await shrinkPhoto(photoInput.files[0]);
      await api('PUT', `/items/${id}/photo`, { photo });
      go(location.hash, '사진을 바꿨습니다.');
    } catch (err) { showError(err.message); }
  };
  bindActions();
}

const fact = (ic, label, value) =>
  `<div class="fact"><span class="ic">${icon(ic)}</span><div><small>${label}</small>${esc(value)}</div></div>`;

function photoChanger(item) {
  if (item.status === 'HANDED_OVER' || item.status === 'DISPOSED') return '';
  return `<label class="btn ghost small" style="margin-top:12px">${icon('camera')}${item.has_photo ? '사진 바꾸기' : '사진 올리기'}
    <input type="file" id="photo-change" accept="image/jpeg,image/png,image/webp" hidden></label>`;
}

function claimSection(item, user, isFinder) {
  if (!user) return `<div class="box"><h3>내 물건인가요?</h3><p class="sub"><a class="link" href="#/login">로그인</a>하면 소유 신청을 보낼 수 있어요.</p></div>`;
  if (isFinder) return `<div class="box"><p class="sub" style="margin:0">내가 등록한 분실물입니다. 신청 확인과 인계는 관리자가 처리해요.</p></div>`;
  if (item.my_claim) return `<div class="box"><div class="head" style="margin:0;align-items:center"><div><h3>소유 신청을 보냈어요</h3>
      <p class="sub">결과는 내 신청에서 확인할 수 있어요.</p></div>${tag(item.my_claim.status, CLAIM_STATUS)}</div>
      <a class="link" href="#/my">내 신청 보기 →</a></div>`;
  if (user.role === 'ADMIN' || item.status !== 'STORED') return '';
  return `
    <form id="claim-form" class="box stack">
      <div><h3>내 물건이에요</h3><p class="sub">공개 설명에 없는 특징(안에 든 것, 흠집, 스티커 등)을 적으면 확인이 빨라요.</p></div>
      <label class="field">물건의 특징<textarea name="proof_text" required minlength="5" maxlength="500" placeholder="예: 안쪽에 영화표 2장이 들어 있어요"></textarea></label>
      <div><button class="btn" type="submit">${icon('check')}소유 신청 보내기</button></div>
    </form>`;
}

function adminSection(item, claims) {
  const handover = item.status === 'PENDING_HANDOVER'
    ? `<button class="btn" data-action="/admin/items/${item.id}/handover" data-done="인계 완료로 처리했습니다." data-confirm="주인에게 물건을 전달했나요?">${icon('check')}인계 완료 처리</button>` : '';
  const dispose = item.status === 'STORED'
    ? `<button class="btn danger" data-action="/admin/items/${item.id}/dispose" data-done="폐기로 처리했습니다." data-confirm="이 물건을 폐기 처리할까요? 되돌릴 수 없습니다.">${icon('x')}폐기 처리</button>` : '';
  return `
    <h2>${icon('shield')}소유 신청 <span class="n">${claims.length}건</span></h2>
    ${claims.length ? claims.map((c) => `
      <div class="claim">
        ${avatar(c.claimant_name, c.claimant_id)}
        <div><b>${esc(c.claimant_name)}</b> <span class="sub" style="font-size:13px">${esc(c.claimant_email)}</span>
          <p>${esc(c.proof_text)}</p>
          <div class="sub" style="font-size:12.5px;margin-top:6px">${esc(c.created_at)} 신청${c.decided_at ? ` · ${esc(c.decided_at)} 처리` : ''}</div></div>
        ${tag(c.status, CLAIM_STATUS)}
        ${c.status === 'REQUESTED' && item.status === 'STORED' ? `<div class="actions">
          <button class="btn small" data-action="/admin/claims/${c.id}/approve" data-done="승인했습니다. 나머지 신청은 자동으로 거절되었습니다." data-confirm="${esc(c.claimant_name)} 님의 신청을 승인할까요? 나머지 신청은 거절됩니다.">${icon('check')}승인</button>
          <button class="btn small danger" data-action="/admin/claims/${c.id}/reject" data-done="거절했습니다.">${icon('x')}거절</button></div>` : ''}
      </div>`).join('') : emptyBox('inbox', '아직 신청이 없습니다.')}
    ${handover || dispose ? `<div class="actions" style="margin-top:16px">${handover}${dispose}</div>` : ''}`;
}
