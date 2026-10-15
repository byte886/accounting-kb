/* 测试播放页：是否反调试 + tab结构 */
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  const page = await browser.newPage();
  await page.goto('https://www.zlketang.com/vplay/free_course_play.html?course_id=10572&web_auth_id=32', { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(e => console.log('[goto-err]', e.message));
  await new Promise(r => setTimeout(r, 8000));
  console.log('[url]', page.url());
  console.log('[title]', await page.title().catch(e => 'ERR'));
  const txt = await page.evaluate(() => document.body.innerText.slice(0, 800)).catch(e => 'EVAL-ERR:' + e.message);
  console.log('[body]', txt);
  await page.close().catch(() => {});
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
