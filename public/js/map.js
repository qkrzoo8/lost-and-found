// 지도 도우미 (Leaflet + 벡터 지도). 중심은 전북대학교.
const CAMPUS = { lat: 35.8468, lng: 127.1294, radiusKm: 3 };
// 지도: OpenFreeMap 벡터 지도(API 키 없음). 산책로·철도 점선과 행정 경계선은 지워서 깔끔하게.
// 브라우저가 WebGL 을 못 쓰면 OpenStreetMap 기본 타일로 대신 보여 준다.
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const MAP_ATTR = '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/" target="_blank">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors';
const OSM_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const HIDE_LAYER = /path|dashline|boundary|aeroway/;
const KO_NAME = ['coalesce', ['get', 'name:ko'], ['get', 'name:nonlatin'], ['get', 'name']];

// 받아 온 지도 스타일을 서비스 톤에 맞게 손질
function cleanStyle(style) {
  // 점선은 지우되, 큰 도로 테두리(실선인데 dasharray 가 [12,0] 으로 들어 있음)는 남긴다
  style.layers = style.layers.filter((l) => !HIDE_LAYER.test(l.id) && !(l.paint && l.paint['line-dasharray'] && l.id !== 'highway_major_casing'));
  // 색은 학교 캠퍼스 안내도 느낌으로: 연한 초록 녹지, 회색 도로, 흰 건물
  const COLORS = {
    background: ['background-color', '#eef0e6'],
    park: ['fill-color', '#cfe2b6'],
    landcover_wood: ['fill-color', '#bcd89e'],
    water: ['fill-color', '#a9d3df'],
    landuse_residential: ['fill-color', '#eceee5'],
    building: ['fill-color', '#fbfbf6'],
    highway_path: ['line-color', '#dfe2da'],
    highway_minor: ['line-color', '#d3d6d0'],
    highway_major_casing: ['line-color', '#b9bdb6'],
    highway_major_inner: ['line-color', '#d9dcd6'],
    highway_motorway_inner: ['line-color', '#d9dcd6'],
    highway_motorway_casing: ['line-color', '#b9bdb6'],
  };
  for (const l of style.layers) {
    if (COLORS[l.id]) l.paint[COLORS[l.id][0]] = COLORS[l.id][1];
    if (l.id === 'building') l.paint['fill-outline-color'] = '#c9ccc0';
    if (l.id === 'landcover_wood') l.paint['fill-opacity'] = 1;
    if (l.id === 'highway_major_casing') delete l.paint['line-dasharray'];
    // 이름은 한국어 우선
    const text = l.layout && l.layout['text-field'];
    if (text && !String(JSON.stringify(text)).includes('ref')) l.layout['text-field'] = KO_NAME;
    // 도로 이름(중도로, 공학로 …)은 옅게: 건물 이름이 먼저 눈에 들어오도록
    if (l.id.startsWith('highway-name')) {
      l.paint['text-color'] = '#b9bdb8';
      l.paint['text-halo-color'] = 'rgba(255,255,255,.6)';
      l.layout['text-size'] = 11;
    }
  }
  // 잔디·논밭(연두)과 대학 부지(아주 연한 초록)를 건물 아래에 깐다 (원래 스타일에는 없음)
  const under = style.layers.findIndex((l) => l.id === 'building');
  style.layers.splice(under, 0,
    { id: 'campus-ground', type: 'fill', source: 'openmaptiles', 'source-layer': 'landuse', filter: ['match', ['get', 'class'], ['university', 'college', 'school'], true, false], paint: { 'fill-color': '#e7ecdb' } },
    { id: 'grass', type: 'fill', source: 'openmaptiles', 'source-layer': 'landcover', filter: ['match', ['get', 'class'], ['grass', 'farmland', 'wood'], true, false], paint: { 'fill-color': '#c6dfa8' } },
    { id: 'pitch', type: 'fill', source: 'openmaptiles', 'source-layer': 'landuse', filter: ['match', ['get', 'class'], ['pitch', 'stadium', 'playground'], true, false], paint: { 'fill-color': '#b7d99a' } });
  // 원래 지도의 가게·정류장 이름(POI)은 숨긴다: 건물 이름은 학교 안내도 목록으로 따로 그림
  style.layers = style.layers.filter((l) => l['source-layer'] !== 'poi');
  return style;
}

function addBaseMap(map) {
  try {
    if (!L.maplibreGL) throw new Error('no maplibre');
    const gl = L.maplibreGL({ style: { version: 8, sources: {}, layers: [] }, attribution: MAP_ATTR }).addTo(map);
    map.gl = gl.getMaplibreMap();
    map.gl.setStyle(STYLE_URL, { transformStyle: (_, next) => cleanStyle(next) });
    // 스타일이 다 받아지면 건물 이름 레이어를 얹는다 (한 번만)
    map.gl.on('idle', () => addPlaceLabels(map.gl));
  } catch {
    L.tileLayer(OSM_URL, { attribution: OSM_ATTR, maxZoom: 19, className: 'tiles-osm' }).addTo(map);
  }
}

// 캠퍼스 건물 목록 (학교 공식 캠퍼스 안내도의 이름·번호, public/places.json)
let CAMPUS_PLACES = [];
const placesReady = fetch('/places.json').then((r) => r.json()).then((list) => { CAMPUS_PLACES = list; }).catch(() => {});

