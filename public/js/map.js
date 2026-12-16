// 지도 도우미 (Leaflet + 벡터 지도). 중심은 전북대학교.
const CAMPUS = { lat: 35.8468, lng: 127.1294, radiusKm: 3 };
// 지도: OpenFreeMap 벡터 지도(API 키 없음). 산책로·철도 점선과 행정 경계선은 지워서 깔끔하게.
// 브라우저가 WebGL 을 못 쓰면 OpenStreetMap 기본 타일로 대신 보여 준다.
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const MAP_ATTR = '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/" target="_blank">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a> contributors';
const OSM_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const HIDE_LAYER = /path|dashline|boundary|aeroway/;
// 이름을 보여 주지 않을 장소 종류 (버스 정류장, 주차장, 가게 등)
const SKIP_POI_LIST = ['bus', 'parking', 'shop', 'lift_gate', 'atm', 'bicycle_rental', 'cafe', 'restaurant', 'post'];
// 병원·식당 등은 이름에 '전북대'·'후생관'이 들어갈 때만 (대학병원, 학생식당)
const CAMPUS_ONLY_LIST = ['hospital', 'doctors', 'dentist', 'pharmacy', 'grocery', 'clothing_store', 'fuel', 'hairdresser', 'fast_food'];
const SKIP_POI = new RegExp(`^(${SKIP_POI_LIST.join('|')})$`);
const CAMPUS_ONLY = new RegExp(`^(${CAMPUS_ONLY_LIST.join('|')})$`);
// 캠퍼스 범위 (이 안의 건물 이름만 지도에 보여 줌)
const CAMPUS_AREA = { type: 'Polygon', coordinates: [[[127.1235, 35.8405], [127.1485, 35.8405], [127.1485, 35.8535], [127.1235, 35.8535], [127.1235, 35.8405]]] };
const KO_NAME = ['coalesce', ['get', 'name:ko'], ['get', 'name:nonlatin'], ['get', 'name']];

// 받아 온 지도 스타일을 서비스 톤에 맞게 손질
function cleanStyle(style) {
  style.layers = style.layers.filter((l) => !HIDE_LAYER.test(l.id) && !(l.paint && l.paint['line-dasharray']));
  for (const l of style.layers) {
    if (l.id === 'background') l.paint['background-color'] = '#f6f6f0';
    if (l.id === 'water') l.paint['fill-color'] = '#d3e6e6';
    if (l.id === 'park') l.paint['fill-color'] = '#e7e9d3';
    if (l.id === 'building') l.paint['fill-color'] = '#ecebe1';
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
  // 건물·장소 이름 라벨 (원래 스타일에는 없음). 버스 정류장·가게 같은 건 빼고 진하게
  const at = style.layers.findIndex((l) => l.id === 'label_other');
  style.layers.splice(at < 0 ? style.layers.length : at, 0, {
    id: 'poi-name', type: 'symbol', source: 'openmaptiles', 'source-layer': 'poi', minzoom: 15,
    filter: ['all', ['has', 'name'], ['within', CAMPUS_AREA],
      ['!', ['match', ['get', 'class'], SKIP_POI_LIST, true, false]],
      ['any', ['in', '전북대', ['get', 'name']], ['in', '후생관', ['get', 'name']], ['!', ['match', ['get', 'class'], CAMPUS_ONLY_LIST, true, false]]]],
    // 핀과 겹치지 않게 이름은 점 아래쪽에
    layout: { 'text-field': KO_NAME, 'text-font': ['Noto Sans Bold'], 'text-size': 12.5, 'text-max-width': 8, 'text-padding': 4, 'text-anchor': 'top', 'text-offset': [0, 0.9] },
    paint: { 'text-color': '#344c4b', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 },
  });
  return style;
}

function addBaseMap(map) {
  try {
    if (!L.maplibreGL) throw new Error('no maplibre');
    const gl = L.maplibreGL({ style: { version: 8, sources: {}, layers: [] }, attribution: MAP_ATTR }).addTo(map);
    map.gl = gl.getMaplibreMap();
    gl.getMaplibreMap().setStyle(STYLE_URL, { transformStyle: (_, next) => cleanStyle(next) });
  } catch {
    L.tileLayer(OSM_URL, { attribution: OSM_ATTR, maxZoom: 19, className: 'tiles-osm' }).addTo(map);
  }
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

// 핀 근처의 건물·장소 이름 찾기 (지도에 이미 받아 온 벡터 타일의 POI 에서, 150m 안쪽 가장 가까운 것)
// 장소 이름과 핀 위치가 어긋나지 않게 등록 화면에서 이름을 제안하는 데 쓴다.
function nearbyPlace(map, p, maxKm = 0.15) {
  if (!map.gl || !map.gl.getSource('openmaptiles')) return null;
  let best = null;
  for (const f of map.gl.querySourceFeatures('openmaptiles', { sourceLayer: 'poi' })) {
    const name = f.properties['name:ko'] || f.properties.name;
    const cls = f.properties.class || '';
    const keep = !SKIP_POI.test(cls) && (/전북대|후생관/.test(name || '') || !CAMPUS_ONLY.test(cls));
    if (!name || !keep || f.geometry.type !== 'Point') continue;
    const [lng, lat] = f.geometry.coordinates;
    const d = distanceKm(p, { lat, lng });
    if (d <= maxKm && (!best || d < best.d)) best = { name, d };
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
