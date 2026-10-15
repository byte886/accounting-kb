/* 试注会作业 exam_type=7 的多种URL参数组合 */
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  const urls = [
    'https://www.zlketang.com/exam/index.html?subject_id=54&exam_id=14324&exam_type=7',
    'https://www.zlketang.com/exam/index.html?subject_id=54&exam_id=14324&exam_type=7&profession_id=7',
    'https://www.zlketang.com/exam/index.html?subject_id=54&exam_id=14324&exam_type=7&paper_type=1&profession_id=7',
    'https://www.zlketang.com/exam/index.html?subject_id=54&exam_id=14324&exam_type=1',
  ];
  for (const url of urls) {
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(e => {});
    await new Promise(r => setTimeout(r, 5000));
    const txt = await page.evaluate(() => document.body.innerText.slice(0, 200)).catch(e => 'EVAL-ERR');
    const title = await page.title().catch(e => 'ERR');
    console.log('URL:', url.split('?')[1]);
    console.log('  title:', title, '| body:', txt.replace(/\n+/g, ' ').slice(0, 120));
    await page.close().catch(() => {});
  }
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
