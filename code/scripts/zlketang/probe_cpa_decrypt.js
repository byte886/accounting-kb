/* 在页面内解密 exam_detail parts（复用页面 crypto-js + EXAM_AES_KEY） */
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  const page = await browser.newPage();
  await page.goto('https://www.zlketang.com/exam/cpa_exam_question.html?exam_id=14324&exam_type=7&subject_id=54', { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(e => console.log('goto-err', e.message));
  await new Promise(r => setTimeout(r, 8000));
  const result = await page.evaluate(async () => {
    // 1. 确认 crypto-js 与密钥
    const hasCrypto = typeof CryptoJS !== 'undefined';
    const key = window.EXAM_AES_KEY;
    // 2. fetch exam_detail
    const url = '/wxpub/api/exam_detail?from=web&channel=web&devtype=web&platform_type=web&exam_id=14324&t=' + Date.now();
    const r = await fetch(url, { credentials: 'include' });
    const j = await r.json();
    const parts = j.data.parts;
    // 3. 解密
    if (!hasCrypto) return { hasCrypto, key, partsLen: parts.length, err: 'no-crypto' };
    const k = CryptoJS.enc.Utf8.parse(key);
    const b64 = CryptoJS.enc.Base64.stringify(CryptoJS.enc.Hex.parse(parts));
    const dec = CryptoJS.AES.decrypt(b64, k, { mode: CryptoJS.mode.ECB, padding: CryptoJS.pad.Pkcs7 });
    const txt = CryptoJS.enc.Utf8.stringify(dec).toString();
    return { hasCrypto, key, partsLen: parts.length, decLen: txt.length, head: txt.slice(0, 500) };
  }).catch(e => 'EVAL-ERR:' + e.message);
  console.log(JSON.stringify(result, null, 1));
  await page.close().catch(() => {});
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
