// 메시지: 왼쪽 대화 목록 + 오른쪽 대화창. 대화방은 소유 신청 하나마다 하나.
let chatTimer = null; // 대화창이 열려 있는 동안 새 메시지를 가져오는 타이머

async function messagesPage(claimId) {
  if (!session.user) return go('#/login');
  const rooms = await api('GET', '/messages');
  const room = rooms.find((r) => String(r.claim_id) === String(claimId));
  setCrumb(claimId ? '<a href="#/messages">메시지</a>' : '메시지', ...(room ? [room.item_title] : []));

  app.innerHTML = `
    <div class="head"><div><h1>메시지</h1><p class="sub">소유 신청마다 신청자, 주운 사람, 학생지원팀이 함께 이야기해요.</p></div></div>
    <div id="msg"></div>
    <div class="inbox ${claimId ? 'has-room' : ''}">
      <div class="rooms">
        ${rooms.length ? rooms.map((r) => `
          <a class="room ${String(r.claim_id) === String(claimId) ? 'on' : ''}" href="#/messages/${r.claim_id}">
            <span class="thumb">${photoOf({ id: r.item_id, title: r.item_title, has_photo: r.has_photo, category: r.category, updated_at: r.item_updated_at })}</span>
            <span class="txt"><b>${esc(r.item_title)}</b>
              <span>${r.relation === '내 신청' ? '내 신청' : `${esc(r.claimant_name)} 님의 신청`} · ${r.last_body ? esc(r.last_body) : '아직 대화가 없어요'}</span></span>
            <span class="right">${esc(shortTime(r.last_at))}${r.unread ? `<span class="unread">${r.unread}</span>` : ''}</span>
          </a>`).join('') : emptyBox('chat', '대화가 없습니다.<br>분실물에 소유 신청을 하면 대화방이 생겨요.')}
      </div>
      <div class="chat" id="chat">${claimId ? '' : emptyBox('chat', '왼쪽에서 대화를 골라 주세요.')}</div>
    </div>`;
  if (claimId) await openChat(claimId, room);
}

async function openChat(claimId, room) {
  const chat = document.getElementById('chat');
  const data = await api('GET', `/claims/${claimId}/messages`);
  refreshUnread(); // 읽었으니 배지 갱신
  document.querySelector('.room.on .unread')?.remove();
  const title = room ? room.item_title : '대화';
  const who = room ? `신청자 ${esc(room.claimant_name)} · 주운 사람 ${esc(room.finder_name)} · 학생지원팀` : '';

  chat.innerHTML = `
    <div class="chat-head">
      <a class="btn small ghost" href="#/messages" aria-label="대화 목록">${icon('back')}</a>
      ${room ? `<a class="thumb" href="#/items/${room.item_id}">${photoOf({ id: room.item_id, title: room.item_title, has_photo: room.has_photo, category: room.category, updated_at: room.item_updated_at })}</a>` : ''}
      <div class="txt"><b>${esc(title)}</b><span class="sub" style="font-size:12.5px">${who}</span></div>
      ${room ? tag(room.status, CLAIM_STATUS) : ''}
    </div>
    <div class="chat-body" id="chat-body"></div>
    ${data.open ? `
      <form class="chat-form" id="chat-form">
        <textarea name="body" rows="1" maxlength="1000" placeholder="메시지를 입력하세요" aria-label="메시지" required></textarea>
        <button class="btn" type="submit" aria-label="보내기">${icon('send')}</button>
      </form>` : '<div class="closed">끝난 신청이라 대화를 읽기만 할 수 있어요.</div>'}`;
  drawBubbles(data.messages);

  const form = document.getElementById('chat-form');
  if (form) {
    const box = form.body;
    box.oninput = () => { box.style.height = 'auto'; box.style.height = `${Math.min(box.scrollHeight, 140)}px`; };
    // Enter 로 보내기, Shift+Enter 는 줄바꿈 (한글 조합 중에는 무시)
    box.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const body = box.value.trim();
      if (!body) return;
      const btn = form.querySelector('button');
      btn.disabled = true;
      try {
        await api('POST', `/claims/${claimId}/messages`, { body });
        box.value = ''; box.oninput();
        drawBubbles((await api('GET', `/claims/${claimId}/messages`)).messages);
      } catch (err) { showError(err.message); }
      btn.disabled = false;
      box.focus();
    };
  }

  // 대화창이 열려 있는 동안 5초마다 새 메시지 확인
  clearInterval(chatTimer);
  chatTimer = setInterval(async () => {
    if (!location.hash.startsWith(`#/messages/${claimId}`)) return clearInterval(chatTimer);
    try {
      const fresh = await api('GET', `/claims/${claimId}/messages`);
      if (fresh.messages.length !== document.querySelectorAll('#chat-body .bubble').length) drawBubbles(fresh.messages);
    } catch { /* 다음에 다시 시도 */ }
  }, 5000);
}

function drawBubbles(messages) {
  const body = document.getElementById('chat-body');
  body.innerHTML = messages.length ? messages.map((m) => `
    <div class="bubble ${m.mine ? 'mine' : ''} ${m.sender_label === '관리자' && !m.mine ? 'admin' : ''}">
      ${m.mine ? '' : `<span class="who-line">${esc(m.sender_name)} · ${esc(m.sender_label)}</span>`}
      <p>${esc(m.body)}</p>
      <time>${esc(shortTime(m.created_at))}</time>
    </div>`).join('') : '<p class="sub" style="text-align:center;margin:auto">첫 메시지를 보내 보세요.</p>';
  body.scrollTop = body.scrollHeight;
}
