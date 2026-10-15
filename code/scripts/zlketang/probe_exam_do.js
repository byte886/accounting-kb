/* 探针：自动登录模拟考试 → 阅知 → 开始考试 → 读做题页结构 */
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  const page = await browser.newPage();
  const url = 'https://www.zlketang.com/exam/index.html?paper_type=2&subject_id=22&exam_id=167&exam_type=4&profession_id=4';
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(e => console.log('[goto-err]', e.message));
  await new Promise(r => setTimeout(r, 6000));
  console.log('=== 初始页 ===');
  console.log((await page.evaluate(() => document.body.innerText.slice(0, 500))));

  // 点登录（准考证号默认 111111）
  await page.evaluate(() => {
    const els = [...document.querySelectorAll('div,span,button,a')];
    const login = els.find(e => e.innerText && e.innerText.trim() === '登录' && e.offsetParent !== null);
    if (login) login.click();
  }).catch(e => console.log('[login-click-err]', e.message));
  await new Promise(r => setTimeout(r, 3000));

  console.log('=== 登录后 ===');
  console.log((await page.evaluate(() => document.body.innerText.slice(0, 700))));

  // 尝试点"我已阅知上述条款"
  await page.evaluate(() => {
    const els = [...document.querySelectorAll('div,span,button,a,label')];
    const t = els.find(e => e.innerText && e.innerText.includes('我已阅知') && e.offsetParent !== null);
    if (t) { t.click(); console.log('clicked 我已阅知'); }
  }).catch(e => console.log('[read-click-err]', e.message));
  await new Promise(r => setTimeout(r, 2500));

  console.log('=== 阅知后 ===');
  console.log((await page.evaluate(() => document.body.innerText.slice(0, 700))));

  // 找"开始考试"类按钮并点击
  const btn = await page.evaluate(() => {
    const els = [...document.querySelectorAll('div,span,button,a')];
    for (const e of els) {
      const t = (e.innerText || '').trim();
      if (t.length > 0 && t.length < 12 && (t.includes('开始') || t.includes('进入') || t.includes('确认') || t === '开始考试')) {
        if (e.offsetParent !== null) { e.click(); return t; }
      }
    }
    return 'NOT_FOUND';
  }).catch(e => 'ERR:' + e.message);
  console.log('[start-btn]', btn);
  await new Promise(r => setTimeout(r, 4000));

  console.log('=== 开始后 ===');
  console.log((await page.evaluate(() => document.body.innerText.slice(0, 1200))));
  console.log('[url]', page.url());
  await page.close().catch(() => {});
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