// 안내도에 있는 건물 이름만 지도에 진하게 (핀과 겹치지 않게 점 아래쪽)
async function addPlaceLabels(gl) {
  await placesReady;
  if (!CAMPUS_PLACES.length || !gl.isStyleLoaded() || gl.getSource('campus-places')) return;
  gl.addSource('campus-places', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: CAMPUS_PLACES.map((p) => ({ type: 'Feature', properties: { name: p.name }, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } })) },
  });
  gl.addLayer({
    id: 'campus-places', type: 'symbol', source: 'campus-places', minzoom: 14,
    // 자리가 없으면 위·왼쪽·오른쪽으로 옮겨서라도 이름이 보이게 (겹쳐서 숨는 건물 줄이기)
    layout: {
      'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 14, 11, 16, 12.5],
      'text-max-width': 7, 'text-padding': 1, 'text-variable-anchor': ['top', 'bottom', 'left', 'right'], 'text-radial-offset': 0.8,
    },
    paint: { 'text-color': '#344c4b', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 },
  });
}

// 히트맵: 분실물이 많이 나온 곳을 색 농도로. 벡터 지도가 있으면 MapLibre heatmap 레이어,
// 없으면(OSM 대체 지도) 반투명 원을 겹쳐 그린다.
function setHeat(map, points, on) {
  const gl = map.gl;
  if (gl) {
    const apply = () => {
      if (!gl.getSource('heat')) {
        gl.addSource('heat', { type: 'geojson', data: { type: 'FeatureCollection', features: points.map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } })) } });
        gl.addLayer({
          id: 'heat', type: 'heatmap', source: 'heat',
          paint: {
            'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 12, 22, 15, 48, 17, 90],
            'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 12, 1.2, 17, 2.4],
            'heatmap-opacity': 0.85,
            // 팔레트 안에서: 투명 → 터키석 → 스프링 → 코랄
            'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'],
              0, 'rgba(140,190,191,0)', 0.25, 'rgba(140,190,191,.55)', 0.55, 'rgba(223,224,195,.85)', 0.8, 'rgba(229,118,92,.9)', 1, 'rgb(196,80,56)'],
          },
        }, gl.getLayer('campus-places') ? 'campus-places' : undefined);
      }
      gl.setLayoutProperty('heat', 'visibility', on ? 'visible' : 'none');
    };
    if (gl.isStyleLoaded()) apply(); else gl.once('idle', apply);
    return;
  }
  map._heatCircles?.forEach((c) => c.remove());
  map._heatCircles = on ? points.map((p) => L.circle([p.lat, p.lng], { radius: 60, stroke: false, fillColor: '#e5765c', fillOpacity: 0.18 }).addTo(map)) : [];
}

function createMap(el, { zoom = 16, interactive = true } = {}) {
  const map = L.map(el, {
    center: [CAMPUS.lat, CAMPUS.lng], zoom, minZoom: 13, maxZoom: 19,
    zoomControl: interactive, dragging: interactive, scrollWheelZoom: interactive, doubleClickZoom: interactive, touchZoom: interactive,
    // 전북대에서 너무 멀리 끌고 가지 못하게
    maxBounds: L.latLng(CAMPUS.lat, CAMPUS.lng).toBounds(CAMPUS.radiusKm * 2600),
  });
  addBaseMap(map);
  return map;
}

// 상태별 색의 물방울 모양 핀
const PIN_COLORS = { STORED: '#8cbebf', PENDING_HANDOVER: '#e5765c', HANDED_OVER: '#344c4b', DISPOSED: '#c9cab0' };
function pinIcon(status = 'STORED', active = false) {
  const fill = PIN_COLORS[status] || PIN_COLORS.STORED;
  const size = active ? 1.25 : 1;
  return L.divIcon({
    className: 'pin',
    iconSize: [34 * size, 44 * size],
    iconAnchor: [17 * size, 44 * size],
    popupAnchor: [0, -40 * size],
    html: `<svg viewBox="0 0 34 44" style="width:${34 * size}px;height:${44 * size}px"><path d="M17 43C17 43 3 27 3 17a14 14 0 0 1 28 0c0 10-14 26-14 26z" fill="${fill}" stroke="#ffffff" stroke-width="2.4"/><circle cx="17" cy="17" r="5.5" fill="#ffffff"/></svg>`,
  });
}

// 두 좌표 사이 거리(km) — 서버와 같은 하버사인 공식 (화면에서 미리 알려 주기용)
function distanceKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// 핀 근처의 건물 이름 찾기 (캠퍼스 안내도 목록에서 150m 안쪽 가장 가까운 것)
// 장소 이름과 핀 위치가 어긋나지 않게 등록 화면에서 이름을 제안하는 데 쓴다.
function nearbyPlace(map, p, maxKm = 0.15) {
  let best = null;
  for (const place of CAMPUS_PLACES) {
    const d = distanceKm(p, place);
    if (d <= maxKm && (!best || d < best.d)) best = { name: place.name, d };
  }
  return best;
}

// 핀을 꽂은 뒤 '근처: ○○ [장소에 넣기]' 안내. 장소 칸이 비어 있으면 바로 채운다.
function suggestPlace(map, p, input, box) {
  const near = nearbyPlace(map, p);
  if (!near) { box.innerHTML = ''; return; }
  if (!input.value.trim()) input.value = near.name;
  box.innerHTML = `<span>${icon('pin')}근처: <b>${esc(near.name)}</b> (${Math.round(near.d * 1000)}m)</span>
    <button type="button" class="btn small ghost">장소에 넣기</button>`;
  box.querySelector('button').onclick = () => { input.value = near.name; input.focus(); };
}
