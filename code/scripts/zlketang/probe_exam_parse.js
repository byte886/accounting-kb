/* 验证结果页逐题看解析：交卷后点答题卡题号2/3，抓正确答案+解析 */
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

  // 选 D → 交卷 → 确定交卷
  await page.evaluate(() => {
    const items = [...document.querySelectorAll('li.option-item')];
    if (items.length >= 4) items[3].click();
    const labels = [...document.querySelectorAll('label.option-cont')];
    if (labels.length >= 4) labels[3].dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await new Promise(r => setTimeout(r, 2000));
  await page.evaluate(() => { const b = document.querySelector('.exam-submit-btn'); if (b) b.click(); });
  await new Promise(r => setTimeout(r, 2000));
  await page.evaluate(() => {
    const all = [...document.querySelectorAll('div,span,button,a')];
    const t = all.find(e => { const x=(e.innerText||'').trim(); return x.includes('确定交卷') && e.offsetParent !== null; });
    if (t) t.click();
  });
  await new Promise(r => setTimeout(r, 5000));
  console.log('=== 交卷后（结果页） ===');
  console.log((await page.evaluate(() => document.body.innerText.slice(0, 400))));

  // 结果页答题卡：点击题号 2（li.list-part-li 第2个）
  const click2 = await page.evaluate(() => {
    const lis = [...document.querySelectorAll('li.list-part-li')];
    if (lis.length >= 2) { lis[1].click(); return 'clicked 2#' + lis.length; }
    return '不足';
  });
  console.log('[点题号2]', click2);
  await new Promise(r => setTimeout(r, 2000));
  const after2 = await page.evaluate(() => document.body.innerText.slice(-1500));
  console.log('=== 题2 区域 ===');
  console.log(after2);
  await page.close().catch(() => {});
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
