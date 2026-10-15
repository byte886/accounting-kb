/* 测试注会做题页 cpa_exam.html / cpa_exam_question.html */
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');

const urls = [
  'https://www.zlketang.com/exam/cpa_exam.html?exam_id=14324&exam_type=7&subject_id=54',
  'https://www.zlketang.com/exam/cpa_exam.html?exam_id=14324&exam_type=7&subject_id=54&profession_id=7',
  'https://www.zlketang.com/exam/cpa_exam_question.html?exam_id=14324&exam_type=7&subject_id=54',
  'https://www.zlketang.com/exam/cpa_exam_question.html?exam_id=14324&exam_type=7&subject_id=54&profession_id=7',
];

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  for (const u of urls) {
    const page = await browser.newPage();
    await page.goto(u, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(e => console.log('goto-err', e.message));
    await new Promise(r => setTimeout(r, 5000));
    const info = await page.evaluate(() => {
      const bt = document.body.innerText || '';
      return { title: document.title, len: bt.length, head: bt.slice(0, 200).replace(/\n/g, ' ') };
    }).catch(e => ({ title: 'EVAL-ERR', len: -1, head: e.message }));
    console.log('URL:', u.split('zlketang.com')[1]);
    console.log('  title=', info.title, 'len=', info.len, 'head=', info.head);
    await page.close().catch(() => {});
  }
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
