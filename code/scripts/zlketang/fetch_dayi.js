/**
 * fetch_dayi.js — 之了课堂答疑采集（只读，按 subject 分页拉全 → JSON + MD 知识库归位）
 *
 * 说明：答疑中心 solution_center/show_questions_v2，只读 GET 无风控风险；
 * 按 subject_id 过滤（course_id 不过滤），limit 枚举 10；分页拉全后
 * 1) 原始 JSON 落 data/_workspace/_account/zlketang/dayi/{subject_id}.json
 * 2) 可读 MD 落 data/之了课堂/{课}/原始资源/答疑/{seq}_{主题}.md
 *
 * 用法：node fetch_dayi.js [subject_id...]   （不传则拉全部 8 门）
 */
'use strict';

const path = require('path');
const fs = require('fs');
const CONNECT = '/Users/wenjiechen/Desktop/accounting-kb/code/scripts/cdp/connect_browser.js';
const { connectDailyChrome, safeDisconnect } = require(CONNECT);

const ROOT = path.resolve(__dirname, '../../..'); // <repo>
const SUBJECTS = [
  { sid: 22, key: 'prim_jw',  name: '初级会计实务',   dir: 'CPA/初级会计实务' },
  { sid: 23, key: 'prim_jjf', name: '初级经济法基础', dir: 'CPA/初级经济法基础' },
  { sid: 53, key: 'acc_cpa',  name: '会计（注会）',   dir: 'CPA/会计（注会）' },
  { sid: 54, key: 'audit',    name: '审计（注会）',   dir: 'CPA/审计（张恒超）' },
  { sid: 55, key: 'econlaw',  name: '经济法（注会）', dir: 'CPA/经济法（注会）' },
  { sid: 56, key: 'strategy', name: '战略（注会）',   dir: 'CPA/战略' },
  { sid: 57, key: 'tax',      name: '税法（注会）',   dir: 'CPA/税法' },
  { sid: 58, key: 'finance',  name: '财管（注会）',   dir: 'CPA/财务成本管理' },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function stripHtml(s) {
  return (s || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
}

async function fetchAllInPage(page, sid, total, name) {
  // 一次 evaluate 内循环分页（fetch 在页面上下文，减少 CDP 往返）
  return page.evaluate(async ({ sid, total, name }) => {
    const q = 'from=web&channel=web&devtype=web&platform_type=web';
    const base = 'https://www.zlketang.com/wxpub';
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const all = [];
    const pagesCount = Math.ceil(total / 10);
    for (let pg = 1; pg <= pagesCount; pg++) {
      const url = `${base}/solution_center/show_questions_v2?subject_id=${sid}&page=${pg}&limit=10&${q}`;
      const resp = await fetch(url, { credentials: 'include' });
      const j = await resp.json();
      const list = j.data && j.data.list ? j.data.list : [];
      all.push(...list);
      if (pg % 25 === 0) await sleep(50);
    }
    return all;
  }, { sid, total, name });
}

(async () => {
  const args = process.argv.slice(2).map(Number);
  const targets = args.length ? SUBJECTS.filter((s) => args.includes(s.sid)) : SUBJECTS;

  const browser = await connectDailyChrome({ ensureRunning: false, timeoutMs: 60000 });
  const pages = await browser.pages();
  const persons = pages.filter((p) => /personal\/index\.html/.test(p.url() || ''));
  const zlts = pages.filter((p) => /zlketang\.com/.test(p.url() || ''));
  const page = persons.length ? persons[persons.length - 1] : (zlts.length ? zlts[zlts.length - 1] : null);
  if (!page || typeof page.evaluate !== 'function') { console.log('[FAIL] page 无 evaluate'); await safeDisconnect(browser); process.exit(1); }

  for (const sub of targets) {
    // 1) 拉总量
    const url1 = `https://www.zlketang.com/wxpub/solution_center/show_questions_v2?subject_id=${sub.sid}&page=1&limit=10&from=web&channel=web&devtype=web&platform_type=web`;
    const first = await page.evaluate(async (u) => {
      const resp = await fetch(u, { credentials: 'include' });
      return await resp.json();
    }, url1);
    const total = first.data && first.data.pager ? first.data.pager.total : 0;
    if (!total) { console.log(`[${sub.name}] total=0，跳过`); continue; }
    console.log(`[${sub.name}] subject=${sub.sid} total=${total}`);

    const all = await fetchAllInPage(page, sub.sid, total, sub.name);
    console.log(`[${sub.name}] 拉取完成 ${all.length} 条`);

    // 2) 落原始 JSON
    const outDir = path.join(ROOT, 'data/_workspace/_account/zlketang/dayi');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, `${sub.sid}.json`), JSON.stringify(all, null, 2));

    // 3) 生成可读 MD 归位
    const mdDir = path.join(ROOT, `data/之了课堂/${sub.dir}/原始资源/答疑`);
    fs.mkdirSync(mdDir, { recursive: true });
    const mdIndex = [];
    all.forEach((q, i) => {
      const title = stripHtml(q.question_info || '').slice(0, 40).replace(/[\\/:*?"<>|\n]/g, ' ') || `答疑${i + 1}`;
      const seq = String(i + 1).padStart(4, '0');
      const md = [
        `# 答疑：${stripHtml(q.question_info || '').slice(0, 60)}`,
        ``,
        `> 来源：之了课堂答疑中心 · ${sub.name} · subject_id=${sub.sid}`,
        `> 时间：${q.create_time || ''} · 精华：${q.is_essence ? '是' : '否'} · 热度：${q.page_view || 0} 浏览 / ${q.thumbs_num || 0} 赞 / ${q.collect_num || 0} 收藏`,
        ``,
        `## 学员提问`,
        ``,
        stripHtml(q.question_info || ''),
        ``,
        q.imgs_url && q.imgs_url.length ? `**题目截图：**\n` + q.imgs_url.map((im) => `![截图](${im.url})`).join('\n') + `\n` : '',
        ``,
        `## 老师回答（${q.teacher_name || '专业指导'}）`,
        ``,
        stripHtml(q.reply_info || ''),
        ``,
      ].join('\n');
      const fname = `${seq}_${title}.md`;
      fs.writeFileSync(path.join(mdDir, fname), md);
      mdIndex.push({ seq, fname, title, essence: q.is_essence, views: q.page_view });
    });
    // 课程答疑 README
    const readme = [
      `# ${sub.name} · 答疑库（${all.length} 条）`,
      ``,
      `> 来源：之了课堂答疑中心（学员提问 + 专业指导老师回答，只读采集）`,
      `> 采集时间：${new Date().toISOString().slice(0, 10)}`,
      ``,
      `## 目录`,
      ``,
      ...mdIndex.map((m) => `- \`${m.fname}\`（${m.essence ? '精华' : ''}${m.views ? ` ${m.views}浏览` : ''}）`),
      ``,
    ].join('\n');
    fs.writeFileSync(path.join(mdDir, 'README.md'), readme);
    console.log(`[${sub.name}] MD 落盘 ${mdDir}`);
  }

  await safeDisconnect(browser);
  console.log('=== 答疑采集全部完成 ===');
  process.exit(0);
})().catch((e) => { console.error('[FAIL]', e && e.message); process.exit(1); });
