// QR 분실 예방 스티커
// #/tags  : 내 물건에 붙일 QR 만들기·인쇄, 주운 사람이 남긴 기록 보기
// #/t/코드 : QR을 찍은 사람이 보는 화면. 주인에게 "주웠어요" 알림을 보낸다 (주인 정보는 보이지 않음)
async function tagsPage() {
  if (!session.user) return go('#/login');
  const tags = await api('GET', '/my/tags');
  const active = tags.filter((t) => t.status === 'ACTIVE');
  app.innerHTML = `
    ${pageHead('내 물품', '나의 물품 사전 등록', '자주 들고 다니는 물건을 미리 등록하세요. 같은 종류의 비슷한 물건이 들어오면 알림이 오고, QR 스티커를 붙여 두면 주운 사람이 찍어서 바로 알려 줄 수 있어요(내 이름·연락처는 보이지 않아요).')}
    <div id="msg">${msgBox(takeFlash(), 'ok')}</div>
    <form class="panel tag-new" data-action-form="/tags" data-done="QR 스티커를 만들었어요. 인쇄해서 물건에 붙이세요.">
      <label class="field">물건 이름<input name="label" required maxlength="40" placeholder="예: 파란 텀블러, 에어팟 프로"></label>
      <label class="field" style="flex:0 0 150px">종류<select name="category"><option value="">고르지 않음</option>${CATEGORIES.map((c) => `<option>${c}</option>`).join('')}</select></label>
      <label class="field">나만 아는 특징 <span class="hint">나에게만 보여요</span><input name="features" maxlength="200" placeholder="예: 케이스에 고양이 스티커"></label>
      <button class="btn">${icon('qr')}등록하고 QR 만들기</button>
    </form>
    <h2>내 스티커 <span class="n">${active.length}</span></h2>
    ${tags.length ? `<div class="tag-grid">${tags.map(tagCard).join('')}</div>`
      : emptyBox('qr', '아직 만든 QR 스티커가 없어요.<br>위에서 물건 이름을 적고 만들어 보세요.')}`;
  bindActions();
  document.querySelectorAll('[data-print]').forEach((b) => { b.onclick = () => printTag(b.dataset.print, b.dataset.label); });
}

function tagCard(t) {
  const on = t.status === 'ACTIVE';
  return `
    <div class="tag-card${on ? '' : ' off'}">
      <img src="/api/t/${encodeURIComponent(t.code)}/qr.svg" alt="${esc(t.label)} QR 코드" width="120" height="120">
      <div class="tag-body">
        <strong>${esc(t.label)}</strong>
        <span class="sub" style="font-size:12.5px">${on ? '켜짐' : '꺼짐'}${t.category ? ` · ${esc(t.category)}` : ''} · ${esc(t.created_at.slice(0, 10))} 등록</span>
        ${t.features ? `<span class="sub" style="font-size:12.5px">${icon('lock')} ${esc(t.features)}</span>` : ''}
        ${t.reports.length ? `<ul class="tag-reports">${t.reports.map((r) => `<li><b>${esc(r.finder_name)}</b> · ${esc(r.created_at.slice(5, 16))}${r.place ? ` · ${esc(r.place)}` : ''}<br>${esc(r.message)}</li>`).join('')}</ul>`
          : '<span class="sub" style="font-size:12.5px">아직 주웠다는 알림이 없어요.</span>'}
        ${on ? `<div class="row-btns"><button type="button" class="btn small" data-print="${esc(t.code)}" data-label="${esc(t.label)}">인쇄</button>
          <button class="btn small ghost" data-action="/tags/${t.id}/deactivate" data-done="스티커를 껐어요." data-confirm="이 QR을 끌까요? 끈 QR은 찍어도 알림이 오지 않아요.">끄기</button></div>` : ''}
      </div>
    </div>`;
}

// 스티커 인쇄: 새 창에 QR과 안내 문구만 띄워 인쇄
function printTag(code, label) {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(`<title>QR 스티커</title><style>body{font-family:sans-serif;display:flex;flex-wrap:wrap;gap:16px;padding:16px}
    .s{width:52mm;border:1px dashed #999;border-radius:8px;padding:8px;text-align:center;font-size:10pt}img{width:40mm;height:40mm}</style>
    ${Array.from({ length: 6 }, () => `<div class="s"><img src="/api/t/${encodeURIComponent(code)}/qr.svg"><div><b>주우셨나요?</b><br>찍어서 주인에게 알려 주세요<br><small>대동분실지도 · ${esc(label)}</small></div></div>`).join('')}
    <script>window.onload=()=>window.print()<\/script>`);
  w.document.close();
}

async function tagScanPage(code) {
  const tag = await api('GET', `/t/${encodeURIComponent(code)}`);
  const user = session.user;
  setCrumb('QR 스티커');
  let body;
  if (!tag.active) body = `<p>주인이 꺼 둔 QR이에요. 물건을 <a href="#/new">분실물로 등록</a>해 주시면 주인이 찾을 수 있어요.</p>`;
  else if (tag.mine) body = '<p>내 QR 스티커예요. 누가 이 QR을 찍어 알리면 알림이 와요.</p>';
  else if (!user) body = `<p>주인에게 알리려면 로그인해 주세요. 주인의 이름과 연락처는 보이지 않고, 내가 남긴 말만 전달돼요.</p>
    <a class="btn" href="#/login">${icon('user')}로그인하고 알리기</a>`;
  else body = `
    <form class="stack" data-action-form="/t/${encodeURIComponent(code)}/found" data-done="주인에게 알렸어요. 고마워요!">
      <label class="field">주운 곳 <span class="hint">선택</span><input name="place" maxlength="100" placeholder="예: 중앙도서관 1층 로비"></label>
      <label class="field">주인에게 남길 말<textarea name="message" required minlength="5" maxlength="300" placeholder="예: 1층 안내 데스크에 맡겨 둘게요"></textarea></label>
      <button class="btn">${icon('send')}주인에게 알리기</button>
    </form>`;
  app.innerHTML = `
    <div id="msg">${msgBox(takeFlash(), 'ok')}</div>
    <section class="panel tag-scan">
      <span class="mark-big">${icon('logo')}</span>
      <h1>${esc(tag.label)}</h1>
      <p class="sub">대동분실지도에 등록된 물건이에요.</p>
      ${body}
    </section>`;
  bindActions();
}
