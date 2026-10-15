/* 注会题库页结构：exercises/7.html */
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  const page = await browser.newPage();
  await page.goto('https://www.zlketang.com/exercises/7.html', { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(e => console.log('[goto-err]', e.message));
  await new Promise(r => setTimeout(r, 8000));
  console.log('[url]', page.url());
  console.log('[title]', await page.title());
  const t = await page.evaluate(() => document.body.innerText.slice(0, 1800));
  console.log('=== 页面文本 ===');
  console.log(t);
  await page.close().catch(() => {});
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
