/* 完整链路：选D → 交卷弹窗 → 确认交卷 → 结果页 → 抓exam_answer */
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

  // 选 D：click li.option-item 第4个 + dispatch label 兜底
  await page.evaluate(() => {
    const items = [...document.querySelectorAll('li.option-item')];
    if (items.length >= 4) { items[3].click(); }
    const labels = [...document.querySelectorAll('label.option-cont')];
    if (labels.length >= 4) labels[3].dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await new Promise(r => setTimeout(r, 2500));

  // 点交卷
  await page.evaluate(() => { const b = document.querySelector('.exam-submit-btn'); if (b) b.click(); });
  await new Promise(r => setTimeout(r, 2500));

  // 弹窗内容与按钮
  const dialog = await page.evaluate(() => {
    const d = document.querySelector('.rule-dialog') || document.querySelector('[class*="dialog"]');
    if (!d) return 'NO_DIALOG';
    const btns = [...d.querySelectorAll('button, div, span, a')].filter(e => { const t=(e.innerText||'').trim(); return t && t.length < 12 && e.offsetParent !== null; }).map(e => ({ tag: e.tagName, cls: String(e.className).slice(0, 50), txt: (e.innerText||'').trim() }));
    return JSON.stringify({ text: d.innerText.slice(0, 300), btns: btns.slice(0, 10) });
  });
  console.log('=== 弹窗 ===');
  console.log(dialog);

  // 点"确认交卷"（或含"交卷"/"确定"的按钮）
  const confirm = await page.evaluate(() => {
    const all = [...document.querySelectorAll('div,span,button,a')];
    const cands = all.filter(e => {
      const t = (e.innerText || '').trim();
      return e.offsetParent !== null && t.length < 12 && (t.includes('交卷') || t.includes('确定') || t.includes('确认') || t.includes('提交'));
    });
    // 选最具体的（文本含"交卷"且非"返回"）
    const t = cands.find(e => { const x=(e.innerText||'').trim(); return x.includes('交卷') && !x.includes('返回') && !x.includes('重新'); });
    if (t) { t.click(); return 'CLICKED:' + t.innerText.trim(); }
    return 'NOT_FOUND:' + JSON.stringify(cands.slice(0, 5).map(e => e.innerText.trim()));
  });
  console.log('[确认交卷]', confirm);
  await new Promise(r => setTimeout(r, 5000));

  console.log('=== 交卷后 ===');
  console.log((await page.evaluate(() => document.body.innerText.slice(0, 1200))));
  console.log('[url]', page.url());

  // 抓 exam_answer（如果交卷后 URL 含记录id）
  const m = page.url().match(/id=(\d+)/);
  if (m) {
    const ans = await page.evaluate(async (rid) => {
      const u = 'https://www.zlketang.com/wxpub/examination/exam_answer?id=' + rid + '&from=web&channel=web&devtype=web&platform_type=web';
      const r = await fetch(u, { credentials: 'include' });
      const j = await r.json();
      return JSON.stringify(j).slice(0, 2500);
    }, m[1]).catch(e => 'EVAL-ERR:' + e.message);
    console.log('=== exam_answer(record=' + m[1] + ') ===');
    console.log(ans);
  }
  await page.close().catch(() => {});
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
