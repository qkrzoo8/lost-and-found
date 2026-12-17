// 로그인·회원가입: 왼쪽 입체 캠퍼스 그림, 오른쪽 입력 폼
function authPage(mode) {
  const signup = mode === 'signup';
  setCrumb(signup ? '회원가입' : '로그인');
  app.innerHTML = `
    <section class="auth">
      <div class="art">
        <h2>캠퍼스에서 잃어버린 물건,<br><em>주운 사람</em>과 바로 연결돼요</h2>
        <img src="/img/campus.svg" alt="">
        <p style="color:var(--on-dark-muted);margin:0;font-size:13.5px">전북대학교 학생지원팀 분실물 센터</p>
      </div>
      <div class="form">
        <h1>${signup ? '회원가입' : '로그인'}</h1>
        <p class="sub" style="margin-bottom:26px">${signup ? '학교 이메일(@campus.ac.kr)로 가입하고 잃어버린 물건을 찾아보세요.' : '로그인하고 분실물을 등록하거나 소유 신청을 보내세요.'}</p>
        <div id="msg">${msgBox(takeFlash(), 'ok')}</div>
        <form id="auth-form" class="stack">
          ${signup ? '<label class="field">이름<input name="name" required maxlength="30" autocomplete="name"></label>' : ''}
          <label class="field">이메일<input type="email" name="email" required autocomplete="email" placeholder="you@campus.ac.kr"${signup ? ' pattern="[^@\\s]+@campus\\.ac\\.kr" title="@campus.ac.kr 이메일만 가입할 수 있어요"' : ''}></label>
          <label class="field">비밀번호 ${signup ? '<span class="hint">8자 이상</span>' : ''}
            <span class="pw-wrap"><input type="password" name="password" id="pw" required ${signup ? 'minlength="8"' : ''} autocomplete="${signup ? 'new-password' : 'current-password'}">
            <button type="button" class="pw-toggle" id="pw-toggle" aria-label="비밀번호 보기" aria-pressed="false" title="비밀번호 보기">${icon('eye')}</button></span></label>
          <button class="btn" type="submit">${signup ? '가입하기' : '로그인'}</button>
          <p class="sub" style="text-align:center;margin:0">${signup ? '이미 계정이 있나요? <a class="link" href="#/login">로그인</a>' : '처음인가요? <a class="link" href="#/signup">회원가입</a>'}</p>
        </form>
      </div>
    </section>`;
  // 비밀번호 보기/숨기기: 입력 칸의 type 만 바꾼다 (서버로 가는 값은 같음)
  const pw = document.getElementById('pw');
  const toggle = document.getElementById('pw-toggle');
  toggle.onclick = () => {
    const show = pw.type === 'password';
    pw.type = show ? 'text' : 'password';
    toggle.innerHTML = icon(show ? 'eyeOff' : 'eye');
    toggle.setAttribute('aria-pressed', String(show));
    toggle.setAttribute('aria-label', show ? '비밀번호 숨기기' : '비밀번호 보기');
    toggle.title = toggle.getAttribute('aria-label');
    pw.focus();
  };
  const form = document.getElementById('auth-form');
  form.onsubmit = (e) => submit(e, async () => {
    const body = formData(form);
    if (signup) await api('POST', '/auth/signup', body);
    const { token, user } = await api('POST', '/auth/login', { email: body.email, password: body.password });
    session.save(token, user);
    renderLayout();
    refreshUnread();
    go('#/', signup ? '가입을 환영합니다!' : `${user.name} 님, 환영합니다.`);
  });
}
