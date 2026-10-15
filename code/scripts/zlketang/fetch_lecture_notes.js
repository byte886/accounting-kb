'use strict';
/**
 * 之了课堂讲义批量采集（video_detail → data.point 讲义 HTML → MD）
 *
 * 用法: node fetch_lecture_notes.js [course_id] [teacher_id]
 *   示例: node fetch_lecture_notes.js 10495 518      # 审计（张恒超）
 * 依赖: catalog_{cid}_y2026_t{tid}.json（含 lectures[]）; connect_browser.js
 * 输出: data/之了课堂/CPA/{课程}/原始资源/讲义/{章名}/NN_讲名_讲义.md
 * 幂等: 已存在的讲自动跳过; 记录日志到 {课}/原始资源/讲义/采集日志.md
 */
const path = require('path');
const fs = require('fs');
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser.js');

const ROOT = '/Users/wenjiechen/Desktop/accounting-kb/data/之了课堂/CPA';
const WS = '/Users/wenjiechen/Desktop/accounting-kb/data/_workspace/_account/zlketang';

// 课程目录: cid -> {dir, teacher_id, teacher_name}
const COURSES = {
  '10495': { dir: '审计（张恒超）', tid: '518' },
  '10493': { dir: '会计（注会）', tid: '1' },
  '10513': { dir: '经济法（注会）', tid: '29' },
  '10515': { dir: '战略', tid: '578' },
  '10511': { dir: '税法', tid: '29' },
  '10509': { dir: '财务成本管理', tid: '2' },
  '10572': { dir: '初级会计实务', tid: '1' },
  '10573': { dir: '初级经济法基础', tid: '1' },
};

function htmlToMd(html) {
  if (!html) return '';
  return html
    .replace(/<p[^>]*>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<table[^>]*>/gi, '\n【表格】\n')
    .replace(/<\/table>/gi, '\n【表格结束】\n')
    .replace(/<tr[^>]*>/gi, '')
    .replace(/<\/tr>/gi, '\n')
    .replace(/<td[^>]*>/gi, ' | ')
    .replace(/<\/td>/gi, '')
    .replace(/<th[^>]*>/gi, ' | ')
    .replace(/<\/th>/gi, '')
    .replace(/<h([1-6])[^>]*>/gi, (m, n) => '\n' + '#'.repeat(Number(n)) + ' ')
    .replace(/<\/h[1-6]>/gi, '\n')
    .replace(/<strong>/gi, '**').replace(/<\/strong>/gi, '**')
    .replace(/<b>/gi, '**').replace(/<\/b>/gi, '**')
    .replace(/<em>/gi, '*').replace(/<\/em>/gi, '*')
    .replace(/<u[^>]*>/gi, '').replace(/<\/u>/gi, '')
    .replace(/<span[^>]*>/gi, '').replace(/<\/span>/gi, '')
    .replace(/<div[^>]*>/gi, '\n').replace(/<\/div>/gi, '\n')
    .replace(/<img[^>]*src="([^"]+)"[^>]*>/gi, (m, s) => `![img](${s})\n`)
    .replace(/<a[^>]*href="([^"]+)"[^>]*>/gi, (m, h) => `[link](${h})`)
    .replace(/<\/a>/gi, '')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"')
    .replace(/<[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function main() {
  const cid = process.argv[2] || '10495';
  const cfg = COURSES[cid];
  if (!cfg) { console.error('未知 course_id:', cid); process.exit(1); }
  const catalogFile = path.join(WS, `catalog_${cid}_y2026_t${cfg.tid}.json`);
  if (!fs.existsSync(catalogFile)) { console.error('缺少目录文件:', catalogFile); process.exit(1); }
  const catalog = JSON.parse(fs.readFileSync(catalogFile, 'utf-8'));
  const lectures = catalog.lectures || [];
  console.log(`课程 ${cid} ${cfg.dir}: ${lectures.length} 讲`);

  const notesRoot = path.join(ROOT, cfg.dir, '原始资源', '讲义');
  fs.mkdirSync(notesRoot, { recursive: true });

  const browser = await connectDailyChrome({ ensureRunning: false, timeoutMs: 60000 });
  const pages = await browser.pages();
  const ctx = pages.find(p => p.url().includes('zlketang.com')) || pages[0];

  let ok = 0, skip = 0, fail = 0;
  const failures = [];
  const logLines = [`# 讲义采集日志（${new Date().toISOString().slice(0,10)}）`, '', `课程：${cfg.dir}（cid=${cid}）`, `总讲数：${lectures.length}`, ''];

  for (const lec of lectures) {
    const itemId = lec.item_id, name = lec.item_name, ch = lec.chapter_name || '';
    // 章目录名：序号+章名（catalog 里 chapter_name 已是 "第一章 审计概述"）
    const chDir = ch.replace(/[\\/:*?"<>|]/g, '_');
    const fname = `${String(lec.seq).padStart(3, '0')}_${name.replace(/[\\/:*?"<>|]/g, '_')}_讲义.md`;
    const outDir = path.join(notesRoot, chDir);
    const outFile = path.join(outDir, fname);
    if (fs.existsSync(outFile)) { skip++; continue; }
    fs.mkdirSync(outDir, { recursive: true });

    try {
      const r = await ctx.evaluate(async ({ cid, itemId }) => {
        const resp = await fetch(`https://www.zlketang.com/wxpub/api/video_detail?course_id=${cid}&course_section_id=${itemId}`, { credentials: 'include' });
        const j = await resp.json();
        return j;
      }, { cid, itemId });
      if (r.errcode !== 0 || !r.data) { throw new Error(`errcode=${r.errcode}`); }
      const d = r.data;
      const md = [
        `# ${name}`,
        '',
        `> 课程：${cfg.dir} ｜ 章节：${ch} ｜ 视频：${d.video_name || ''}（${d.duration || ''}秒）`,
        `> 来源：之了课堂 video_detail（course_id=${cid}, section_id=${itemId}）`,
        '',
        htmlToMd(d.point || ''),
        '',
      ].join('\n');
      fs.writeFileSync(outFile, md);
      ok++;
      logLines.push(`- [OK] ${ch} / ${name}`);
    } catch (e) {
      fail++;
      failures.push(`${ch} / ${name}: ${e.message}`);
      logLines.push(`- [FAIL] ${ch} / ${name}: ${e.message}`);
    }
    // 控制节奏（防风控）
    await new Promise(res => setTimeout(res, 400));
  }

  logLines.push('', `完成：OK=${ok} 跳过=${skip} 失败=${fail}`);
  fs.writeFileSync(path.join(notesRoot, '采集日志.md'), logLines.join('\n'));
  console.log(`\n结果: OK=${ok} 跳过=${skip} 失败=${fail}`);
  if (failures.length) console.log('失败明细:\n' + failures.join('\n'));
  await safeDisconnect(browser);
  process.exit(0);
}

main().catch(e => { console.error('[FATAL]', e); process.exit(1); });
