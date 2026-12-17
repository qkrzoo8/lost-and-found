// 공유 이미지: 분실물 하나를 SNS·단톡방에 올릴 수 있는 세로 카드(SVG, 1080×1350)로 만든다.
// 들어가는 것: 사진(있으면), 이름, 주운 곳, 날짜, 상태, 상세 화면 QR. 숨긴 특징은 절대 넣지 않는다.
const QRCode = require('qrcode');

const STATUS = { STORED: '주인을 찾고 있어요', PENDING_HANDOVER: '주인이 확인됐어요', HANDED_OVER: '주인에게 돌아갔어요', DISPOSED: '보관 기간이 끝났어요' };
const xml = (s) => String(s ?? '').replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
// 글자가 길면 잘라서 말줄임 (SVG 는 자동 줄바꿈이 없음)
const cut = (s, n) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));

async function shareSvg(item, photo, url) {
  const qr = await QRCode.toString(url, { type: 'svg', margin: 0, color: { dark: '#344c4b', light: '#ffffff' } });
  const qrInner = qr.replace(/^[\s\S]*?<svg[^>]*viewBox="([^"]+)"[^>]*>/, '<svg x="800" y="1090" width="200" height="200" viewBox="$1">');
  const image = photo
    ? `<image href="data:${photo.mime};base64,${photo.data.toString('base64')}" x="60" y="200" width="960" height="640" preserveAspectRatio="xMidYMid slice" clip-path="url(#r)"/>`
    : '<rect x="60" y="200" width="960" height="640" rx="40" fill="#e5f0f0"/><text x="540" y="540" font-size="44" text-anchor="middle" fill="#5f8f8f">사진 없음</text>';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350" font-family="Pretendard, 'Noto Sans KR', 'Malgun Gothic', sans-serif">
  <defs><clipPath id="r"><rect x="60" y="200" width="960" height="640" rx="40"/></clipPath></defs>
  <rect width="1080" height="1350" fill="#f6f6f1"/>
  <rect x="60" y="60" width="96" height="96" rx="28" fill="#344c4b"/>
  <g transform="translate(84 84) scale(2)" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"><path d="M3 6.5l6-2.5 6 2.5 6-2.5v13.5l-6 2.5-6-2.5-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/></g>
  <circle cx="108" cy="106" r="5" fill="#e5765c"/>
  <text x="180" y="108" font-size="40" font-weight="700" fill="#1f2a2a">대동분실지도</text>
  <text x="180" y="146" font-size="26" fill="#6b7b7b">전북대 분실물 지도</text>
  <rect x="740" y="80" width="280" height="60" rx="30" fill="${item.status === 'STORED' ? '#344c4b' : '#e5765c'}"/>
  <text x="880" y="120" font-size="26" font-weight="700" fill="#fff" text-anchor="middle">${xml(STATUS[item.status])}</text>
  ${image}
  <text x="60" y="930" font-size="64" font-weight="700" fill="#1f2a2a">${xml(cut(item.title, 18))}</text>
  <text x="60" y="1010" font-size="34" fill="#344c4b">📍 ${xml(cut(item.found_place, 26))}</text>
  <text x="60" y="1064" font-size="34" fill="#344c4b">📅 ${xml(item.found_at)} 습득 · ${xml(item.category)}</text>
  <text x="60" y="1170" font-size="38" font-weight="700" fill="#1f2a2a">혹시 내 물건인가요?</text>
  <text x="60" y="1222" font-size="30" fill="#6b7b7b">QR을 찍어 특징을 적고 소유 신청을 해 주세요.</text>
  <text x="60" y="1268" font-size="26" fill="#9aa">${xml(cut(url, 48))}</text>
  ${qrInner}
</svg>`;
}

module.exports = { shareSvg };
