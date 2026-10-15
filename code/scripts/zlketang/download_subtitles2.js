#!/usr/bin/env node
/**
 * download_subtitles2.js — 基于 probe36 的 catalog（lectures[]）批量下载 VTT 字幕
 * 用法: node download_subtitles2.js <catalog.json> <输出目录>
 */
'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

const catalogPath = process.argv[2];
const outRoot = process.argv[3];
if (!catalogPath || !outRoot) { console.error('用法: node download_subtitles2.js <catalog.json> <输出目录>'); process.exit(1); }

const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
const lectures = catalog.lectures || [];
// 章映射：chapter_id → 章名（catalog.chapters）
const chMap = new Map((catalog.chapters || []).map((c) => [String(c.id), c.name]));

function sanitize(name) {
  return String(name).replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();
}

function download(url, filePath) {
  return new Promise((resolve) => {
    const mod = url.startsWith('https') ? https : http;
    const req = mod.get(url, { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://www.zlketang.com/' } }, (res) => {
      if (res.statusCode >= 400) { resolve({ ok: false, code: res.statusCode, url }); res.resume(); return; }
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) { resolve(download(res.headers.location, filePath)); return; }
      const ws = fs.createWriteStream(filePath);
      res.pipe(ws);
      ws.on('finish', () => { ws.close(); resolve({ ok: true, code: res.statusCode, url }); });
      ws.on('error', () => { resolve({ ok: false, code: -1, url }); });
    });
    req.on('error', () => resolve({ ok: false, code: -2, url }));
    req.setTimeout(20000, () => { req.destroy(); resolve({ ok: false, code: -3, url }); });
  });
}

(async () => {
  fs.mkdirSync(outRoot, { recursive: true });
  let ok = 0, fail = 0;
  const fails = [];
  const CONC = 6;
  const queue = lectures.slice();
  const workers = Array.from({ length: CONC }, async () => {
    while (queue.length) {
      const v = queue.shift();
      const vid = v.video_id;
      const vttUrl = `https://image.zlketang.com/project/subtitle/${vid % 1000}/${vid}.vtt${v.subtitle_version > 1 ? '?v=' + v.subtitle_version : ''}`;
      const safeCh = sanitize(chMap.get(String(v.chapter_id)) || v.chapter_name || '未分章');
      const dir = path.join(outRoot, safeCh);
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `${String(v.seq).padStart(3, '0')}_${sanitize(v.item_name)}.vtt`);
      const r = await download(vttUrl, file);
      if (r.ok) {
        const sz = fs.statSync(file).size;
        if (sz > 200) ok++;
        else { fail++; fails.push({ v: v.item_name, code: 'tiny', url: vttUrl }); fs.unlinkSync(file); }
      } else {
        fail++; fails.push({ v: v.item_name, code: r.code, url: vttUrl });
      }
    }
  });
  await Promise.all(workers);
  console.log(`字幕下载完成: 成功 ${ok} / 失败 ${fail} / 总计 ${lectures.length}`);
  if (fails.length) { console.log('失败明细(前20):'); fails.slice(0, 20).forEach((f) => console.log(' -', f.code, f.v, f.url)); }
})().catch((e) => { console.error(e); process.exit(1); });
