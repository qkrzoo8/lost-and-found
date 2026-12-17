// 분실 신고: "이런 물건을 잃어버렸어요" 글. 비슷한 분실물이 등록되면 알림이 온다.
async function reportsPage() {
  const user = session.user;
  const [open, mine] = await Promise.all([
    api('GET', '/reports'),
    user ? api('GET', '/my/reports') : Promise.resolve([]),
  ]);
  const write = user
    ? `<a class="btn" href="#/reports/new">${icon('plus')}분실 신고 쓰기</a>`
    : `<a class="btn" href="#/login">${icon('login')}로그인하고 신고하기</a>`;

  app.innerHTML = `
    ${pageHead('분실 신고', '분실 신고', '잃어버린 물건을 남겨 두면, 비슷한 물건이 등록될 때 알림으로 알려 드려요.', write)}
    <div id="msg">${msgBox(takeFlash(), 'ok')}</div>
    ${user ? `<h2>내 분실 신고 <span class="n">${mine.length}</span></h2>
      ${mine.length ? `<div class="report-list">${mine.map(myReport).join('')}</div>` : emptyBox('flag', '아직 남긴 분실 신고가 없어요.')}` : ''}
    <h2>찾고 있어요 <span class="n">${open.length}</span></h2>
    ${open.length ? `<div class="report-grid">${open.map((r) => reportCard(r, user)).join('')}</div>` : emptyBox('flag', '지금 찾고 있는 물건이 없어요.')}`;
  bindActions();
}

// 다른 학생이 보는 신고 카드: "봤어요" 목격자 제보 폼 (신고자 본인에게는 안 보임)
function reportCard(r, user) {
  const today = todayKst();
  const canTell = user && user.id !== r.owner_id;
  return `<div class="panel report">
    <div class="report-top"><span class="tag t-REQUESTED">${esc(r.category)}</span><small>${esc(r.lost_at)}</small></div>
    <b>${esc(r.title)}</b>
    <div class="meta">${icon('pin')}<span>${esc(r.lost_place)}</span></div>
    ${r.description ? `<p>${esc(r.description)}</p>` : ''}
    <small class="by">${esc(r.owner_name)}님이 찾고 있어요${r.sighting_count ? ` · 제보 ${r.sighting_count}건` : ''}</small>
    ${canTell ? `<details class="sighting">
      <summary>${icon('eye')}이 물건을 봤어요</summary>
      <form class="stack" data-action-form="/reports/${r.id}/sightings" data-done="제보했어요. 신고한 학생에게 알림이 갔어요.">
        <label class="field">본 곳<input name="place" required maxlength="100" placeholder="예: 학생회관 2층 의자 위"></label>
        <label class="field">본 날짜<input type="date" name="seen_at" required value="${today}" max="${today}"></label>
        <label class="field">본 내용<textarea name="note" required minlength="5" maxlength="300" placeholder="예: 검은 지갑이 의자 위에 있었어요"></textarea></label>
        <button class="btn small">${icon('send')}제보하기</button>
      </form></details>` : ''}
  </div>`;
}

function myReport(r) {
  const closed = r.status === 'CLOSED';
  const matches = r.matches.length
    ? `<div class="mini-rows">${r.matches.map((it) => `<a class="mini" href="#/items/${it.id}"><span class="thumb">${photoOf(it)}</span>
        <span class="txt"><b>${esc(it.title)}</b><span>${esc(it.found_place)} · ${esc(it.found_at)}</span></span><span class="score" title="종류·이름·위치·날짜로 계산한 유사도">${it.score}%</span></a>`).join('')}</div>`
    : `<p class="sub">${closed ? '닫은 신고예요.' : '아직 비슷한 물건이 없어요. 등록되면 알림으로 알려 드릴게요.'}</p>`;
  return `<div class="panel report mine ${closed ? 'closed' : ''}">
    <div class="report-head">
      <div><b>${esc(r.title)}</b><div class="meta">${icon('pin')}<span>${esc(r.lost_place)} · ${esc(r.lost_at)} · ${esc(r.category)}</span></div></div>
      ${closed ? '<span class="tag t-CANCELED">닫힘</span>'
        : `<button class="btn small ghost" data-action="/reports/${r.id}/close" data-done="분실 신고를 닫았어요." data-confirm="찾았거나 더 찾지 않을 건가요? 신고를 닫으면 알림이 오지 않아요.">${icon('check')}찾았어요</button>`}
    </div>
    ${closed ? '' : `<small class="sub">비슷한 물건 ${r.matches.length}개 · 유사도 높은 순</small>`}
    ${matches}
    ${r.sightings.length ? `<small class="sub">목격자 제보 ${r.sightings.length}건</small><ul class="tag-reports">${r.sightings.map((s) =>
      `<li><b>${esc(s.witness_name)}</b> · ${esc(s.seen_at)} · ${esc(s.place)}<br>${esc(s.note)}</li>`).join('')}</ul>` : ''}
  </div>`;
}

