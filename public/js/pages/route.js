// 이동 경로로 찾기: 오늘 지나온 길을 지도에 차례로 찍으면, 그 길 근처에서 주운 물건을 가까운 순으로 보여 준다
function routePage() {
  setCrumb('<a href="#/list">분실물 목록</a>', '이동 경로로 찾기');
  app.innerHTML = `
    <div class="head"><div><h1>이동 경로로 찾기</h1>
      <p class="sub">어디서 잃어버렸는지 모르겠다면, 오늘 지나온 길을 지도에 순서대로 눌러 보세요. 그 길 근처에서 주운 물건을 찾아 드려요.</p></div></div>
    <div id="msg"></div>
    <div class="route-wrap">
      <div>
        <div class="pick-map route-map" id="route-map" aria-label="지나온 길을 차례로 누르세요"></div>
        <div class="route-bar">
          <span id="route-count">${icon('route')} 지도에서 지나온 곳을 차례로 눌러 주세요 (2곳 이상)</span>
          <label class="field" style="flex-direction:row;align-items:center;gap:8px;margin:0">거리
            <select id="route-radius" class="select"><option value="50">50m</option><option value="100" selected>100m</option><option value="200">200m</option><option value="300">300m</option></select></label>
          <label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" id="route-all"> 끝난 물건도</label>
          <button type="button" class="btn ghost" id="route-undo">한 점 지우기</button>
          <button type="button" class="btn" id="route-go" disabled>${icon('search')}찾기</button>
        </div>
      </div>
      <div class="panel route-result" id="route-result"><p class="sub">경로를 그리고 '찾기'를 누르면 여기에 나와요.</p></div>
    </div>`;

  const map = createMap(document.getElementById('route-map'), { zoom: 16 });
  const points = [];
  const line = L.polyline([], { color: '#e5765c', weight: 5, opacity: 0.85 }).addTo(map);
  const dots = L.layerGroup().addTo(map);
  const found = L.layerGroup().addTo(map);
  const goBtn = document.getElementById('route-go');
  const redraw = () => {
    line.setLatLngs(points.map((p) => [p.lat, p.lng]));
    dots.clearLayers();
    points.forEach((p, i) => L.circleMarker([p.lat, p.lng], { radius: 6, color: '#fff', weight: 2, fillColor: i === 0 ? '#344c4b' : '#e5765c', fillOpacity: 1 }).addTo(dots));
    goBtn.disabled = points.length < 2;
    document.getElementById('route-count').innerHTML = `${icon('route')} ${points.length ? `${points.length}곳을 찍었어요` : '지도에서 지나온 곳을 차례로 눌러 주세요 (2곳 이상)'}`;
  };
  map.on('click', (e) => {
    const p = { lat: Number(e.latlng.lat.toFixed(6)), lng: Number(e.latlng.lng.toFixed(6)) };
    if (distanceKm(CAMPUS, p) > CAMPUS.radiusKm) return showError(`전북대학교에서 ${CAMPUS.radiusKm}km 안쪽만 고를 수 있어요.`);
    if (points.length >= 50) return showError('경로는 50곳까지 찍을 수 있어요.');
    points.push(p); redraw();
  });
  document.getElementById('route-undo').onclick = () => { points.pop(); redraw(); };
  goBtn.onclick = async () => {
    try {
      const radius = Number(document.getElementById('route-radius').value);
      const items = await api('POST', '/items/route-search', { points, radius_m: radius, status: document.getElementById('route-all').checked ? 'ALL' : undefined });
      found.clearLayers();
      // 경로 주변 범위를 옅게 보여 준다
      points.forEach((p) => L.circle([p.lat, p.lng], { radius, stroke: false, fillColor: '#8cbebf', fillOpacity: 0.12 }).addTo(found));
      items.forEach((it) => L.marker([it.found_lat, it.found_lng], { icon: pinIcon(it.status) })
        .bindPopup(`<a href="#/items/${it.id}"><b>${esc(it.title)}</b></a><br>경로에서 ${it.distance_m}m`).addTo(found));
      document.getElementById('route-result').innerHTML = `<h3>경로 ${radius}m 안에서 주운 물건 <span class="n">${items.length}</span></h3>
        ${items.length ? `<div class="mini-rows">${items.map((it) => `<a class="mini" href="#/items/${it.id}"><span class="thumb">${photoOf(it)}</span>
          <span class="txt"><b>${esc(it.title)}</b><span>${esc(it.found_place)} · ${esc(it.found_at)}</span></span><span class="score">${it.distance_m}m</span></a>`).join('')}</div>`
          : '<p class="sub">이 길 근처에서 주운 물건이 아직 없어요. 거리를 넓히거나 <a href="#/reports/new">분실 신고</a>를 남겨 보세요.</p>'}`;
    } catch (err) { showError(err.message); }
  };
}
