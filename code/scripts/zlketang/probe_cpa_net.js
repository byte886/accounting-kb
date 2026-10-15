/* 监听 cpa_exam_question 网络请求 */
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  const page = await browser.newPage();
  page.on('response', async (res) => {
    const u = res.url();
    if (u.includes('zlketang') && (u.includes('exam') || u.includes('question') || u.includes('paper') || u.includes('professional'))) {
      let body = '';
      try { body = (await res.text()).slice(0, 300); } catch (e) { body = '<no-body>'; }
      console.log('[resp]', res.status(), u.split('zlketang.com')[1]);
      console.log('   ', body.replace(/\n/g, ' ').slice(0, 300));
    }
  });
  page.on('console', (msg) => {
    const t = msg.text();
    if (t.includes('error') || t.includes('Error') || t.includes('fail')) console.log('[console]', t.slice(0, 300));
  });
  page.on('requestfailed', (req) => {
    console.log('[reqfail]', req.url().split('zlketang.com')[1], req.failure()?.errorText);
  });
  await page.goto('https://www.zlketang.com/exam/cpa_exam_question.html?exam_id=14324&exam_type=7&subject_id=54', { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(e => console.log('goto-err', e.message));
  await new Promise(r => setTimeout(r, 12000));
  const info = await page.evaluate(() => document.body.innerText.slice(0, 300)).catch(e => 'ERR:' + e.message);
  console.log('[body]', info);
  await page.close().catch(() => {});
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
