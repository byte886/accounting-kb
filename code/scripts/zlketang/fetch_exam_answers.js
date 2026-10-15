/* 全量采集作业答案：exam_directory_all.json → exam_detail → AES解密 → 结构化存储
 * 用法: node fetch_exam_answers.js
 * 输出: data/_workspace/_account/zlketang/exam_answers/{科}/{exam_id}_{name}.json + index.json
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');

const KEY = Buffer.from('nm5387945d5d4c91047b3b50234ca7ak', 'utf8');
const ROOT = path.join(__dirname, '../../..'); // accounting-kb
const DIR_IN = path.join(ROOT, 'data/_workspace/_account/zlketang/exam_directory_all.json');
const DIR_OUT = path.join(ROOT, 'data/_workspace/_account/zlketang/exam_answers');

// 科目 subject_id 映射（与答疑采集一致）
const SUBJECT = {
  audit: 54, tax: 57, finance: 58, econlaw: 55, strategy: 56, acc_cpa: 53, prim_jw: 22, prim_jjf: 23,
};

function decrypt(parts) {
  const cipher = crypto.createDecipheriv('aes-256-ecb', KEY, null);
  let dec = Buffer.concat([cipher.update(Buffer.from(parts, 'hex')), cipher.final()]);
  const pad = dec[dec.length - 1];
  if (pad >= 1 && pad <= 16) dec = dec.subarray(0, dec.length - pad);
  return dec.toString('utf8');
}

function safeName(s) { return (s || '').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80); }

(async () => {
  const dirs = JSON.parse(fs.readFileSync(DIR_IN, 'utf8'));
  const browser = await connectDailyChrome({ ensureRunning: false });
  const pages = await browser.pages();
  const ctx = pages.find(p => p.url().includes('zlketang.com')) || pages[0];

  const all = [];
  let ok = 0, fail = 0, skip = 0;
  for (const [subj, info] of Object.entries(dirs)) {
    const subjDir = path.join(DIR_OUT, subj);
    fs.mkdirSync(subjDir, { recursive: true });
    const exams = info.exams || [];
    for (const ex of exams) {
      const examId = String(ex.exam_id);
      const fname = `${examId}_${safeName(ex.name)}.json`;
      const fpath = path.join(subjDir, fname);
      if (fs.existsSync(fpath)) { skip++; all.push({ subj, exam_id: examId, name: ex.name, status: 'skip' }); continue; }
      let partsStr;
      try {
        partsStr = await ctx.evaluate(async (eid) => {
          const url = '/wxpub/api/exam_detail?from=web&channel=web&devtype=web&platform_type=web&exam_id=' + eid + '&t=' + Date.now();
          const r = await fetch(url, { credentials: 'include' });
          const j = await r.json();
          if (!j.data || !j.data.parts) return JSON.stringify({ err: j.errmsg || 'no-data' });
          return JSON.stringify({ name: j.data.exam_name, count: j.data.exam_count, parts: j.data.parts });
        }, examId);
      } catch (e) {
        fail++; console.log('[FAIL-API]', examId, ex.name, e.message.slice(0, 100));
        continue;
      }
      try {
        const wrapped = JSON.parse(partsStr);
        if (wrapped.err) { fail++; console.log('[ERR]', examId, wrapped.err); continue; }
        const parsed = JSON.parse(decrypt(wrapped.parts));
        const rec = { exam_id: examId, exam_name: wrapped.name, exam_count: wrapped.count, parts: parsed };
        fs.writeFileSync(fpath, JSON.stringify(rec, null, 1));
        ok++;
        all.push({ subj, exam_id: examId, name: ex.name, status: 'ok' });
        console.log('[OK]', subj, examId, wrapped.name, 'parts=', parsed.length);
      } catch (e) {
        fail++; console.log('[FAIL-DECRYPT]', examId, e.message.slice(0, 100));
      }
      await new Promise(r => setTimeout(r, 400));
    }
  }
  fs.writeFileSync(path.join(DIR_OUT, 'index.json'), JSON.stringify(all, null, 1));
  console.log('===== 完成 ===== 成功', ok, '跳过', skip, '失败', fail, '合计', all.length);
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FATAL]', e.message); process.exit(1); });
