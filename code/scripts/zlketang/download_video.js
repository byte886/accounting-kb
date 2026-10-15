#!/usr/bin/env node
/**
 * download_video.js — 下载之了课堂视频（m3u8 → TS → ffmpeg 合并 mp4）
 * 用法: node download_video.js <catalog.json> <输出根目录> [--limit=N] [--seq=,]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const https = require('https');
const http = require('http');

const catalogPath = process.argv[2];
const outRoot = process.argv[3];
if (!catalogPath || !outRoot) { console.error('用法: node download_video.js <catalog.json> <输出根目录>'); process.exit(1); }

const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
const videos = catalog.videos || catalog.lectures || [];

function sanitize(name) {
  return String(name).replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();
}

function download(url, filePath) {
  return new Promise((resolve) => {
    const mod = url.startsWith('https') ? https : http;
    const req = mod.get(url, { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://www.zlketang.com/' } }, (res) => {
      if (res.statusCode >= 400) { resolve({ ok: false, code: res.statusCode }); res.resume(); return; }
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) { resolve(download(res.headers.location, filePath)); return; }
      const ws = fs.createWriteStream(filePath);
      res.pipe(ws);
      ws.on('finish', () => { ws.close(); resolve({ ok: true }); });
      ws.on('error', () => { resolve({ ok: false, code: -1 }); });
    });
    req.on('error', () => resolve({ ok: false, code: -2 }));
    req.setTimeout(30000, () => { req.destroy(); resolve({ ok: false, code: -3 }); });
  });
}

// 下载 m3u8 + 分片 → mp4
async function downloadVideo(v, workDir) {
  const hls = v.hls;
  if (!hls) return { ok: false, reason: 'no hls' };
  fs.mkdirSync(workDir, { recursive: true });
  const m3u8File = path.join(workDir, 'playlist.m3u8');
  const r = await download(hls, m3u8File);
  if (!r.ok) return { ok: false, reason: 'm3u8 dl fail ' + r.code };
  const content = fs.readFileSync(m3u8File, 'utf8');
  if (!content.includes('#EXTINF')) return { ok: false, reason: 'm3u8 empty' };

  // 重写本地 m3u8：分片改为绝对路径（去 query），ffmpeg hls demuxer 合并
  const base = hls.substring(0, hls.lastIndexOf('/') + 1);
  const segs = [];
  const lines = content.split('\n');
  const segIdx = [];
  lines.forEach((line, i) => {
    const t = line.trim();
    if (t && !t.startsWith('#')) { segs.push(t); segIdx.push(i); }
  });
  if (!segs.length) return { ok: false, reason: 'no segments' };

  const absWork = path.resolve(workDir);
  const tsDir = path.join(absWork, 'ts');
  fs.mkdirSync(tsDir, { recursive: true });
  // 并发下载
  const CONC = 8;
  let fail = 0;
  const queue = segs.map((s, i) => ({ s, i }));
  const workers = Array.from({ length: CONC }, async () => {
    while (queue.length) {
      const { s, i } = queue.shift();
      const u = s.startsWith('http') ? s : base + s;
      const f = path.join(tsDir, `seg_${String(i).padStart(4, '0')}.ts`);
      if (fs.existsSync(f) && fs.statSync(f).size > 0) continue;
      const rr = await download(u, f);
      if (!rr.ok) { fail++; }
    }
  });
  await Promise.all(workers);
  if (fail) return { ok: false, reason: `${fail}/${segs.length} segments fail` };

  // 重写 m3u8：分片行替换为绝对本地路径
  const localM3u8 = path.join(absWork, 'local.m3u8');
  const newLines = lines.slice();
  segIdx.forEach((idx, i) => {
    newLines[idx] = path.join(tsDir, `seg_${String(i).padStart(4, '0')}.ts`);
  });
  fs.writeFileSync(localM3u8, newLines.join('\n'), 'utf8');
  const outMp4 = absWork + '.mp4';
  try {
    execFileSync('ffmpeg', ['-y', '-i', localM3u8, '-c', 'copy', '-movflags', '+faststart', outMp4], { stdio: 'pipe' });
  } catch (e) {
    const errMsg = e && e.stderr ? e.stderr.toString().slice(-300) : (e && e.message || '');
    return { ok: false, reason: 'ffmpeg fail: ' + errMsg.slice(0, 200) };
  }
  // 清理 ts 与 m3u8（保留 local.m3u8 供诊断）
  fs.rmSync(tsDir, { recursive: true, force: true });
  fs.unlinkSync(m3u8File);
  return { ok: true, file: outMp4, segments: segs.length };
}

(async () => {
  const limitArg = process.argv.find((a) => a.startsWith('--limit='));
  const seqArg = process.argv.find((a) => a.startsWith('--seq='));
  let targets = videos;
  if (limitArg) targets = videos.slice(0, Number(limitArg.split('=')[1]));
  if (seqArg) { const seqs = seqArg.split('=')[1].split(',').map(Number); targets = videos.filter((v) => seqs.includes(v.seq)); }

  fs.mkdirSync(outRoot, { recursive: true });
  let ok = 0, failCount = 0;
  const fails = [];
  for (const v of targets) {
    const ch = sanitize(v.chapter || v.chapter_name || '未分章');
    const dir = path.join(outRoot, ch);
    fs.mkdirSync(dir, { recursive: true });
    const workDir = path.join(dir, `${String(v.seq).padStart(3, '0')}_${sanitize(v.item_name)}_work`);
    const r = await downloadVideo(v, workDir);
    if (r.ok) {
      ok++;
      console.log(`OK [${v.seq}] ${v.item_name} ${r.segments}seg -> ${path.basename(r.file)}`);
    } else {
      failCount++;
      fails.push({ seq: v.seq, name: v.item_name, reason: r.reason });
      console.log(`FAIL [${v.seq}] ${v.item_name}: ${r.reason}`);
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  }
  console.log(`视频下载完成: 成功 ${ok} / 失败 ${failCount} / 总计 ${targets.length}`);
  if (fails.length) { console.log('失败明细(前20):'); fails.slice(0, 20).forEach((f) => console.log(' -', f.seq, f.name, f.reason)); }
})().catch((e) => { console.error(e); process.exit(1); });
