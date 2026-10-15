/**
 * probe_notes_api.js — 探测之了课堂资料区/讲义/考点/大纲接口（只读 GET/POST 探测）
 *
 * 目标：确认平台是否存在讲义（notes/package/course_notes_info）、官方知识点/考点
 * （site_infos/knowledge_point_stat）、考纲大纲（outline_*）、课程详情/档案（course_detail）。
 * 审计课程 course_id=10495，subject_id=54。
 *
 * 用法：node probe_notes_api.js
 */
'use strict';
const CONNECT = '/Users/wenjiechen/Desktop/accounting-kb/code/scripts/cdp/connect_browser.js';
const { connectDailyChrome, safeDisconnect } = require(CONNECT);

const HOST = 'https://www.zlketang.com';
const CID = 10495;   // 审计 基础精讲班子课程
const SID = 54;      // 审计 subject_id

const probes = [
  // [方法, 路径, body可选]
  ['GET', `/ban/study_center/resource/notes?course_id=${CID}`, null],
  ['GET', `/ban/study_center/resource/package?course_id=${CID}`, null],
  ['POST', `/ban/study_center/resource/course_notes_info`, { course_id: CID }],
  ['GET', `/ban/study_center/question_bank/site_infos?subject_id=${SID}`, null],
  ['GET', `/wxpub/api/course_detail?course_id=${CID}`, null],
  ['GET', `/ban/private_study/study_content/outline_catalog_list?subject_id=${SID}`, null],
  ['GET', `/ban/private_study/study_content/outline_task_list_tree?subject_id=${SID}`, null],
  ['GET', `/ban/private_study/student_completion/outline_list?subject_id=${SID}`, null],
  ['GET', `/wxpub/course/schedule_subject?subject_id=${SID}`, null],
  ['GET', `/ban/study_center/student_course/course_stat?course_id=${CID}`, null],
];

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false, timeoutMs: 60000 });
  const pages = await browser.pages();
  const ctx = pages.find(p => p.url().includes('zlketang.com')) || pages[0];
  console.log('当前页面:', ctx.url().slice(0, 80));

  for (const [method, path, body] of probes) {
    try {
      const r = await ctx.evaluate(async ({ method, path, body }) => {
        const opt = { method, credentials: 'include', headers: {} };
        if (body) {
          opt.headers['Content-Type'] = 'application/json';
          opt.body = JSON.stringify(body);
        }
        const resp = await fetch('https://www.zlketang.com' + path, opt);
        const text = await resp.text();
        return { status: resp.status, text: text.slice(0, 600) };
      }, { method, path, body });
      console.log(`\n[${method}] ${path}\n  HTTP ${r.status}: ${r.text.replace(/\n/g, ' ')}`);
    } catch (e) {
      console.log(`\n[${method}] ${path}\n  FAIL: ${e.message.slice(0, 120)}`);
    }
    await new Promise(res => setTimeout(res, 300));
  }
  await safeDisconnect(browser);
  process.exit(0);
})().catch(e => { console.error('[FATAL]', e.message); process.exit(1); });
