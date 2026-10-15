/* 验证：多套作业 exam_detail 解密含答案（初级+注会） */
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');
const crypto = require('crypto');

const KEY = Buffer.from('nm5387945d5d4c91047b3b50234ca7ak', 'utf8');
function decrypt(parts) {
  const cipher = crypto.createDecipheriv('aes-256-ecb', KEY, null);
  let dec = Buffer.concat([cipher.update(Buffer.from(parts, 'hex')), cipher.final()]);
  const pad = dec[dec.length - 1];
  if (pad >= 1 && pad <= 16) dec = dec.subarray(0, dec.length - pad);
  return dec.toString('utf8');
}

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false });
  const pages = await browser.pages();
  const ctx = pages.find(p => p.url().includes('zlketang.com')) || pages[0];
  // 测试：初级167、审计14324、税法14289、会计14283
  const testIds = [167, 14324, 14289, 14283];
  for (const id of testIds) {
    const parts = await ctx.evaluate(async (examId) => {
      const url = '/wxpub/api/exam_detail?from=web&channel=web&devtype=web&platform_type=web&exam_id=' + examId + '&t=' + Date.now();
      const r = await fetch(url, { credentials: 'include' });
      const j = await r.json();
      if (!j.data) return { err: j.errmsg || JSON.stringify(j).slice(0, 100) };
      return { name: j.data.exam_name, count: j.data.exam_count, status: j.data.status, parts: j.data.parts };
    }, id).catch(e => ({ err: e.message }));
    if (parts.err) { console.log('[', id, '] ERR:', parts.err); continue; }
    const txt = decrypt(parts.parts);
    let summary;
    try {
      const j = JSON.parse(txt);
      const qs = j.flatMap(p => p.questions || []);
      const withAns = qs.filter(q => q.answer !== undefined && q.answer !== null && q.answer !== '').length;
      summary = '题目=' + qs.length + ' 含答案=' + withAns;
    } catch (e) { summary = 'JSON解析失败'; }
    console.log('[', id, ']', parts.name, 'count=', parts.count, 'status=', parts.status, '=>', summary);
  }
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FAIL]', e.message); process.exit(1); });
