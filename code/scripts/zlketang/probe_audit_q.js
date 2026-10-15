/* 注会做题页验证：14324 登录/阅知/开始 → 题1结构 + 下一题按钮 */
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  const page = await browser.newPage();
  const url = 'https://www.zlketang.com/exam/index.html?paper_type=1&subject_id=54&exam_id=14324&exam_type=7&profession_id=7';
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(e => console.log('[goto-err]', e.message));
  await new Promise(r => setTimeout(r, 6000));
  console.log('=== 初始 ===');
  console.log((await page.evaluate(() => document.body.innerText.slice(0, 300))));

  await page.evaluate(() => { const all=[...document.querySelectorAll('div,span,button,a')]; const l=all.find(e=>e.innerText&&e.innerText.trim()==='登录'&&e.offsetParent!==null); if(l) l.click(); });
  await new Promise(r => setTimeout(r, 2500));
  await page.evaluate(() => { const all=[...document.querySelectorAll('div,span,button,a,label')]; let leaf=all.find(e=>e.innerText&&e.innerText.includes('我已阅知')&&e.children.length===0); let n=leaf; for(let i=0;i<6&&n;i++){ if(['BUTTON','A','LABEL'].includes(n.tagName)||(n.className&&String(n.className).includes('btn'))){ n.click(); return; } n=n.parentElement; } if(leaf) leaf.click(); });
  await new Promise(r => setTimeout(r, 2500));
  const start = await page.evaluate(() => { const all=[...document.querySelectorAll('div,span,button,a')]; for(const e of all){ if(e.tagName==='BUTTON'){ const t=(e.innerText||'').trim(); if(t.includes('开始')&&t.length<10){ e.click(); return t; } } } return 'NO'; });
  console.log('[开始]', start);
  await new Promise(r => setTimeout(r, 5000));

  console.log('=== 做题页 ===');
  console.log((await page.evaluate(() => document.body.innerText.slice(0, 900))));
  // 题号总数 + 选项结构
  const info = await page.evaluate(() => {
    const lis = [...document.querySelectorAll('li.list-part-li')];
    const items = [...document.querySelectorAll('li.option-item')];
    const next = [...document.querySelectorAll('div,span,button,a')].filter(e => { const t=(e.innerText||'').trim(); return t === '下一题' && e.offsetParent !== null; }).map(e => e.tagName + '.' + String(e.className).slice(0,30));
    return JSON.stringify({ totalQ: lis.length, options: items.length, optionCls: items[0] ? items[0].className : '', nextBtn: next.slice(0,3) });
  });
  console.log('=== 结构 ===', info);
  await page.close().catch(() => {});
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
