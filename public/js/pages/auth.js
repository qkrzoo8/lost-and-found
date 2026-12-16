// 로그인·회원가입
function authPage(mode) {
  const signup = mode === 'signup';
  app.innerHTML = `
    <div class="auth">
      <div class="logo">${icon('search')}</div>
      <h1>${signup ? '회원가입' : '다시 만나서 반가워요'}</h1>
      <p class="sub" style="margin-bottom:24px">${signup ? '학교 이메일로 가입하고 잃어버린 물건을 찾아보세요.' : '로그인하고 분실물을 등록하거나 소유 신청을 보내세요.'}</p>
      <div id="msg">${msgBox(takeFlash(), 'ok')}</div>
      <form id="auth-form" class="stack">
        ${signup ? '<label class="field">이름<input name="name" required maxlength="30" autocomplete="name"></label>' : ''}
        <label class="field">이메일<input type="email" name="email" required autocomplete="email" placeholder="you@campus.ac.kr"></label>
        <label class="field">비밀번호 ${signup ? '<span class="hint">8자 이상</span>' : ''}
          <input type="password" name="password" required ${signup ? 'minlength="8"' : ''} autocomplete="${signup ? 'new-password' : 'current-password'}"></label>
        <button class="btn" type="submit">${signup ? '가입하기' : '로그인'}</button>
        <p class="sub" style="text-align:center;margin:0">${signup ? '이미 계정이 있나요? <a class="link" href="#/login">로그인</a>' : '처음인가요? <a class="link" href="#/signup">회원가입</a>'}</p>
      </form>
    </div>`;
  const form = document.getElementById('auth-form');
  form.onsubmit = (e) => submit(e, async () => {
    const body = formData(form);
    if (signup) await api('POST', '/auth/signup', body);
    const { token, user } = await api('POST', '/auth/login', { email: body.email, password: body.password });
    session.save(token, user);
    renderLayout();
    go('#/', signup ? '가입을 환영합니다!' : `${user.name} 님, 환영합니다.`);
  });
}
