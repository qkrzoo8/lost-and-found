// 이용 안내: 처음 온 사람이 흐름과 규칙을 한눈에 보도록
function guidePage() {
  const steps = (list) => `<ol class="guide-steps">${list.map(([t, d], i) =>
    `<li><span class="num">${i + 1}</span><div><b>${t}</b><p>${d}</p></div></li>`).join('')}</ol>`;
  app.innerHTML = pageHead('이용 안내', '이용 안내', '물건을 주웠을 때와 잃어버렸을 때 무엇을 하면 되는지 정리했어요.') + `
    <div class="guide">
      <section class="panel guide-card sage">
        <h3>${icon('box')}물건을 주웠어요</h3>
        ${steps([
          ['사진과 함께 등록', '주운 곳을 지도에 찍고 사진을 올려요. 물건은 학생지원팀에 맡겨 주세요.'],
          ['본인 확인 정보 적기', '안쪽 메모, 스티커처럼 주인만 알 만한 특징을 적어요. 이 내용은 습득자와 관리자만 봐요.'],
          ['신청 확인과 메시지', '소유 신청이 오면 메시지로 이야기할 수 있어요. 승인은 관리자가 해요.'],
        ])}
      </section>
      <section class="panel guide-card peach">
        <h3>${icon('search')}물건을 잃어버렸어요</h3>
        ${steps([
          ['홈 지도에서 찾기', '잃어버린 곳 근처의 점을 눌러 보거나 목록에서 검색해요.'],
          ['소유 신청 보내기', '내 물건만 아는 특징을 적어서 신청해요. 같은 물건에는 한 번만 신청할 수 있어요.'],
          ['승인 후 받아 가기', '관리자가 승인하면 인계 대기로 바뀌어요. 학생지원팀에서 물건을 받아 가세요.'],
        ])}
      </section>
      <section class="panel guide-card">
        <h3>${icon('tag')}상태가 뜻하는 것</h3>
        <ul class="guide-states">
          <li>${tag('STORED', ITEM_STATUS)}주인을 기다리는 중이에요. 소유 신청을 보낼 수 있어요.</li>
          <li>${tag('PENDING_HANDOVER', ITEM_STATUS)}신청이 승인됐어요. 다른 신청은 자동으로 거절돼요.</li>
          <li>${tag('HANDED_OVER', ITEM_STATUS)}주인에게 돌려줬어요.</li>
          <li>${tag('DISPOSED', ITEM_STATUS)}오랫동안 주인이 나타나지 않아 관리자가 정리했어요.</li>
        </ul>
      </section>
      <section class="panel guide-card pink">
        <h3>${icon('lock')}지켜 주세요</h3>
        <ul class="guide-rules">
          <li>등록한 글과 신청은 지워지지 않고 기록으로 남아요.</li>
          <li>남의 물건을 신청하면 안 돼요. 본인 확인 정보로 관리자가 확인해요.</li>
          <li>메시지에 연락처나 학번 같은 개인정보는 꼭 필요할 때만 적어 주세요.</li>
        </ul>
      </section>
    </div>`;
}
