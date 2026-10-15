/* CDP: fetch parts → node crypto 解密（完全复刻前端流程） */
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');
const crypto = require('crypto');

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  const pages = await browser.pages();
  let ctx = pages.find(p => p.url().includes('personal/index')) || pages.find(p => p.url().includes('zlketang.com'));
  const parts = await ctx.evaluate(async () => {
    const url = '/wxpub/api/exam_detail?from=web&channel=web&devtype=web&platform_type=web&exam_id=14324&t=' + Date.now();
    const r = await fetch(url, { credentials: 'include' });
    const j = await r.json();
    return j.data.parts;
  }).catch(e => 'ERR:' + e.message);
  if (typeof parts !== 'string' || parts.startsWith('ERR')) { console.log('[fail]', parts); await safeDisconnect(browser); process.exit(1); }
  // AES-256-ECB 解密（hex → bytes → decrypt → PKCS7 unpad）
  const key = Buffer.from('nm5387945d5d4c91047b3b50234ca7ak', 'utf8');
  const cipher = crypto.createDecipheriv('aes-256-ecb', key, null);
  let dec = Buffer.concat([cipher.update(Buffer.from(parts, 'hex')), cipher.final()]);
  // 去 PKCS7 padding
  const pad = dec[dec.length - 1];
  if (pad >= 1 && pad <= 16) dec = dec.subarray(0, dec.length - pad);
  const txt = dec.toString('utf8');
  console.log('[decLen]', txt.length);
  console.log('[head]', txt.slice(0, 800));
  // 尝试 JSON.parse
  try { const j = JSON.parse(txt); console.log('[json] keys:', Object.keys(j), 'parts:', j.length ?? j.parts?.length); } catch (e) { console.log('[json-err]', e.message); }
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
