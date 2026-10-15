/**
 * probe35_teachers.js — 批量 course_detail 拿每门课的 teachers（teacher_id）
 */
'use strict';

const path = require('path');
const fs = require('fs');
const CONNECT = path.join(__dirname, '../cdp/connect_browser.js');
const { connectDailyChrome, safeDisconnect } = require(CONNECT);

const COURSES = [
  { key: 'audit',   name: '审计',   course_id: 10495, web_auth_id: 149 },
  { key: 'tax',     name: '税法',   course_id: 10511, web_auth_id: 150 },
  { key: 'fm',      name: '财管',   course_id: 10509, web_auth_id: 151 },
  { key: 'law_cpa', name: '经济法-注会', course_id: 10513, web_auth_id: 153 },
  { key: 'strategy',name: '战略',   course_id: 10515, web_auth_id: 154 },
  { key: 'acc_cpa', name: '会计-注会', course_id: 10493, web_auth_id: 152 },
  { key: 'prim_jw', name: '初级实务', course_id: 10572, web_auth_id: 32 },
  { key: 'prim_jjf',name: '初级经济法', course_id: 10573, web_auth_id: 32 },
];

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false, timeoutMs: 60000 });
  const pages = await browser.pages();
  const persons = pages.filter((p) => /personal\/index\.html/.test(p.url() || ''));
  if (!persons.length) { console.log('[FAIL] 无 personal 页'); await safeDisconnect(browser); process.exit(1); }
  const page = persons[persons.length - 1];

  const out = await page.evaluate(async ({ COURSES }) => {
    const base = 'https://www.zlketang.com/wxpub';
    const q = 'from=web&channel=web&devtype=web&platform_type=web';
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const results = [];
    for (const c of COURSES) {
      const url = `${base}/api/course_detail?${q}&course_id=${c.course_id}&web_auth_id=${c.web_auth_id}`;
      try {
        const r = await fetch(url, { credentials: 'include' });
        const j = await r.json();
        const d = j.data || {};
        const teachers = (d.teachers || []).map((t) => ({ teacher_id: t.teacher_id, teacher_name: t.teacher_name, weight: t.weight }));
        const first = teachers[0] || null;
        results.push({
          key: c.key, name: c.name, course_id: c.course_id, web_auth_id: c.web_auth_id,
          errcode: j.errcode, is_purchased: d.is_purchased,
          dir_class: (d.dir_class || []).map((x) => ({ year: x.year, course_name: x.course_name, course_id: x.course_id, status: x.status })).slice(0, 12),
          teachers, first_teacher: first,
        });
      } catch (e) {
        results.push({ key: c.key, course_id: c.course_id, error: e.message });
      }
      await sleep(300);
    }
    return results;
  }, { COURSES });

  fs.writeFileSync(path.join(__dirname, 'teachers_all.json'), JSON.stringify(out, null, 2), 'utf8');
  // 精简输出
  for (const r of out) {
    if (r.errcode !== 0) { console.log(JSON.stringify(r).slice(0, 300)); continue; }
    console.log(`[${r.key}] ${r.name}: course_id=${r.course_id} web=${r.web_auth_id} err=${r.errcode} teachers=${(r.teachers || []).map((t) => t.teacher_id + ':' + t.teacher_name).join('|')} dir_class=${(r.dir_class || []).map((d) => d.year + ':' + d.status).join('|')}`);
  }
  await safeDisconnect(browser);
  process.exit(0);
})().catch((e) => { console.error('[FAIL]', e && e.message); process.exit(1); });
