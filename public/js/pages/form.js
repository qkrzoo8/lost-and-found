// 분실물 등록: 사진(선택) + 정보 입력
function newItemPage() {
  if (!session.user) return go('#/login');
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  let photo = null; // 줄인 사진 data URL

  app.innerHTML = `
    ${pageHead('plus', '분실물 등록', '분실물 등록', '주운 물건을 등록하면 주인이 목록에서 찾아 소유 신청을 할 수 있어요.')}
    <div id="msg"></div>
    <form id="item-form" class="split">
      <div>
        <label class="dropzone" id="drop">
          <input type="file" name="file" accept="image/jpeg,image/png,image/webp">
          <div id="drop-empty"><div class="big">${icon('camera')}</div><b style="color:var(--text)">사진 올리기</b><div style="font-size:13px">눌러서 고르거나 끌어다 놓으세요<br>JPG·PNG·WEBP</div></div>
        </label>
        <p class="sub" style="font-size:12.5px;margin-top:8px">학생증 번호처럼 개인정보가 보이는 부분은 가리고 찍어 주세요.</p>
      </div>
      <div class="stack" style="display:grid;gap:16px">
        <div class="form-grid">
          <label class="field full">물건 이름<input name="title" required maxlength="60" placeholder="예: 검은색 반지갑"></label>
          <label class="field">종류<select name="category" required>${CATEGORIES.map((c) => `<option>${c}</option>`).join('')}</select></label>
          <label class="field">습득 날짜<input type="date" name="found_at" required value="${today}" max="${today}"></label>
          <label class="field full">습득 장소<input name="found_place" required maxlength="100" placeholder="예: 중앙도서관 3층 열람실"></label>
          <label class="field full">공개 설명 <span class="hint">누구나 볼 수 있어요</span><textarea name="description" maxlength="500" placeholder="색, 크기, 브랜드 등"></textarea></label>
          <label class="field full">숨긴 특징 <span class="hint">주인 확인용 · 관리자와 나만 볼 수 있어요</span>
            <textarea name="secret_detail" required maxlength="300" placeholder="예: 안쪽에 노란 포스트잇"></textarea></label>
        </div>
        <div><button class="btn" type="submit">${icon('check')}등록하기</button></div>
      </div>
    </form>`;

  const form = document.getElementById('item-form');
  const drop = document.getElementById('drop');
  async function usePhoto(file) {
    if (!file) return;
    try {
      photo = await shrinkPhoto(file);
      drop.querySelector('img')?.remove();
      drop.insertAdjacentHTML('beforeend', `<img src="${photo}" alt="고른 사진 미리보기">`);
      document.getElementById('drop-empty').hidden = true;
      if (!drop.querySelector('.change')) drop.insertAdjacentHTML('beforeend', `<span class="btn small ghost change">${icon('camera')}바꾸기</span>`);
    } catch (err) { showError(err.message); }
  }
  form.file.onchange = () => usePhoto(form.file.files[0]);
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); usePhoto(e.dataTransfer.files[0]); };

  form.onsubmit = (e) => submit(e, async () => {
    const { file, ...fields } = formData(form);
    const item = await api('POST', '/items', { ...fields, photo });
    go(`#/items/${item.id}`, '분실물을 등록했습니다.');
  });
}
