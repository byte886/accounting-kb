#!/usr/bin/env node
/**
 * build_kb.js — 之了课堂字幕 → 知识库（按课程/章组织，每讲一个 md + 课程 README 索引）
 * 用法: node build_kb.js
 * 输出: kb/{课程Key}/{章}/{seq}_{讲名}.md + kb/{课程Key}/README.md
 */
'use strict';

const fs = require('fs');
const path = require('path');

const DIR = __dirname;
const RAW = path.join(DIR, 'raw');
const KB = path.join(DIR, 'kb');

// 课程目录映射（raw 目录 → kb 课程 key/名称/老师）
const COURSES = [
  { raw: '10495_2026_518', key: '01-审计',        name: '注册会计师-审计',           teacher: '张恒超', lectures: 144 },
  { raw: '10511_2026_29',  key: '02-税法',        name: '注册会计师-税法',           teacher: '刘琪',   lectures: 160 },
  { raw: '10509_2026_2',   key: '03-财务成本管理', name: '注册会计师-财务成本管理',   teacher: '戚纯生', lectures: 138 },
  { raw: '10513_2026_29',  key: '04-经济法',      name: '注册会计师-经济法',         teacher: '刘琪',   lectures: 153 },
  { raw: '10515_2026_578', key: '05-公司战略与风险管理', name: '注册会计师-公司战略与风险管理', teacher: '张汶汶', lectures: 127 },
  { raw: '10493_2026_1',   key: '06-会计',        name: '注册会计师-会计',           teacher: '马勇',   lectures: 238 },
  { raw: '10572_2026_1',   key: '07-初级会计实务', name: '初级会计职称-初级会计实务', teacher: '马勇',   lectures: 120 },
  { raw: '10573_2026_1',   key: '08-初级经济法基础', name: '初级会计职称-经济法基础', teacher: '马勇',   lectures: 95 },
];

function sanitize(name) {
  return String(name).replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();
}

// 解析 VTT → [{time: '00:00.0', text}]
function parseVtt(content) {
  const cues = [];
  const lines = content.split('\n');
  let i = 0;
  // 跳过 WEBVTT 头
  while (i < lines.length && !lines[i].includes('-->')) i++;
  for (; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.includes('-->')) {
      const m = line.match(/(\d{2}:\d{2}:\d{2}\.\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}\.\d{3})/);
      const start = m ? m[1] : '';
      const startShort = start ? start.slice(0, 8) : '';
      // 收集文本（到空行）
      const texts = [];
      let j = i + 1;
      while (j < lines.length && lines[j].trim() !== '') {
        texts.push(lines[j].trim());
        j++;
      }
      if (texts.length) cues.push({ time: startShort, text: texts.join(' ') });
      i = j;
    }
  }
  return cues;
}

(async () => {
  fs.mkdirSync(KB, { recursive: true });
  const summary = [];

  for (const c of COURSES) {
    const rawDir = path.join(RAW, c.raw);
    if (!fs.existsSync(rawDir)) { console.log(`[SKIP] ${c.key} 无 raw 目录`); continue; }
    const kbDir = path.join(KB, c.key);
    fs.mkdirSync(kbDir, { recursive: true });

    // 遍历章目录
    const chapters = fs.readdirSync(rawDir).filter((d) => fs.statSync(path.join(rawDir, d)).isDirectory());
    let totalMd = 0;
    const chapterIndex = [];

    for (const ch of chapters) {
      const chDir = path.join(rawDir, ch);
      const vtts = fs.readdirSync(chDir).filter((f) => f.endsWith('.vtt')).sort((a, b) => a.localeCompare(b, 'zh-CN', { numeric: true }));
      if (!vtts.length) continue;
      const outChDir = path.join(kbDir, sanitize(ch));
      fs.mkdirSync(outChDir, { recursive: true });

      const items = [];
      for (const vtt of vtts) {
        const vttPath = path.join(chDir, vtt);
        const content = fs.readFileSync(vttPath, 'utf8');
        const cues = parseVtt(content);
        if (!cues.length) { console.log(`  [空] ${c.key}/${ch}/${vtt}`); continue; }
        const mdName = vtt.replace(/\.vtt$/, '.md');
        const mdPath = path.join(outChDir, mdName);
        const title = mdName.replace(/^\d+_/, '').replace(/\.md$/, '');
        const durMin = Math.round(cues.length * 0);
        // 生成 md
        const body = cues.map((cue) => `[${cue.time}] ${cue.text}`).join('\n\n');
        const md = `# ${title}\n\n> 来源：之了课堂《${c.name}》 · ${c.teacher} 主讲\n> 字幕版本：${vtt}\n> 转文稿：AI 字幕（平台 VTT）\n\n## 转写文稿\n\n${body}\n`;
        fs.writeFileSync(mdPath, md, 'utf8');
        totalMd++;
        items.push({ seq: mdName, title, cues: cues.length });
      }
      chapterIndex.push({ chapter: ch, count: items.length, first: items[0] && items[0].title });
    }

    // 课程 README
    const readme = `# ${c.name}（${c.teacher} 主讲）\n\n> 之了课堂 ${c.raw} 课程知识库\n> 内容：${c.lectures} 讲字幕转文稿（每讲一个 md）\n> 生成时间：${new Date().toISOString().slice(0, 10)}\n\n## 章节目录\n\n${chapterIndex.map((ci) => `- **${ci.chapter}**（${ci.count} 讲）`).join('\n')}\n\n## 统计\n\n- 总讲数：${totalMd}\n- 章节数：${chapterIndex.length}\n`;
    fs.writeFileSync(path.join(kbDir, 'README.md'), readme, 'utf8');
    summary.push({ key: c.key, name: c.name, totalMd });
    console.log(`[OK] ${c.key} ${c.name}: ${totalMd} 讲转文稿 / ${chapterIndex.length} 章`);
  }

  // 总 README
  const allReadme = `# 之了课堂知识库（手机号 13809212346）\n\n> 8 门课 · ${summary.reduce((a, s) => a + s.totalMd, 0)} 讲字幕转文稿\n> 数据源：zlketang.com 平台 AI 字幕（VTT），按课/章组织\n\n| 课程 | 讲数 |\n|------|------|\n${summary.map((s) => `| [${s.name}](${s.key}/README.md) | ${s.totalMd} |`).join('\n')}\n`;
  fs.writeFileSync(path.join(KB, 'README.md'), allReadme, 'utf8');
  console.log(`\n知识库生成完成：${summary.length} 门课，总 ${summary.reduce((a, s) => a + s.totalMd, 0)} 讲`);
})().catch((e) => { console.error(e); process.exit(1); });
