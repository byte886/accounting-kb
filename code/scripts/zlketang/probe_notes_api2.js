/**
 * probe_notes_api2.js — 第二轮探测：考点树/课程详情/资料下载/资料入口
 * 审计 course_id=10495, subject_id=54
 */
'use strict';
const CONNECT = '/Users/wenjiechen/Desktop/accounting-kb/code/scripts/cdp/connect_browser.js';
const { connectDailyChrome, safeDisconnect } = require(CONNECT);

const CID = 10495, SID = 54;

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false, timeoutMs: 60000 });
  const pages = await browser.pages();
  const ctx = pages.find(p => p.url().includes('zlketang.com')) || pages[0];

  // 1) site_infos 完整考点树
  const siteTree = await ctx.evaluate(async (sid) => {
    const r = await fetch(`/ban/study_center/question_bank/site_infos?subject_id=${sid}`, { credentials: 'include' });
    const j = await r.json();
    return JSON.stringify(j.data).slice(0, 4000);
  }, SID).catch(e => 'FAIL ' + e.message);
  console.log('===== site_infos 考点树(截断) ====='); console.log(siteTree);

  // 2) course_detail 完整字段
  const cd = await ctx.evaluate(async (cid) => {
    const r = await fetch(`/wxpub/api/course_detail?course_id=${cid}`, { credentials: 'include' });
    const j = await r.json();
    return JSON.stringify(j.data).slice(0, 3000);
  }, CID).catch(e => 'FAIL ' + e.message);
  console.log('\n===== course_detail ====='); console.log(cd);

  // 3) 资料下载/预览接口尝试
  const tries = [
    ['/ac/data_prew_file?course_id=' + CID, 'GET'],
    ['/ac/data_download?course_id=' + CID, 'GET'],
    ['/ac/data_prew_file?subject_id=' + SID, 'GET'],
    ['/ac/data_download?subject_id=' + SID, 'GET'],
    ['/ac/data_prew_file?course_id=' + CID + '&subject_id=' + SID, 'GET'],
  ];
  for (const [path, method] of tries) {
    const r = await ctx.evaluate(async ({ path, method }) => {
      const resp = await fetch('https://www.zlketang.com' + path, { method, credentials: 'include' });
      return { status: resp.status, text: (await resp.text()).slice(0, 300) };
    }, { path, method }).catch(e => ({ status: 'FAIL', text: e.message.slice(0, 100) }));
    console.log(`\n[${method}] ${path}\n  HTTP ${r.status}: ${r.text.replace(/\n/g, ' ').slice(0, 300)}`);
  }

  // 4) 当前页面是否含"资料"入口文本
  const dom = await ctx.evaluate(() => {
    const t = document.body ? document.body.innerText : '';
    const links = Array.from(document.querySelectorAll('a,span,div')).map(e => (e.innerText || '').trim()).filter(s => s && (s.includes('资料') || s.includes('讲义') || s.includes('课件'))).slice(0, 20);
    return { has: t.includes('资料') || t.includes('讲义'), links };
  }).catch(e => ({ err: e.message }));
  console.log('\n===== 当前页资料入口 ====='); console.log(JSON.stringify(dom).slice(0, 800));

  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FATAL]', e.message); process.exit(1); });