// 분실 신고 쓰기: 지도에서 잃어버린 곳을 찍으면 근처에서 주운 물건도 찾아 준다 (선택)
function newReportPage() {
  if (!session.user) return go('#/login');
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  app.innerHTML = `
    ${pageHead('분실 신고 쓰기', '분실 신고 쓰기', '잃어버린 물건의 이름과 종류를 정확히 적을수록 잘 찾아져요.')}
    <div id="msg"></div>
    <form id="report-form" class="form-wrap">
      <div>
        <div class="pick-map" id="pick-map" aria-label="잃어버린 곳을 지도에서 누르세요"></div>
        <div class="pick-help"><span id="pick-text">${icon('pin')} 잃어버린 곳을 지도에서 눌러 주세요 (선택)</span></div>
        <div class="place-hint" id="place-hint"></div>
      </div>
      <div class="panel stack">
        <div class="form-grid">
          <label class="field full">물건 이름<input name="title" required maxlength="60" placeholder="예: 검은색 반지갑"></label>
          <label class="field">종류<select name="category" required>${CATEGORIES.map((c) => `<option>${c}</option>`).join('')}</select></label>
          <label class="field">잃어버린 날짜<input type="date" name="lost_at" required value="${today}" max="${today}"></label>
          <label class="field full">잃어버린 장소<input name="lost_place" required maxlength="100" placeholder="예: 중앙도서관 근처"></label>
          <label class="field full">설명 <span class="hint">누구나 볼 수 있어요 · 주인만 아는 특징은 적지 마세요</span><textarea name="description" maxlength="500" placeholder="색, 크기, 브랜드 등"></textarea></label>
        </div>
        <div><button class="btn" type="submit">${icon('flag')}신고 남기기</button></div>
      </div>
    </form>`;
  setCrumb('<a href="#/reports">분실 신고</a>', '분실 신고 쓰기');

  let spot = null;
  const map = createMap(document.getElementById('pick-map'), { zoom: 16 });
  const marker = L.marker([CAMPUS.lat, CAMPUS.lng], { icon: pinIcon('PENDING_HANDOVER', true) });
  map.on('click', (e) => {
    const p = { lat: Number(e.latlng.lat.toFixed(6)), lng: Number(e.latlng.lng.toFixed(6)) };
    if (distanceKm(CAMPUS, p) > CAMPUS.radiusKm) return showError(`전북대학교에서 ${CAMPUS.radiusKm}km 안쪽만 고를 수 있어요.`);
    spot = p; marker.setLatLng(e.latlng).addTo(map);
    document.getElementById('pick-text').innerHTML = `${icon('check')} 잃어버린 곳을 표시했어요`;
    suggestPlace(map, p, document.getElementById('report-form').lost_place, document.getElementById('place-hint'));
  });

  const form = document.getElementById('report-form');
  form.onsubmit = (e) => submit(e, async () => {
    await api('POST', '/reports', { ...formData(form), lost_lat: spot?.lat, lost_lng: spot?.lng });
    go('#/reports', '분실 신고를 남겼어요. 비슷한 물건이 등록되면 알림으로 알려 드릴게요.');
  });
}
