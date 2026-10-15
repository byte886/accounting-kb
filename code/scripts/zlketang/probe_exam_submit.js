/* 验证：选答案 → 下一题 → 交卷 → 结果页/答案页 */
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');

async function clickLogin(page) {
  return await page.evaluate(() => {
    const all = [...document.querySelectorAll('div,span,button,a')];
    const login = all.find(e => e.innerText && e.innerText.trim() === '登录' && e.offsetParent !== null);
    if (login) { login.click(); return true; }
    return false;
  });
}
async function clickRead(page) {
  return await page.evaluate(() => {
    const all = [...document.querySelectorAll('div,span,button,a,label')];
    let leaf = all.find(e => e.innerText && e.innerText.includes('我已阅知') && e.children.length === 0);
    let node = leaf;
    for (let i = 0; i < 6 && node; i++) {
      if (['BUTTON','A','LABEL'].includes(node.tagName) || (node.className && String(node.className).includes('btn'))) { node.click(); return 'btn:' + node.tagName; }
      node = node.parentElement;
    }
    if (leaf) { leaf.click(); return 'leaf'; }
    return 'none';
  });
}
async function startExam(page) {
  return await page.evaluate(() => {
    const all = [...document.querySelectorAll('div,span,button,a')];
    // 精确找"开始考试"按钮（排除须知文本）
    for (const e of all) {
      const t = (e.innerText || '').trim();
      if (t === '开始考试' || t === '开始答题') { if (e.offsetParent !== null) { e.click(); return t; } }
    }
    // 找 tag=BUTTON 且文本含"开始"
    for (const e of all) {
      if (e.tagName === 'BUTTON') {
        const t = (e.innerText || '').trim();
        if (t.includes('开始') && t.length < 10) { e.click(); return 'BUTTON:' + t; }
      }
    }
    return 'NOT_FOUND';
  });
}

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  const page = await browser.newPage();
  const url = 'https://www.zlketang.com/exam/index.html?paper_type=2&subject_id=22&exam_id=167&exam_type=4&profession_id=4';
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(e => console.log('[goto-err]', e.message));
  await new Promise(r => setTimeout(r, 6000));

  await clickLogin(page); await new Promise(r => setTimeout(r, 2500));
  await clickRead(page); await new Promise(r => setTimeout(r, 2500));
  console.log('[开始]', await startExam(page));
  await new Promise(r => setTimeout(r, 5000));

  // 读当前题与选项
  const q = await page.evaluate(() => {
    const body = document.body.innerText;
    // 找到题目文本（"第 N 题" 之后）
    return body.slice(0, 1200);
  });
  console.log('=== 当前题 ===');
  console.log(q);

  // 尝试选选项 D（找"5"选项——根据题目，D 是正确答案 5）
  const sel = await page.evaluate(() => {
    // 找选项容器：常见 class 含 option/answer/choose
    const opts = [...document.querySelectorAll('[class*="option"], [class*="answer"], [class*="choose"], li, .el-radio')];
    const info = opts.filter(e => e.offsetParent !== null).slice(0, 12).map(e => ({ tag: e.tagName, cls: String(e.className).slice(0, 50), txt: (e.innerText || '').slice(0, 30) }));
    return JSON.stringify(info);
  });
  console.log('=== 候选选项元素 ===');
  console.log(sel);

  // 找交卷按钮
  const sub = await page.evaluate(() => {
    const all = [...document.querySelectorAll('div,span,button,a')];
    const res = [];
    for (const e of all) {
      const t = (e.innerText || '').trim();
      if (t.includes('交卷') && e.offsetParent !== null && t.length < 12) res.push({ tag: e.tagName, cls: String(e.className).slice(0, 40), txt: t });
    }
    return JSON.stringify(res);
  });
  console.log('=== 交卷按钮 ===');
  console.log(sub);

  // 若选项可点，选 D（第4个选项）并看保存
  const picked = await page.evaluate(() => {
    const all = [...document.querySelectorAll('li, div, span')];
    // 找含 "D." 或 "5" 的叶子选项（不精确，先看结构）
    return 'skip';
  });
  console.log('[picked]', picked);
  await page.close().catch(() => {});
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
