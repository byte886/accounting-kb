/**
 * probe33_click_course.js — DOM 一条龙：进入指定课程表(2026) → 点基础精讲班去听课
 * 用法: node probe33_click_course.js <课程名> <精讲班名>
 */
'use strict';

const path = require('path');
const CONNECT = path.join(__dirname, '../cdp/connect_browser.js');
const { connectDailyChrome, findPage, safeDisconnect } = require(CONNECT);

(async () => {
  const courseName = process.argv[2] || '注册会计《税法》全程班';
  const className = process.argv[3] || '《税法》基础精讲班';
  const browser = await connectDailyChrome({ ensureRunning: false, timeoutMs: 60000 });
  const pages = await browser.pages();
  const persons = pages.filter((p) => /personal\/index\.html/.test(p.url() || ''));
  // 选包含目标课程名（列表页）的标签
  let page = null;
  for (const p of persons) {
    try {
      const has = await p.evaluate((n) => document.body && document.body.innerText.includes(n), courseName);
      if (has) { page = p; break; }
    } catch (e) { /* 页面可能正在导航 */ }
  }
  if (!page && persons.length) {
    // 回退：选第一个 personal 页（evaluate 内会点「返回我的课程」）
    page = persons[0];
    console.log('[FALLBACK] 用第一个 personal 页');
  }
  if (!page) { console.log('[FAIL] 无 personal 页'); await safeDisconnect(browser); process.exit(1); }
  console.log('[OK]', page.url());

  const skipGoto = !!process.env.SKIP_GOTO;
  const out = await page.evaluate(async ({ courseName, className, skipGoto }) => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const leaf = (el) => Array.from(el.querySelectorAll('*')).filter((x) => x.children.length === 0);
    const findLeaf = (txt) => Array.from(document.querySelectorAll('*')).find((el) => el.children.length === 0 && el.textContent && el.textContent.trim() === txt);
    const log = [];

    // 0. 若页面非列表页（无「全部课程」切换），点「返回我的课程」
    if (!document.body.innerText.includes('全部课程')) {
      const back = findLeaf('返回我的课程');
      if (back) { back.click(); log.push('OK 已点返回我的课程'); await sleep(2000); }
    }

    // 1. 进入课程表：点课程卡内的「继续学习」
    const nameEl = findLeaf(courseName);
    if (!nameEl) {
      // 若仍无，重载列表页
      log.push('FAIL 未找到课程名: ' + courseName);
      return log;
    }
    let card = nameEl.parentElement;
    let btn = null;
    for (let i = 0; card && i < 5; i++) {
      btn = leaf(card).find((el) => el.textContent && el.textContent.trim() === '继续学习');
      if (btn) break;
      card = card.parentElement;
    }
    if (!btn) { log.push('FAIL 未找到继续学习按钮'); return log; }
    btn.click();
    log.push('OK 已点继续学习');
    await sleep(2500);

    // 2. 选 2026 tab（若存在）
    const tab2026 = Array.from(document.querySelectorAll('*')).find((el) => {
      return el.children.length === 0 && el.textContent && el.textContent.trim() === '2026' && /tab/i.test((el.parentElement && el.parentElement.className) || '') === false;
    });
    const tabEl = Array.from(document.querySelectorAll('[class*="tab"],[role="tab"]')).find((el) => el.textContent && el.textContent.trim() === '2026');
    if (tabEl) { tabEl.click(); log.push('OK 已点2026 tab'); await sleep(1500); }

    // 3. 点「去听课」（可跳过：SKIP_GOTO=1 时交给 mac 真实点击）
    if (skipGoto) { log.push('SKIP 去听课（留给 mac）'); return log; }
    const clsEl = findLeaf(className);
    if (!clsEl) {
      // 列出当前可见的「去听课」卡片课程名
      const names = leaf(document.body).filter((el) => /精讲班|直播班|强化班|点拨班/.test(el.textContent || '')).map((el) => el.textContent.trim()).slice(0, 20);
      log.push('FAIL 未找到: ' + className + '；当前课程名: ' + names.join('|'));
      return log;
    }
    let card2 = clsEl.parentElement;
    let btn2 = null;
    for (let i = 0; card2 && i < 5; i++) {
      btn2 = leaf(card2).find((el) => el.textContent && el.textContent.trim() === '去听课');
      if (btn2) break;
      card2 = card2.parentElement;
    }
    if (!btn2) { log.push('FAIL 未找到去听课按钮'); return log; }
    btn2.click();
    log.push('OK 已点去听课（页面将跳转播放页）');
    return log;
  }, { courseName, className, skipGoto });

  console.log(JSON.stringify(out, null, 2));
  await safeDisconnect(browser).catch(() => {});
  process.exit(0);
})().catch((e) => { console.error('[FAIL]', e && e.message); process.exit(1); });
