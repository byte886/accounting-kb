/* 抓取做题页关键接口：登录→阅知→开始→监听XHR，找含答案的接口 */
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  const page = await browser.newPage();
  const reqs = [];
  page.on('request', r => {
    const u = r.url();
    if (u.includes('/wxpub') || u.includes('/storage') || u.includes('exam') || u.includes('question') || u.includes('paper')) {
      reqs.push('REQ ' + r.method() + ' ' + u.split('?')[0]);
    }
  });
  page.on('response', async r => {
    const u = r.url();
    if (u.includes('exam_answer') || u.includes('answer_detail') || u.includes('professional_answer') || u.includes('paper_detail') || u.includes('question_list') || u.includes('get_paper') || u.includes('exam_info')) {
      try {
        const j = await r.json();
        reqs.push('RESP ' + u.split('?')[0] + ' => ' + JSON.stringify(j).slice(0, 600));
      } catch (e) { reqs.push('RESP ' + u.split('?')[0] + ' (non-json)'); }
    }
  });

  const url = 'https://www.zlketang.com/exam/index.html?paper_type=2&subject_id=22&exam_id=167&exam_type=4&profession_id=4';
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(e => console.log('[goto-err]', e.message));
  await new Promise(r => setTimeout(r, 6000));

  // 登录
  await page.evaluate(() => {
    const all = [...document.querySelectorAll('div,span,button,a')];
    const login = all.find(e => e.innerText && e.innerText.trim() === '登录' && e.offsetParent !== null);
    if (login) login.click();
  });
  await new Promise(r => setTimeout(r, 3000));
  // 阅知
  await page.evaluate(() => {
    const all = [...document.querySelectorAll('div,span,button,a,label')];
    let leaf = all.find(e => e.innerText && e.innerText.includes('我已阅知') && e.children.length === 0);
    let node = leaf;
    for (let i = 0; i < 6 && node; i++) {
      const tag = node.tagName;
      if (tag === 'BUTTON' || tag === 'A' || tag === 'LABEL' || (node.className && String(node.className).includes('btn'))) { node.click(); return; }
      node = node.parentElement;
    }
    if (leaf) leaf.click();
  });
  await new Promise(r => setTimeout(r, 3000));
  // 开始考试
  const started = await page.evaluate(() => {
    const all = [...document.querySelectorAll('div,span,button,a')];
    for (const e of all) {
      const t = (e.innerText || '').trim();
      if ((t.includes('开始考试') || t.includes('开始答题')) && e.offsetParent !== null) { e.click(); return t; }
    }
    const leaf = all.find(e => { const t=(e.innerText||'').trim(); return t.includes('开始') && e.offsetParent !== null && e.children.length === 0; });
    if (leaf) { leaf.click(); return 'LEAF:' + leaf.innerText.trim(); }
    return 'NOT_FOUND';
  });
  console.log('[开始]', started);
  await new Promise(r => setTimeout(r, 6000));

  console.log('=== 网络请求 ===');
  reqs.slice(0, 60).forEach(x => console.log(x));
  console.log('=== 题目区 ===');
  console.log((await page.evaluate(() => document.body.innerText.slice(0, 900))));
  await page.close().catch(() => {});
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
