/**
 * probe39_catalog_fix.js — 重采 8 门课目录（完整 chapters/lectures 字段）
 * 输出: catalog_{course_id}_y2026_t{teacher_id}.json（覆盖）
 */
'use strict';

const path = require('path');
const fs = require('fs');
const CONNECT = path.join(__dirname, '../cdp/connect_browser.js');
const { connectDailyChrome, safeDisconnect } = require(CONNECT);

const COURSES = [
  { key: 'audit',    course_id: 10495, teacher_id: 518 },
  { key: 'tax',      course_id: 10511, teacher_id: 29  },
  { key: 'fm',       course_id: 10509, teacher_id: 2   },
  { key: 'law_cpa',  course_id: 10513, teacher_id: 29  },
  { key: 'strategy', course_id: 10515, teacher_id: 578 },
  { key: 'acc_cpa',  course_id: 10493, teacher_id: 1   },
  { key: 'prim_jw',  course_id: 10572, teacher_id: 1   },
  { key: 'prim_jjf', course_id: 10573, teacher_id: 1   },
];

(async () => {
  const browser = await connectDailyChrome({ ensureRunning: false, timeoutMs: 300000 });
  const pages = await browser.pages();
  const persons = pages.filter((p) => /personal\/index\.html/.test(p.url() || ''));
  if (!persons.length) { console.log('[FAIL] 无 personal 页'); await safeDisconnect(browser); process.exit(1); }
  const page = persons[persons.length - 1];

  for (const c of COURSES) {
    console.log(`>>> [${c.key}] course=${c.course_id} t=${c.teacher_id}`);
    const log = await page.evaluate(async ({ c }) => {
      const base = 'https://www.zlketang.com/wxpub';
      const q = 'from=web&channel=web&devtype=web&platform_type=web';
      const out = { key: c.key, course_id: c.course_id, teacher_id: c.teacher_id, chapters: [], lectures: [], errors: [] };
      const sw = await (await fetch(`${base}/api/course_video_switchv2?${q}&course_id=${c.course_id}&year=2026&teacher_id=${c.teacher_id}`, { credentials: 'include' })).json();
      if (sw.errcode !== 0) { out.errors.push('switchv2 errcode=' + sw.errcode); return out; }
      const options = (sw.data && sw.data.options) || [];
      let idx = 0;
      for (const opt of options) {
        const chId = opt.dir_id, chName = opt.dir_name;
        out.chapters.push({ id: chId, name: chName, count: (opt.children || []).length });
        for (const child of (opt.children || [])) {
          idx++;
          out.lectures.push({
            seq: idx,
            chapter_id: chId, chapter_name: chName,
            item_id: child.item_id, video_id: child.video_id, alivid: child.alivid,
            item_name: child.item_name, duration: child.duration,
            subtitle_version: child.subtitle_version || child.subtitle || 0,
            hls: null,
          });
        }
      }
      return out;
    }, { c });
    const f = path.join(__dirname, `catalog_${c.course_id}_y2026_t${c.teacher_id}.json`);
    fs.writeFileSync(f, JSON.stringify(log, null, 1), 'utf8');
    console.log(`[${c.key}] chapters=${log.chapters.length} lectures=${log.lectures.length} errors=${log.errors.length}`);
  }
  await safeDisconnect(browser);
  process.exit(0);
})().catch((e) => { console.error('[FAIL]', e && e.message); process.exit(1); });
