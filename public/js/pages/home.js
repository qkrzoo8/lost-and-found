// 첫 화면: 가운데 캠퍼스 지도(분실물 위치가 빛나는 점) + 둘레에 떠 있는 요약 카드
async function homePage() {
  const user = session.user;
  const [items, myClaims, rooms] = await Promise.all([
    api('GET', '/items'),
    user && user.role !== 'ADMIN' ? api('GET', '/my/claims') : Promise.resolve([]),
    user ? api('GET', '/messages') : Promise.resolve([]),
  ]);
  setCrumb('홈');
  const count = (s) => items.filter((it) => it.status === s).length;
  const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
  const thisWeek = items.filter((it) => new Date(`${it.created_at.replace(' ', 'T')}Z`).getTime() > weekAgo).length;
  const recent = items.slice(0, 3);
  const waiting = items.filter((it) => it.status === 'PENDING_HANDOVER').slice(0, 3);
  const usedCats = CATEGORIES.filter((c) => items.some((it) => it.category === c));

  app.innerHTML = `
    ${msgBox(takeFlash(), 'ok')}
    <section class="home" data-panels="${homePanels()}">
      <div class="home-map" id="home-map" aria-label="전북대학교 분실물 위치 지도"></div>

      <div class="panel-ctl" role="group" aria-label="지도 위 카드 크기">
        <button type="button" data-mode="full" title="카드 크게">${icon('expand')}<span>크게</span></button>
        <button type="button" data-mode="compact" title="카드 작게">${icon('shrink')}<span>작게</span></button>
        <button type="button" data-mode="hidden" title="카드 숨기기">${icon('eyeOff')}<span>숨기기</span></button>
        <span class="ctl-sep" aria-hidden="true"></span>
        <button type="button" id="heat-btn" aria-pressed="false" title="분실물이 많이 나온 곳 보기">${icon('flame')}<span>히트맵</span></button>
      </div>
      <div class="heat-legend" id="heat-legend" hidden></div>

      <div class="float left">
        <div class="card hello">
          <div><small>보관 중인 분실물</small>
            <div class="big">${count('STORED')}<span class="up">${icon('sparkle')}이번 주 ${thisWeek}건 등록</span></div>
            ${user ? `<a class="btn" href="#/new">${icon('plus')}주운 물건 등록</a>` : `<a class="btn" href="#/list">${icon('grid')}분실물 목록 보기</a>`}</div>
          <img src="/img/campus.svg" alt="">
        </div>
        <div class="card">
          <h3>분실물 상태</h3>
          ${donut(items)}
        </div>
        <div class="card">
          <div class="card-head"><h3>최근 등록</h3><a class="link-s" href="#/list">전체 보기</a></div>
          <div class="mini-rows">${recent.map(miniRow).join('') || '<p class="sub">아직 등록된 분실물이 없어요.</p>'}</div>
        </div>
      </div>

      <div class="float right">
        <div class="card cats">
          <button class="cat on" data-cat="">${icon('grid')}<span>전체</span></button>
          ${usedCats.map((c) => `<button class="cat" data-cat="${c}">${icon(CATEGORY_ICON[c])}<span>${c.split('·')[0]}</span></button>`).join('')}
        </div>
        ${user && myClaims.length ? tracker(myClaims[0]) : ''}
        ${user ? chatCard(rooms) : ''}
        <div class="card">
          <div class="card-head"><h3>인계 대기</h3><a class="link-s" href="#/list?status=PENDING_HANDOVER">전체 보기</a></div>
          <div class="mini-rows">${waiting.map(miniRow).join('') || '<p class="sub">인계를 기다리는 물건이 없어요.</p>'}</div>
        </div>
        ${user ? '' : `<a class="card promo" href="#/list">
          <h3>잃어버린 물건,<br>캠퍼스 안에서 찾아요</h3>
          <p>사진과 위치로 확인하고 소유 신청을 보내세요.</p>
          <span class="btn lime small">목록 보기</span>
        </a>`}
      </div>
    </section>`;

  // 지도: 위치가 있는 물건마다 빛나는 점. 누르면 사진 카드가 뜬다.
  const map = createMap(document.getElementById('home-map'), { zoom: 16 });
  const placed = items.filter((it) => it.found_lat !== null);
  const markers = placed.map((it) => ({
    it,
    marker: L.marker([it.found_lat, it.found_lng], { icon: glowIcon(it.status) })
      .bindPopup(`<a class="pop" href="#/items/${it.id}"><span class="thumb">${photoOf(it)}</span>
        <span><b>${esc(it.title)}</b><br><span class="sub" style="font-size:12.5px">${esc(it.found_place)}</span><br>${tag(it.status, ITEM_STATUS)}</span></a>`)
      .addTo(map),
  }));
  if (placed.length) map.fitBounds(L.latLngBounds(placed.map((it) => [it.found_lat, it.found_lng])).pad(0.6), { maxZoom: 17 });

  // 히트맵 버튼: 점 대신 많이 나온 곳을 색 농도로 보여 주고, 많이 주운 장소 순위를 띄운다
  let heat = null;
  const heatBtn = document.getElementById('heat-btn');
  const legend = document.getElementById('heat-legend');
  heatBtn.onclick = async () => {
    const on = heatBtn.getAttribute('aria-pressed') !== 'true';
    heatBtn.setAttribute('aria-pressed', String(on));
    if (on && !heat) heat = await api('GET', '/items/heatmap');
    setHeat(map, heat?.points || [], on);
    for (const { marker } of markers) { if (on) marker.remove(); else marker.addTo(map); }
    legend.hidden = !on;
    if (on) legend.innerHTML = `<b>많이 주운 곳</b>${heat.hotspots.slice(0, 3).map((h, i) =>
      `<span><em>${i + 1}</em>${esc(h.place)} <small>${h.count}건</small></span>`).join('')}<div class="heat-bar"><small>적음</small><i></i><small>많음</small></div>`;
  };

  // 카드 크기 버튼: 크게·작게·숨기기. 고른 값은 브라우저에 저장해 새로고침해도 유지
  const home = document.querySelector('.home');
  const syncCtl = () => document.querySelectorAll('.panel-ctl button').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.mode === home.dataset.panels));
  });
  syncCtl();
  document.querySelectorAll('.panel-ctl button[data-mode]').forEach((b) => {
    b.onclick = () => {
      // 숨긴 상태에서 숨기기를 한 번 더 누르면 다시 보이기
      const mode = b.dataset.mode === 'hidden' && home.dataset.panels === 'hidden' ? 'full' : b.dataset.mode;
      home.dataset.panels = mode;
      localStorage.setItem('homePanels', mode);
      syncCtl();
      setTimeout(() => map.invalidateSize(), 260);
    };
  });

  // 종류 버튼: 지도 점을 그 종류만 남기기
  document.querySelectorAll('.cat').forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll('.cat').forEach((b) => b.classList.toggle('on', b === btn));
      for (const { it, marker } of markers) {
        const show = !btn.dataset.cat || it.category === btn.dataset.cat;
        if (show) marker.addTo(map); else marker.remove();
      }
    };
  });
}

