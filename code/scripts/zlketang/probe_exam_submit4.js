/* 点选项D → 验证保存 → 交卷弹窗 */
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

  // 点击第4个选项（D）：找 option-key 列表，取第4个，向上找可点击祖先
  const pickInfo = await page.evaluate(() => {
    const keys = [...document.querySelectorAll('span.option-key')];
    if (keys.length < 4) return 'KEYS:' + keys.length;
    const target = keys[3];
    let node = target;
    let clicked = null;
    for (let i = 0; i < 5 && node; i++) {
      const cls = String(node.className || '');
      if (cls.includes('option') || cls.includes('answer') || cls.includes('choose') || node.tagName === 'LABEL') {
        node.click();
        clicked = { tag: node.tagName, cls: cls.slice(0, 60) };
        break;
      }
      node = node.parentElement;
    }
    if (!clicked) {
      // 兜底：点 option-key 的父级（含内容）
      const parent = target.parentElement;
      if (parent) { parent.click(); clicked = { tag: parent.tagName, cls: String(parent.className).slice(0, 60) }; }
    }
    // 返回选项项全文
    const items = keys.slice(0, 4).map(k => { const p = k.parentElement; return p ? (p.innerText || '').replace(/\s+/g, ' ') : ''; });
    return JSON.stringify({ clicked, items });
  });
  console.log('=== 点选项 ===');
  console.log(pickInfo);
  await new Promise(r => setTimeout(r, 2500));

  // 题号1状态
  const mark = await page.evaluate(() => {
    const lis = [...document.querySelectorAll('li.list-part-li')];
    return lis.slice(0, 2).map(li => (li.innerText || '').replace(/\s+/g, ' '));
  });
  console.log('=== 题号状态 ===', JSON.stringify(mark));

  // 点交卷
  await page.evaluate(() => { const b = document.querySelector('.exam-submit-btn'); if (b) b.click(); });
  await new Promise(r => setTimeout(r, 3000));

  // dump 全文找弹窗
  const full = await page.evaluate(() => {
    const t = document.body.innerText;
    const idx = t.indexOf('交卷');
    return t.slice(0, 2500);
  });
  console.log('=== 交卷后全文 ===');
  console.log(full);
  // 找弹窗元素
  const modal = await page.evaluate(() => {
    const m = [...document.querySelectorAll('[class*="modal"], [class*="dialog"], [class*="popup"], [class*="mask"]')];
    return m.filter(e => e.offsetParent !== null).map(e => ({ cls: String(e.className).slice(0, 60), txt: (e.innerText || '').slice(0, 200) })).slice(0, 8);
  });
  console.log('=== 弹窗元素 ===');
  console.log(JSON.stringify(modal));
  console.log('[url]', page.url());
  await page.close().catch(() => {});
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
