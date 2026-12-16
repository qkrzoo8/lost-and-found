// 지도: 위치가 있는 분실물을 지도 핀으로 보여 주고, 왼쪽 목록과 함께 움직인다
async function mapPage(params) {
  const status = params.get('status') ?? 'STORED';
  const items = (await api('GET', `/items${status ? `?status=${status}` : ''}`)).filter((it) => it.found_lat !== null);
  const chips = [['STORED', '보관 중'], ['PENDING_HANDOVER', '인계 대기'], ['', '전체']].map(([v, name]) =>
    `<a href="#/map?status=${v}" class="${v === status ? 'on' : ''}">${name}</a>`).join('');

  app.innerHTML = `
    ${pageHead('지도', '어디서 주웠을까?', '전북대학교 캠퍼스에서 분실물이 발견된 곳이에요. 핀을 누르면 물건을 볼 수 있어요.')}
    <div class="chips">${chips}</div>
    <div class="map-page">
      <div class="map-list" id="map-list">
        ${items.length ? items.map((it) => `
          <button class="map-row" data-id="${it.id}">
            <span class="thumb">${photoOf(it)}</span>
            <span class="txt" style="min-width:0;display:grid;gap:2px"><b class="one" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.title)}</b>
              <span class="meta">${icon('pin')}<span>${esc(it.found_place)}</span></span>
              <span>${tag(it.status, ITEM_STATUS)}</span></span>
          </button>`).join('') : emptyBox('map', '지도에 표시할 분실물이 없습니다.')}
      </div>
      <div class="map-big" id="big-map"></div>
    </div>`;

  const map = createMap(document.getElementById('big-map'), { zoom: 16 });
  const markers = {};
  for (const it of items) {
    markers[it.id] = L.marker([it.found_lat, it.found_lng], { icon: pinIcon(it.status) })
      .addTo(map)
      .bindPopup(`<a class="pop" href="#/items/${it.id}"><span class="thumb">${photoOf(it)}</span>
        <span><b>${esc(it.title)}</b><br><span class="sub" style="font-size:12.5px">${esc(it.found_place)} · ${esc(it.found_at)}</span></span></a>`);
  }
  if (items.length) map.fitBounds(L.latLngBounds(items.map((it) => [it.found_lat, it.found_lng])).pad(0.3), { maxZoom: 17 });

  // 왼쪽 목록을 누르면 그 핀으로 이동
  document.querySelectorAll('.map-row').forEach((row) => {
    row.onclick = () => {
      const m = markers[row.dataset.id];
      document.querySelectorAll('.map-row').forEach((r) => r.classList.toggle('on', r === row));
      map.flyTo(m.getLatLng(), 18, { duration: 0.6 });
      m.openPopup();
      if (window.innerWidth <= 900) document.getElementById('big-map').scrollIntoView({ behavior: 'smooth' });
    };
  });
}
