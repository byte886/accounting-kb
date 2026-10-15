/* 验证完整链路：选D → 自动保存 → 交卷 → 确认 → 结果页 */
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

  // dump 选项结构
  const opts = await page.evaluate(() => {
    const c = document.querySelector('.exam-options');
    if (!c) return 'NO .exam-options';
    return c.innerHTML.slice(0, 2000);
  });
  console.log('=== .exam-options innerHTML ===');
  console.log(opts);

  // 点第 4 个选项（D）
  const pick = await page.evaluate(() => {
    const c = document.querySelector('.exam-options');
    const items = [...c.children].filter(e => e.offsetParent !== null);
    const info = items.map(e => ({ cls: String(e.className).slice(0, 40), txt: (e.innerText || '').slice(0, 40) }));
    if (items.length >= 4) items[3].click();
    return JSON.stringify(info);
  });
  console.log('=== 选项items ===');
  console.log(pick);
  await new Promise(r => setTimeout(r, 2000));

  // 题号栏状态（第1题 * 是否消失）
  const mark = await page.evaluate(() => {
    const lis = [...document.querySelectorAll('li.list-part-li')];
    return lis.slice(0, 3).map(li => (li.innerText || '').replace(/\s+/g, ' '));
  });
  console.log('=== 题号状态 ===', JSON.stringify(mark));

  // 点交卷
  const sub = await page.evaluate(() => {
    const b = document.querySelector('.exam-submit-btn');
    if (b) { b.click(); return 'clicked'; }
    return 'not-found';
  });
  console.log('[交卷]', sub);
  await new Promise(r => setTimeout(r, 3000));

  const afterSubmit = await page.evaluate(() => document.body.innerText.slice(0, 800));
  console.log('=== 交卷后 ===');
  console.log(afterSubmit);
  console.log('[url]', page.url());

  await page.close().catch(() => {});
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