// 빛나는 점 모양 지도 표시 (상태별 색)
function glowIcon(status) {
  return L.divIcon({ className: `glow g-${status}`, iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -14], html: '<span></span>' });
}

// 상태 비율 도넛 그래프 (SVG 원 둘레를 나눠 그림)
function donut(items) {
  const parts = [['STORED', '#8cbebf'], ['PENDING_HANDOVER', '#e5765c'], ['HANDED_OVER', '#344c4b'], ['DISPOSED', '#dfe0c3']];
  const total = items.length || 1;
  const R = 42; const C = 2 * Math.PI * R;
  let offset = 0;
  const arcs = parts.map(([s, color]) => {
    const len = (items.filter((it) => it.status === s).length / total) * C;
    const arc = `<circle r="${R}" cx="60" cy="60" fill="none" stroke="${color}" stroke-width="18" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-offset}"/>`;
    offset += len;
    return arc;
  }).join('');
  const legend = parts.map(([s, color]) => {
    const n = items.filter((it) => it.status === s).length;
    return `<li><span class="dot" style="background:${color}"></span>${ITEM_STATUS[s]}<b>${Math.round((n / total) * 100)}%</b></li>`;
  }).join('');
  return `<div class="donut"><svg viewBox="0 0 120 120" role="img" aria-label="상태 비율"><g transform="rotate(-90 60 60)">${arcs}</g>
    <text x="60" y="58" text-anchor="middle" font-size="20" font-weight="700" class="donut-n">${items.length}</text>
    <text x="60" y="76" text-anchor="middle" font-size="10" class="donut-l">전체</text></svg><ul>${legend}</ul></div>`;
}

