/* 从我的课程页提取课程链接与作业入口 */
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  const pages = await browser.pages();
  let ctx = pages.find(p => p.url().includes('personal/index'));
  if (!ctx) ctx = pages.find(p => p.url().includes('zlketang.com'));
  if (!ctx) { console.log('[ERR] 无页面'); await safeDisconnect(browser); process.exit(1); }
  console.log('[ctx]', ctx.url());
  const links = await ctx.evaluate(() => {
    const as = [...document.querySelectorAll('a[href]')];
    const res = [];
    for (const a of as) {
      const h = a.href;
      if (h.includes('course') && !h.includes('javascript')) {
        res.push({ href: h, txt: (a.innerText || '').trim().slice(0, 40) });
      }
    }
    // 去重
    const seen = new Set();
    return res.filter(x => { if (seen.has(x.href)) return false; seen.add(x.href); return true; }).slice(0, 40);
  }).catch(e => 'EVAL-ERR:' + e.message);
  console.log('=== 课程链接 ===');
  console.log(JSON.stringify(links, null, 1));
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
