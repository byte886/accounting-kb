'use strict';
/**
 * merge_course.js — 合并 raw/ts 下全部解密分片为成品 mp4（concat demuxer，流复制不重编码）
 *
 * 用法: node scripts/esnai/merge_course.js --cw 10525 [--force]
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { decryptSecure } = require('./polyv/polyv');
const https = require('https');

const REPO_ROOT = path.resolve(__dirname, '../../../');
const VIDEO_DIR = process.env.ESNAI_LOCAL_ROOT || path.join(REPO_ROOT, 'data', '上海国家会计学院', '资产评估');
const WORKSPACE = process.env.ESNAI_WORKSPACE || path.join(REPO_ROOT, 'data', '_workspace', 'esnai');
const CAP_DIR = path.join(WORKSPACE, 'cap');
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const FFPROBE = process.env.FFPROBE || 'ffprobe';

function parseArgs(argv) {
  const a = {};
  for (let i = 2; i < argv.length; i += 1) {
    const k = argv[i];
    if (k.startsWith('--')) a[k.slice(2)] = (argv[i + 1] && !argv[i + 1].startsWith('--')) ? argv[++i] : true;
  }
  return a;
}
const sanitize = (n) => String(n).replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();

function httpsGet(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('too many redirects'));
    const u = new URL(url);
    const rq = https.request({
      hostname: u.hostname, path: u.pathname + u.search,
      headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://ce.esnai.net/' },
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return resolve(httpsGet(new URL(res.headers.location, url).href, redirects + 1));
      }
      if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
      const ch = [];
      res.on('data', (d) => ch.push(d));
      res.on('end', () => resolve(Buffer.concat(ch)));
    });
    rq.on('error', reject);
    rq.end();
  });
}

async function main() {
  const args = parseArgs(process.argv);
  const cw = args.cw;
  if (!cw) throw new Error('必须提供 --cw <courseWareId>');

  const meta = JSON.parse(fs.readFileSync(path.join(CAP_DIR, cw, 'meta.json'), 'utf8'));
  const courseName = sanitize(meta.courseName);
  const outCourse = path.join(VIDEO_DIR, courseName);
  const tsDir = path.join(outCourse, 'raw', 'ts');

  const segs = fs.readdirSync(tsDir).filter((f) => f.endsWith('.ts')).sort();
  if (!segs.length) throw new Error('无分片可合并: ' + tsDir);

  // 期望分片数：从 m3u8 不便再取，这里用连续编号校验
  const outMp4 = path.join(outCourse, `${courseName}.mp4`);
  if (fs.existsSync(outMp4) && args.force !== true) {
    console.log(`[跳过] 成品已存在: ${outMp4}（--force 覆盖）`);
    return;
  }

  // concat 列表（绝对路径，safe 0）
  const listPath = path.join(tsDir, '_concat.txt');
  const list = segs.map((f) => `file '${path.join(tsDir, f).replace(/'/g, "'\\''")}'`).join('\n');
  fs.writeFileSync(listPath, list);

  console.log(`合并 ${segs.length} 个分片 → ${outMp4}`);
  execFileSync(FFMPEG, [
    '-y', '-f', 'concat', '-safe', '0', '-i', listPath,
    '-c', 'copy', '-movflags', '+faststart', outMp4,
  ], { stdio: ['ignore', 'ignore', 'inherit'] });

  // 校验
  const probe = execFileSync(FFPROBE, [
    '-v', 'error', '-show_entries', 'format=duration',
    '-show_entries', 'stream=codec_type,codec_name,width,height,channels',
    '-of', 'json', outMp4,
  ], { encoding: 'utf8' });
  const p = JSON.parse(probe);
  const dur = p.format && parseFloat(p.format.duration);
  const streams = (p.streams || []).map((s) => `${s.codec_type}:${s.codec_name}${s.width ? ` ${s.width}x${s.height}` : ''}`);

  // 源时长对比（匿名拉 secure）
  let sourceDur = 0;
  try {
    const secRaw = await httpsGet(`https://player.polyv.net/secure/${meta.vid}.json`);
    const secInfo = decryptSecure(meta.vid, JSON.parse(secRaw.toString('utf8')).body);
    sourceDur = parseFloat(secInfo.duration);
  } catch (e) { console.log('源时长获取失败，跳过对比:', e.message); }

  console.log(`[OK] 成品 ${outMp4}`);
  console.log(`  时长=${dur ? dur.toFixed(1) : '?'}s  流=${streams.join(' | ')}`);
  if (sourceDur) {
    const diff = Math.abs(dur - sourceDur);
    console.log(`  源时长=${sourceDur.toFixed(1)}s 偏差=${diff.toFixed(1)}s ${diff > Math.max(3, sourceDur * 0.02) ? '⚠️ 偏差偏大' : '✓'}`);
  }
}

main().catch((e) => { console.error('[FAIL]', e.message); process.exit(1); });
