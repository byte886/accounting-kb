/* 用 dispatchEvent + 延时验证选项点击保存 */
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

  const check = () => page.evaluate(() => {
    const lis = [...document.querySelectorAll('li.list-part-li')];
    return lis[0] ? lis[0].innerText.replace(/\s+/g, ' ') : '?';
  });

  console.log('[before]', await check());
  // 方法1：点 li.option-item 第4个
  const r1 = await page.evaluate(() => {
    const items = [...document.querySelectorAll('li.option-item')];
    if (items.length >= 4) { items[3].click(); return 'clicked li#' + items.length; }
    return 'li不足:' + items.length;
  });
  console.log('[method1]', r1);
  await new Promise(r => setTimeout(r, 2000));
  console.log('[after1]', await check());

  // 方法2：dispatchEvent click on label.option-cont
  const r2 = await page.evaluate(() => {
    const labels = [...document.querySelectorAll('label.option-cont')];
    if (labels.length >= 4) {
      const t = labels[3];
      t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      return 'dispatched label#' + labels.length;
    }
    return 'label不足:' + labels.length;
  });
  console.log('[method2]', r2);
  await new Promise(r => setTimeout(r, 2000));
  console.log('[after2]', await check());

  // 方法3：输入事件序列（mousedown+mouseup+click）
  const r3 = await page.evaluate(() => {
    const items = [...document.querySelectorAll('li.option-item')];
    if (items.length >= 4) {
      const t = items[3];
      ['mousedown', 'mouseup', 'click'].forEach(type => t.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window })));
      return 'seq';
    }
    return 'no';
  });
  console.log('[method3]', r3);
  await new Promise(r => setTimeout(r, 2000));
  console.log('[after3]', await check());

  // 若仍未保存：打印当前题目区是否有选中样式变化
  const cls = await page.evaluate(() => {
    const items = [...document.querySelectorAll('li.option-item')];
    return items.map(i => ({ cls: String(i.className).slice(0, 50), txt: (i.innerText || '').slice(0, 10) }));
  });
  console.log('[option状态]', JSON.stringify(cls));
  await page.close().catch(() => {});
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
