// 지도 도우미 (Leaflet + OpenStreetMap). 중심은 전북대학교.
const CAMPUS = { lat: 35.8468, lng: 127.1294, radiusKm: 3 };
const TILE_URL = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
const TILE_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>';

function createMap(el, { zoom = 16, interactive = true } = {}) {
  const map = L.map(el, {
    center: [CAMPUS.lat, CAMPUS.lng], zoom, minZoom: 13, maxZoom: 19,
    zoomControl: interactive, dragging: interactive, scrollWheelZoom: interactive, doubleClickZoom: interactive, touchZoom: interactive,
    // 전북대에서 너무 멀리 끌고 가지 못하게
    maxBounds: L.latLng(CAMPUS.lat, CAMPUS.lng).toBounds(CAMPUS.radiusKm * 2600),
  });
  L.tileLayer(TILE_URL, { attribution: TILE_ATTR, subdomains: 'abcd', maxZoom: 19 }).addTo(map);
  // 허용 범위(3km)를 옅은 원으로 표시
  if (interactive) L.circle([CAMPUS.lat, CAMPUS.lng], { radius: CAMPUS.radiusKm * 1000, color: '#23493a', weight: 1, fillOpacity: 0.03, dashArray: '4 6' }).addTo(map);
  return map;
}

// 상태별 색의 물방울 모양 핀
const PIN_COLORS = { STORED: '#e7f1a8', PENDING_HANDOVER: '#f6c56b', HANDED_OVER: '#95b1ee', DISPOSED: '#c4c9c5' };
function pinIcon(status = 'STORED', active = false) {
  const fill = PIN_COLORS[status] || PIN_COLORS.STORED;
  const size = active ? 1.25 : 1;
  return L.divIcon({
    className: 'pin',
    iconSize: [34 * size, 44 * size],
    iconAnchor: [17 * size, 44 * size],
    popupAnchor: [0, -40 * size],
    html: `<svg viewBox="0 0 34 44" style="width:${34 * size}px;height:${44 * size}px"><path d="M17 43C17 43 3 27 3 17a14 14 0 0 1 28 0c0 10-14 26-14 26z" fill="${fill}" stroke="#364c84" stroke-width="2.4"/><circle cx="17" cy="17" r="5.5" fill="#364c84"/></svg>`,
  });
}

// 두 좌표 사이 거리(km) — 서버와 같은 하버사인 공식 (화면에서 미리 알려 주기용)
function distanceKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
