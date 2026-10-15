/* 探针v2：精确点击弹窗阅知 → 考生须知 → 开始考试 → 做题页 */
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');

async function clickByText(page, text) {
  return await page.evaluate((txt) => {
    const all = [...document.querySelectorAll('div,span,button,a,label')];
    // 叶节点（无子元素）文本精确匹配
    let leaf = all.find(e => e.innerText && e.innerText.trim() === txt && e.children.length === 0);
    if (!leaf) leaf = all.find(e => e.innerText && e.innerText.includes(txt) && e.children.length === 0);
    if (!leaf) return 'NOT_FOUND';
    // 向上找最近的可点击祖先
    let node = leaf;
    for (let i = 0; i < 6 && node; i++) {
      const tag = node.tagName;
      if (tag === 'BUTTON' || tag === 'A' || tag === 'LABEL' || (node.onclick) || (node.className && String(node.className).includes('btn')) || node.getAttribute('role') === 'button') {
        node.click();
        return 'CLICKED:' + tag + '.' + String(node.className).slice(0, 40);
      }
      node = node.parentElement;
    }
    leaf.click(); // 兜底直接点叶节点
    return 'CLICKED-LEAF';
  }, text);
}

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  const page = await browser.newPage();
  const url = 'https://www.zlketang.com/exam/index.html?paper_type=2&subject_id=22&exam_id=167&exam_type=4&profession_id=4';
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(e => console.log('[goto-err]', e.message));
  await new Promise(r => setTimeout(r, 6000));

  console.log('[1 点登录]', await clickByText(page, '登录'));
  await new Promise(r => setTimeout(r, 3000));
  console.log('  弹窗出现?', (await page.evaluate(() => document.body.innerText.includes('重要提示'))));

  console.log('[2 点阅知]', await clickByText(page, '我已阅知上述条款'));
  await new Promise(r => setTimeout(r, 3000));
  const after = await page.evaluate(() => document.body.innerText.slice(0, 800));
  console.log('=== 阅知后 ===');
  console.log(after);

  // 找开始考试按钮
  const btns = await page.evaluate(() => {
    const all = [...document.querySelectorAll('div,span,button,a')];
    const res = [];
    for (const e of all) {
      const t = (e.innerText || '').trim();
      if (t && t.length < 15 && (t.includes('开始') || t.includes('进入') || t.includes('同意') || t.includes('确认') || t.includes('交卷'))) {
        if (e.offsetParent !== null && e.children.length === 0) res.push(t);
      }
    }
    return [...new Set(res)];
  });
  console.log('[候选按钮]', JSON.stringify(btns));

  // 点"开始考试"
  const started = await page.evaluate(() => {
    const all = [...document.querySelectorAll('div,span,button,a')];
    for (const e of all) {
      const t = (e.innerText || '').trim();
      if ((t.includes('开始考试') || t.includes('开始答题')) && e.offsetParent !== null) { e.click(); return t; }
    }
    // 兜底：含"开始"的叶子
    const leaf = all.find(e => { const t=(e.innerText||'').trim(); return (t.includes('开始')&&t.length<10) && e.offsetParent!==null && e.children.length===0; });
    if (leaf) { leaf.click(); return 'LEAF:' + leaf.innerText.trim(); }
    return 'NOT_FOUND';
  });
  console.log('[开始考试]', started);
  await new Promise(r => setTimeout(r, 5000));

  console.log('=== 开始后 ===');
  console.log((await page.evaluate(() => document.body.innerText.slice(0, 1500))));
  console.log('[url]', page.url());
  await page.close().catch(() => {});
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
