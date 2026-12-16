// 관리자: 확인할 신청이 있는 물건, 인계 대기 물건을 모아서 보여 준다
async function adminPage() {
  if (session.user?.role !== 'ADMIN') return go('#/');
  const items = await api('GET', '/items');
  const count = (s) => items.filter((it) => it.status === s).length;
  const waiting = items.filter((it) => it.status === 'STORED' && it.request_count > 0);
  const handover = items.filter((it) => it.status === 'PENDING_HANDOVER');

  app.innerHTML = `
    ${pageHead('관리자', '학생지원팀 관리', '소유 신청을 확인해 승인하고, 주인에게 전달한 물건은 인계 완료로 처리하세요.')}
    <div class="stats">
      <div class="stat dark"><b>${count('STORED')}</b><span>보관 중</span></div>
      <div class="stat lime"><b>${count('PENDING_HANDOVER')}</b><span>인계 대기</span></div>
      <div class="stat sky"><b>${count('HANDED_OVER')}</b><span>인계 완료</span></div>
      <div class="stat"><b>${count('DISPOSED')}</b><span>폐기</span></div>
    </div>
    <h2>확인할 신청이 있는 물건 <span class="n">${waiting.length}</span></h2>
    ${waiting.length ? `<div class="rows">${waiting.map(itemRow).join('')}</div>` : emptyBox('check', '확인할 신청이 없습니다.')}
    <h2>인계 대기 <span class="n">${handover.length}</span></h2>
    ${handover.length ? `<div class="rows">${handover.map(itemRow).join('')}</div>` : emptyBox('box', '인계 대기 중인 물건이 없습니다.')}`;
}
