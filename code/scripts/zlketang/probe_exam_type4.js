/* 探针：验证 exam_type=4 作业做题页形态（是否可直接做题/是否反调试） */
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  const page = await browser.newPage();
  // 初级实务 exam_id=167（2017预测试卷01）
  const url = 'https://www.zlketang.com/exam/index.html?paper_type=2&subject_id=22&exam_id=167&exam_type=4&profession_id=4';
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(e => console.log('[goto-err]', e.message));
  await new Promise(r => setTimeout(r, 7000));
  console.log('[url]', page.url());
  console.log('[title]', await page.title().catch(e => 'ERR:' + e.message));
  const body = await page.evaluate(() => document.body ? document.body.innerText.slice(0, 600) : 'NOBODY').catch(e => 'EVAL-ERR:' + e.message);
  console.log('[body]', body);
  await page.close().catch(() => {});
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