function miniRow(it) {
  return `<a class="mini" href="#/items/${it.id}"><span class="thumb">${photoOf(it)}</span>
    <span class="txt"><b>${esc(it.title)}</b><span>${esc(it.found_place)}</span></span>${tag(it.status, ITEM_STATUS)}</a>`;
}

// 내 신청 진행 단계: 신청 → 승인 → 인계 완료
function tracker(c) {
  const step = c.status === 'REQUESTED' ? 1 : c.status === 'APPROVED' ? (c.item_status === 'HANDED_OVER' ? 3 : 2) : 0;
  const ended = step === 0;
  const dots = ['신청', '승인', '인계 완료'].map((name, i) =>
    `<li class="${i < step ? 'done' : ''} ${i === step - 1 ? 'now' : ''}"><span></span>${name}</li>`).join('');
  return `
    <a class="card track" href="#/messages/${c.id}">
      <span class="ic">${icon('box')}</span>
      <div style="min-width:0;flex:1"><small>내 신청 진행</small><b class="one">${esc(c.item_title)}</b>
        ${ended ? `<div style="margin-top:6px">${tag(c.status, CLAIM_STATUS)}</div>` : `<ol class="steps">${dots}</ol>`}</div>
    </a>`;
}

// 메시지 카드: 최근 대화방 3개 (상대 이름, 물건, 마지막 메시지, 안 읽은 수)
function chatCard(rooms) {
  const unreadAll = rooms.reduce((sum, r) => sum + r.unread, 0);
  const row = (r) => {
    const other = r.relation === '내 신청' ? r.finder_name : r.claimant_name;
    return `<a class="chat-row" href="#/messages/${r.claim_id}">
      ${avatar(other, r.claim_id)}
      <span class="txt"><b>${esc(other)} <small>· ${esc(r.item_title)}</small></b>
        <span>${r.last_body ? esc(r.last_body) : '아직 메시지가 없어요'}</span></span>
      <span class="meta">${r.last_at ? shortTime(r.last_at) : ''}${r.unread ? `<em>${r.unread}</em>` : ''}</span>
    </a>`;
  };
  return `<div class="card">
    <div class="card-head"><h3>메시지${unreadAll ? ` <span class="pill-n">${unreadAll}</span>` : ''}</h3><a class="link-s" href="#/messages">전체 보기</a></div>
    <div class="chat-rows">${rooms.slice(0, 3).map(row).join('') || '<p class="sub">아직 대화가 없어요. 소유 신청을 하면 대화방이 생겨요.</p>'}</div>
  </div>`;
}

// 지도 위 카드 표시 방식 (full | compact | hidden)
function homePanels() {
  const v = localStorage.getItem('homePanels');
  return ['full', 'compact', 'hidden'].includes(v) ? v : 'full';
}
