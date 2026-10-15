/* 在登录页 fetch exam_detail 完整数据 */
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  const pages = await browser.pages();
  let ctx = pages.find(p => p.url().includes('personal/index')) || pages.find(p => p.url().includes('zlketang.com') && !p.url().includes('exam/cpa'));
  if (!ctx) { console.log('[ERR] 无页面'); await safeDisconnect(browser); process.exit(1); }
  console.log('[ctx]', ctx.url());
  const data = await ctx.evaluate(async () => {
    const url = '/wxpub/api/exam_detail?from=web&channel=web&devtype=web&platform_type=web&exam_id=14324&t=' + Date.now();
    const r = await fetch(url, { credentials: 'include' });
    const j = await r.json();
    if (!j.data) return { err: j };
    const d = j.data;
    return {
      keys: Object.keys(d),
      exam_name: d.exam_name, exam_count: d.exam_count, exam_score: d.exam_score,
      status: d.status, paper_type: d.paper_type, part_type: d.part_type, score_type: d.score_type,
      parts: typeof d.parts === 'string' ? d.parts.slice(0, 100) + '...len=' + d.parts.length : d.parts,
    };
  }).catch(e => 'EVAL-ERR:' + e.message);
  console.log(JSON.stringify(data, null, 1));
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
