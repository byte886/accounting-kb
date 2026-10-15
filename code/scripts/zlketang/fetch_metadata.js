/**
 * fetch_metadata.js — 全量采集之了课堂官方元数据：考点树(site_infos) + 课程档案(course_detail)
 *
 * 考点树 = 官方知识点清单（章→节→考点三级），课程档案 = 老师/年份/课程信息。
 * 输出：data/_workspace/_account/zlketang/metadata/{sid}_sites.json 与 {cid}_course.json
 * 用法：node fetch_metadata.js
 */
'use strict';
const path = require('path');
const fs = require('fs');
const CONNECT = '/Users/wenjiechen/Desktop/accounting-kb/code/scripts/cdp/connect_browser.js';
const { connectDailyChrome, safeDisconnect } = require(CONNECT);

const COURSES = [
  { sid: 22, cid: 10572, name: '初级实务' },
  { sid: 23, cid: 10573, name: '初级经济法' },
  { sid: 53, cid: 10493, name: '会计注会' },
  { sid: 54, cid: 10495, name: '审计' },
  { sid: 55, cid: 10513, name: '经济法注会' },
  { sid: 56, cid: 10515, name: '战略' },
  { sid: 57, cid: 10511, name: '税法' },
  { sid: 58, cid: 10509, name: '财管' },
];
const OUT = path.resolve(__dirname, '../../../data/_workspace/_account/zlketang/metadata');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await connectDailyChrome({ ensureRunning: false, timeoutMs: 60000 });
  const pages = await browser.pages();
  const ctx = pages.find(p => p.url().includes('zlketang.com')) || pages[0];
  console.log('当前页面:', ctx.url().slice(0, 70));

  for (const c of COURSES) {
    // 考点树
    const sitesF = path.join(OUT, `${c.sid}_sites.json`);
    if (!fs.existsSync(sitesF)) {
      const r = await ctx.evaluate(async (sid) => {
        const resp = await fetch(`/ban/study_center/question_bank/site_infos?subject_id=${sid}`, { credentials: 'include' });
        const j = await resp.json();
        return JSON.stringify(j.data || { err: j.errmsg });
      }, c.sid).catch(e => JSON.stringify({ err: e.message.slice(0, 100) }));
      fs.writeFileSync(sitesF, r);
      const n = (r.match(/"name":/g) || []).length;
      console.log(`[SITES] ${c.name}(sid=${c.sid}): 节点数=${n}`);
    } else console.log(`[SITES] ${c.name}: skip(已存在)`);

    // 课程档案
    const cf = path.join(OUT, `${c.cid}_course.json`);
    if (!fs.existsSync(cf)) {
      const r = await ctx.evaluate(async (cid) => {
        const resp = await fetch(`/wxpub/api/course_detail?course_id=${cid}`, { credentials: 'include' });
        const j = await resp.json();
        const d = j.data || {};
        return JSON.stringify({
          id: d.id, subject_id: d.subject_id, subject_name: d.subject_name,
          profession_name: d.profession_name, course_name: d.course_name,
          cover_url: d.cover_url, is_free: d.is_free, product_id: d.product_id,
          is_purchased: d.is_purchased, statistics: d.statistics,
          teachers: (d.teachers || []).map(t => ({ teacher_id: t.teacher_id, teacher_name: t.teacher_name, teacher_title: t.teacher_title, teacher_desc: (t.teacher_desc || '').slice(0, 200), default_year: t.default_year })),
          years: d.years, dir_class: (d.dir_class || []).map(x => ({ teacher_id: x.teacher_id, year: x.year, notice_title: x.notice_title, notice_content: x.notice_content })),
        });
      }, c.cid).catch(e => JSON.stringify({ err: e.message.slice(0, 100) }));
      fs.writeFileSync(cf, r);
      console.log(`[COURSE] ${c.name}(cid=${c.cid}): ${r.slice(0, 120)}`);
    } else console.log(`[COURSE] ${c.name}: skip(已存在)`);
    await new Promise(res => setTimeout(res, 300));
  }
  await safeDisconnect(browser);
  console.log('===== 完成 =====');
  process.exit(0);
})().catch(e => { console.error('[FATAL]', e.message); process.exit(1); });
