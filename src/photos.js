// 분실물 사진: 화면에서 보낸 data URL(data:image/jpeg;base64,...)을 검사해서 DB에 저장
const { ApiError } = require('./errors');

const MAX_PHOTO_BYTES = 2 * 1024 * 1024; // 2MB

// 파일 앞부분(매직 넘버)으로 진짜 이미지인지 확인한다. 확장자나 MIME 이름만 믿지 않는다.
const SIGNATURES = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/webp': (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP',
};

function parsePhoto(dataUrl) {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!match) throw new ApiError(400, 'INVALID_PHOTO', '사진은 JPG, PNG, WEBP 형식만 올릴 수 있습니다.');
  const [, mime, base64] = match;
  const data = Buffer.from(base64, 'base64');
  if (data.length > MAX_PHOTO_BYTES) throw new ApiError(400, 'PHOTO_TOO_LARGE', '사진은 2MB 이하만 올릴 수 있습니다.');
  if (!SIGNATURES[mime](data)) throw new ApiError(400, 'INVALID_PHOTO', '사진 파일이 올바르지 않습니다.');
  return { mime, data };
}

function createPhotos(db) {
  function save(itemId, dataUrl) {
    const { mime, data } = parsePhoto(dataUrl);
    // 이미 사진이 있으면 바꾼다 (물건당 1장)
    db.prepare(`INSERT INTO item_photos (item_id, mime, data) VALUES (?, ?, ?)
      ON CONFLICT(item_id) DO UPDATE SET mime = excluded.mime, data = excluded.data, updated_at = datetime('now')`)
      .run(itemId, mime, data);
  }

  function get(itemId) {
    const row = db.prepare('SELECT mime, data, updated_at FROM item_photos WHERE item_id = ?').get(itemId);
    if (!row) throw new ApiError(404, 'PHOTO_NOT_FOUND', '사진이 없습니다.');
    return row;
  }

  return { save, get, parsePhoto };
}

module.exports = { createPhotos, MAX_PHOTO_BYTES };
