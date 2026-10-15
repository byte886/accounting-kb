/* 抓所有XHR，定位题目数据接口与可能答案字段 */
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  const page = await browser.newPage();
  const reqs = [];
  page.on('request', r => {
    const t = r.resourceType();
    if (t === 'xhr' || t === 'fetch') reqs.push(r.url());
  });

  const url = 'https://www.zlketang.com/exam/index.html?paper_type=2&subject_id=22&exam_id=167&exam_type=4&profession_id=4';
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(e => console.log('[goto-err]', e.message));
  await new Promise(r => setTimeout(r, 6000));

  // 登录 → 阅知 → 开始（复用可靠流程）
  await page.evaluate(() => {
    const all = [...document.querySelectorAll('div,span,button,a')];
    const login = all.find(e => e.innerText && e.innerText.trim() === '登录' && e.offsetParent !== null);
    if (login) login.click();
  });
  await new Promise(r => setTimeout(r, 3000));
  await page.evaluate(() => {
    const all = [...document.querySelectorAll('div,span,button,a,label')];
    let leaf = all.find(e => e.innerText && e.innerText.includes('我已阅知') && e.children.length === 0);
    let node = leaf;
    for (let i = 0; i < 6 && node; i++) {
      if (['BUTTON','A','LABEL'].includes(node.tagName) || (node.className && String(node.className).includes('btn'))) { node.click(); return; }
      node = node.parentElement;
    }
    if (leaf) leaf.click();
  });
  await new Promise(r => setTimeout(r, 3000));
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

  console.log('=== 所有XHR ===');
  reqs.slice(0, 120).forEach((u, i) => console.log(i + ' ' + u));
  console.log('=== window关键变量 ===');
  const keys = await page.evaluate(() => Object.keys(window).filter(k => /exam|paper|question|data|vue|store/i.test(k)).slice(0, 40));
  console.log(JSON.stringify(keys));
  await page.close().catch(() => {});
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
