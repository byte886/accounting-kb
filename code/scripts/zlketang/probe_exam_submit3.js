/* 深挖：题目区DOM结构 + 选选项 + 交卷弹窗全文 */
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');

async function toQuestionPage(page) {
  const url = 'https://www.zlketang.com/exam/index.html?paper_type=2&subject_id=22&exam_id=167&exam_type=4&profession_id=4';
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(e => console.log('[goto-err]', e.message));
  await new Promise(r => setTimeout(r, 6000));
  await page.evaluate(() => { const all=[...document.querySelectorAll('div,span,button,a')]; const l=all.find(e=>e.innerText&&e.innerText.trim()==='登录'&&e.offsetParent!==null); if(l) l.click(); });
  await new Promise(r => setTimeout(r, 2500));
  await page.evaluate(() => { const all=[...document.querySelectorAll('div,span,button,a,label')]; let leaf=all.find(e=>e.innerText&&e.innerText.includes('我已阅知')&&e.children.length===0); let n=leaf; for(let i=0;i<6&&n;i++){ if(['BUTTON','A','LABEL'].includes(n.tagName)||(n.className&&String(n.className).includes('btn'))){ n.click(); return; } n=n.parentElement; } if(leaf) leaf.click(); });
  await new Promise(r => setTimeout(r, 2500));
  await page.evaluate(() => { const all=[...document.querySelectorAll('div,span,button,a')]; for(const e of all){ if(e.tagName==='BUTTON'){ const t=(e.innerText||'').trim(); if(t.includes('开始')&&t.length<10){ e.click(); return; } } } });
  await new Promise(r => setTimeout(r, 5000));
}

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  const page = await browser.newPage();
  await toQuestionPage(page);

  // 题目区：找"第 1 题"的父容器结构
  const q = await page.evaluate(() => {
    const all = [...document.querySelectorAll('*')];
    const el = all.find(e => e.innerText && e.innerText.includes('2014年年初某公司') && e.children.length > 0 && e.children.length < 10);
    if (!el) return 'NOT_FOUND';
    // 向上找包含 A./B./C./D. 的容器
    let node = el;
    let info = [];
    for (let i = 0; i < 5 && node; i++) {
      const txt = (node.innerText || '').replace(/\s+/g, ' ');
      info.push({ tag: node.tagName, cls: String(node.className).slice(0, 60), hasABCD: txt.includes('A.') && txt.includes('B.') && txt.includes('C.') && txt.includes('D.'), len: txt.length });
      node = node.parentElement;
    }
    return JSON.stringify(info);
  });
  console.log('=== 题目祖先链 ===');
  console.log(q);

  // 找所有含 "A." 开头选项的元素（叶子）
  const optinfo = await page.evaluate(() => {
    const all = [...document.querySelectorAll('div,li,span,label')];
    const res = [];
    for (const e of all) {
      const t = (e.innerText || '').trim();
      if ((/^[ABCD]\.?/.test(t) || /^[ABCD]\./.test(t)) && t.length < 100 && e.children.length === 0) {
        res.push({ tag: e.tagName, cls: String(e.className).slice(0, 50), txt: t.slice(0, 40) });
      }
      if (res.length >= 12) break;
    }
    return JSON.stringify(res);
  });
  console.log('=== A/B/C/D 选项元素 ===');
  console.log(optinfo);
  await page.close().catch(() => {});
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
