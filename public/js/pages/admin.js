// 관리자: 확인할 신청이 있는 물건, 인계 대기 물건을 모아서 보여 준다
async function adminPage() {
  if (session.user?.role !== 'ADMIN') return go('#/');
  const [items, stats, flags] = await Promise.all([api('GET', '/items'), api('GET', '/admin/stats'), api('GET', '/admin/claim-reports')]);
  const openFlags = flags.filter((r) => r.status === 'OPEN');
  const count = (s) => items.filter((it) => it.status === s).length;
  const waiting = items.filter((it) => it.status === 'STORED' && it.request_count > 0);
  const handover = items.filter((it) => it.status === 'PENDING_HANDOVER');
  const due = items.filter((it) => it.dispose_soon);

  app.innerHTML = `
    ${pageHead('관리자', '학생지원팀 관리', '소유 신청을 확인해 승인하고, 주인에게 전달한 물건은 인계 완료로 처리하세요.')}
    <div id="msg">${msgBox(takeFlash(), 'ok')}</div>
    <div class="stats">
      <div class="stat dark"><b>${count('STORED')}</b><span>보관 중</span></div>
      <div class="stat lime"><b>${count('PENDING_HANDOVER')}</b><span>인계 대기</span></div>
      <div class="stat sky"><b>${count('HANDED_OVER')}</b><span>인계 완료</span></div>
      <div class="stat"><b>${count('DISPOSED')}</b><span>폐기</span></div>
    </div>
    ${statsPanel(stats)}
    <h2>허위 신청 신고 <span class="n">${openFlags.length}</span></h2>
    <p class="sub" style="margin:-6px 0 12px">습득자가 수상하다고 신고한 신청이에요. 허위로 확인하면 신청이 거절되고, 두 번 확인된 학생은 더 신청할 수 없어요.</p>
    ${flags.length ? `<div class="rows">${flags.slice(0, 8).map(flagRow).join('')}</div>` : emptyBox('flag', '신고된 신청이 없습니다.')}
    <h2>확인할 신청이 있는 물건 <span class="n">${waiting.length}</span></h2>
    ${waiting.length ? `<div class="rows">${waiting.map(itemRow).join('')}</div>` : emptyBox('check', '확인할 신청이 없습니다.')}
    <h2>인계 대기 <span class="n">${handover.length}</span></h2>
    ${handover.length ? `<div class="rows">${handover.map(itemRow).join('')}</div>` : emptyBox('box', '인계 대기 중인 물건이 없습니다.')}
    <h2>폐기 예정 <span class="n">${due.length}</span></h2>
    <p class="sub" style="margin:-6px 0 12px">보관 기한이 지났는데 주인이 나타나지 않은 물건이에요. 상세 화면에서 폐기 처리할 수 있어요.</p>
    ${due.length ? `<div class="rows">${due.map(itemRow).join('')}</div>` : emptyBox('check', '보관 기한이 지난 물건이 없습니다.')}`;
  bindActions();
}

// 허위 신청 신고 한 줄: 신고 이유, 신청 내용, 처리 버튼
const FLAG_STATUS = { OPEN: '확인 전', CONFIRMED: '허위 확인', DISMISSED: '문제없음' };
function flagRow(r) {
  const done = r.status !== 'OPEN';
  return `
    <div class="row-card flag${done ? ' done' : ''}">
      <div class="txt"><a href="#/items/${r.item_id}"><strong>${esc(r.item_title)}</strong></a>
        <span class="sub" style="font-size:13px">신청자 <b>${esc(r.claimant_name)}</b>${r.claimant_false_count ? ` · 허위 확인 ${r.claimant_false_count}회` : ''} · 신고 ${esc(r.reporter_name)}</span>
        <span class="sub" style="font-size:13px">신고 이유: ${esc(r.reason)}</span>
        <span class="sub" style="font-size:12.5px">신청 내용: ${esc(r.proof_text)}</span></div>
      <div class="side"><span class="tag t-${r.status}">${FLAG_STATUS[r.status]}</span>
        ${done ? '' : `<button class="btn small danger" data-action="/admin/claim-reports/${r.id}/resolve" data-body='{"action":"confirm"}' data-done="허위 신청으로 처리했습니다." data-confirm="허위 신청으로 확인할까요? 신청이 거절됩니다.">허위 맞음</button>
        <button class="btn small ghost" data-action="/admin/claim-reports/${r.id}/resolve" data-body='{"action":"dismiss"}' data-done="문제없음으로 처리했습니다.">문제없음</button>`}</div>
    </div>`;
}

// 통계: 월별 등록·인계 막대, 반환율, 종류별 개수
function statsPanel(s) {
  const max = Math.max(1, ...s.monthly.map((m) => Math.max(m.registered, m.returned)));
  const bars = s.monthly.map((m) => `
    <div class="bar-col" title="${m.month} 등록 ${m.registered}건 · 인계 ${m.returned}건">
      <div class="bars"><i class="reg" style="height:${(m.registered / max) * 100}%"></i><i class="ret" style="height:${(m.returned / max) * 100}%"></i></div>
      <small>${Number(m.month.slice(5))}월</small>
    </div>`).join('');
  const catMax = Math.max(1, ...s.by_category.map((c) => c.n));
  return `
    <h2>${icon('chart')}통계</h2>
    <div class="stats-grid">
      <div class="panel">
        <div class="card-head"><h3>월별 등록 · 인계</h3><span class="legend"><i class="reg"></i>등록 <i class="ret"></i>인계 완료</span></div>
        <div class="bar-chart">${bars}</div>
      </div>
      <div class="panel rate">
        <h3>반환율</h3>
        <b>${s.return_rate === null ? '-' : `${s.return_rate}%`}</b>
        <p class="sub">처리가 끝난 물건(인계 완료 ${s.by_status.HANDED_OVER} · 폐기 ${s.by_status.DISPOSED}) 가운데 주인에게 돌아간 비율</p>
        <p class="sub">찾고 있는 분실 신고 <b class="n">${s.open_reports}건</b></p>
      </div>
      <div class="panel">
        <h3>종류별</h3>
        <ul class="cat-bars">${s.by_category.map((c) => `<li><span>${esc(c.category)}</span><i style="width:${(c.n / catMax) * 100}%"></i><b>${c.n}</b></li>`).join('') || '<li class="sub">아직 없어요</li>'}</ul>
      </div>
    </div>`;
}
