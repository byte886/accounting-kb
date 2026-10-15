/* 深挖选项DOM祖先链，逐个点击候选验证保存生效 */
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

  // dump D 选项的祖先链
  const chain = await page.evaluate(() => {
    const keys = [...document.querySelectorAll('span.option-key')];
    const k = keys[3];
    let node = k;
    const out = [];
    for (let i = 0; i < 6 && node; i++) {
      out.push({ i, tag: node.tagName, cls: String(node.className).slice(0, 70), txt: (node.innerText || '').replace(/\s+/g, ' ').slice(0, 80) });
      node = node.parentElement;
    }
    return JSON.stringify(out);
  });
  console.log('=== D选项祖先链 ===');
  console.log(chain);

  // 逐个点击候选：从叶子到祖先，每层点完检查保存
  const trial = await page.evaluate(() => {
    const keys = [...document.querySelectorAll('span.option-key')];
    const k = keys[3];
    let node = k;
    const results = [];
    for (let i = 0; i < 5 && node; i++) {
      const tag = node.tagName, cls = String(node.className || '').slice(0, 50);
      // 点击前检查状态
      const before = document.querySelector('li.list-part-li') ? document.querySelector('li.list-part-li').innerText.replace(/\s+/g, ' ') : '?';
      node.click();
      // 同步检查点击后的状态（React/Vue 事件可能异步，但 click() 同步派发）
      const after = document.querySelector('li.list-part-li') ? document.querySelector('li.list-part-li').innerText.replace(/\s+/g, ' ') : '?';
      results.push({ i, tag, cls, before, after });
      if (after !== before && !after.includes('*')) { node._hit = true; break; }
      node = node.parentElement;
    }
    return JSON.stringify(results);
  });
  console.log('=== 点击尝试 ===');
  console.log(trial);
  await page.close().catch(() => {});
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
