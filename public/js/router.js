// 주소의 # 뒤 경로(#/items/3 등)를 보고 해당 화면을 그린다
async function route() {
  const [path, query] = (location.hash.slice(1) || '/').split('?');
  const params = new URLSearchParams(query);
  const itemMatch = path.match(/^\/items\/(\d+)$/);
  renderLayout();
  try {
    if (itemMatch) await detailPage(itemMatch[1]);
    else if (path === '/new') newItemPage();
    else if (path === '/my') await myPage();
    else if (path === '/admin') await adminPage();
    else if (path === '/login') authPage('login');
    else if (path === '/signup') authPage('signup');
    else await listPage(params);
  } catch (err) {
    app.innerHTML = `<div id="msg">${msgBox(err.message)}</div><a class="btn ghost" href="#/">${icon('back')}목록으로</a>`;
  }
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', route);
route();
