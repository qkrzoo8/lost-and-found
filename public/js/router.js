// 주소의 # 뒤 경로(#/items/3 등)를 보고 해당 화면을 그린다
async function route() {
  const [path, query] = (location.hash.slice(1) || '/').split('?');
  const params = new URLSearchParams(query);
  const itemMatch = path.match(/^\/items\/(\d+)$/);
  const tagMatch = path.match(/^\/t\/([A-Za-z0-9_-]{1,40})$/);
  const chatMatch = path.match(/^\/messages(?:\/(\d+))?$/);
  // 모바일 대화창에서는 하단 메뉴를 숨기려고 현재 화면 이름을 body 에 적어 둔다
  document.body.dataset.page = chatMatch?.[1] ? 'chat' : '';
  renderLayout();
  refreshUnread();
  refreshNoti();
  try {
    if (itemMatch) await detailPage(itemMatch[1]);
    else if (tagMatch) await tagScanPage(tagMatch[1]);
    else if (path === '/tags') await tagsPage();
    else if (path === '/route') routePage();
    else if (chatMatch) await messagesPage(chatMatch[1]);
    else if (path === '/list') await listPage(params);
    else if (path === '/new') newItemPage();
    else if (path === '/my') await myPage();
    else if (path === '/admin') await adminPage();
    else if (path === '/guide') guidePage();
    else if (path === '/reports') await reportsPage();
    else if (path === '/reports/new') newReportPage();
    else if (path === '/login') authPage('login');
    else if (path === '/signup') authPage('signup');
    else await homePage(); // '/' 와 예전 주소 '/map' 은 첫 화면
  } catch (err) {
    app.innerHTML = `<div id="msg">${msgBox(err.message)}</div><a class="btn ghost" href="#/">${icon('back')}목록으로</a>`;
  }
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', route);
route();
