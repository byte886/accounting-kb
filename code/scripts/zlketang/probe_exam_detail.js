/* 直接拉取 exam_detail 接口，检查是否含答案 */
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  const pages = await browser.pages();
  // 找一个之了课堂域名的页面做上下文（带登录态）
  let ctx = pages.find(p => p.url().includes('zlketang.com') && !p.url().includes('exam/index'));
  if (!ctx) ctx = pages.find(p => p.url().includes('zlketang.com'));
  if (!ctx) { console.log('[ERR] 无zlketang页面'); await safeDisconnect(browser); process.exit(1); }
  console.log('[ctx]', ctx.url());

  const result = await ctx.evaluate(async () => {
    const base = 'https://www.zlketang.com/wxpub/api/exam_detail?from=web&channel=web&devtype=web&platform_type=web&exam_id=167&ai_score=1&t=' + Date.now();
    const r = await fetch(base, { credentials: 'include' });
    const j = await r.json();
    return JSON.stringify(j).slice(0, 3000);
  }).catch(e => 'EVAL-ERR:' + e.message);
  console.log('=== exam_detail(exam_id=167) ===');
  console.log(result);
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
