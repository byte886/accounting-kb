/* 完整监听 cpa_exam_question 所有 API + console */
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  const page = await browser.newPage();
  page.on('response', async (res) => {
    const u = res.url();
    if (u.includes('/api/') || u.includes('/ban/') || u.includes('/storage/') || u.includes('/wxpub/')) {
      let body = '';
      try { body = (await res.text()).slice(0, 200); } catch (e) { body = '<no-body>'; }
      console.log('[resp]', res.status(), u.split('zlketang.com')[1]);
      console.log('   ', body.replace(/\n/g, ' ').slice(0, 200));
    }
  });
  page.on('console', (msg) => {
    console.log('[console]', msg.type(), msg.text().slice(0, 200));
  });
  await page.goto('https://www.zlketang.com/exam/cpa_exam_question.html?exam_id=14324&exam_type=7&subject_id=54', { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(e => console.log('goto-err', e.message));
  await new Promise(r => setTimeout(r, 15000));
  await page.close().catch(() => {});
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
