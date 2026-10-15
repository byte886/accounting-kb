/* 深入读 cpa_exam_question 页面 DOM */
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  const page = await browser.newPage();
  await page.goto('https://www.zlketang.com/exam/cpa_exam_question.html?exam_id=14324&exam_type=7&subject_id=54', { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(e => console.log('goto-err', e.message));
  await new Promise(r => setTimeout(r, 8000));
  const info = await page.evaluate(() => {
    const bt = document.body.innerText || '';
    return {
      title: document.title,
      len: bt.length,
      body: bt.slice(0, 1500).replace(/\n{2,}/g, '\n'),
      buttons: [...document.querySelectorAll('button')].map(b => (b.innerText || '').trim()).filter(Boolean).slice(0, 30),
      inputs: [...document.querySelectorAll('input[type=radio],input[type=checkbox]')].length,
      options: [...document.querySelectorAll('.option-item,li.option-item,.question-ul li')].length,
      hasSubmit: !!document.querySelector('.exam-submit-btn, .submit-btn, [class*=submit]'),
    };
  }).catch(e => 'EVAL-ERR:' + e.message);
  console.log(JSON.stringify(info, null, 1));
  await page.close().catch(() => {});
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
