'use strict';
/**
 * download_course.js — 纯 Node 下载并解密单门 esnai 课程的全部 ts（不依赖浏览器播放）
 *
 * 输入：workspace/cap/<cw>/{pdx.json, playsafe.bin, meta.json}
 * 流程：匿名拉 secure 解密得 seed_const → 派生 stage1 → 解密 pdx 得 m3u8
 *       → 并发下载 ts（带重试、断点）→ AES 解密 → 落 raw/ts/seg_XXXX.ts
 *
 * 用法: node scripts/esnai/download_course.js --cw 10525 [--concurrency 12] [--limit N]
 *   --limit N 仅处理前 N 片（调试用）
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const { decryptSecure } = require('./polyv/polyv');
const { decryptPdx } = require('./polyv/polyv_pdx');
const { deriveStage1, decryptTs, parseM3u8 } = require('./polyv/polyv_key');

// 数据根可经环境变量覆盖；默认落在仓内 data 布局。
const REPO_ROOT = path.resolve(__dirname, '../../../');
const VIDEO_DIR = process.env.ESNAI_LOCAL_ROOT || path.join(REPO_ROOT, 'data', '上海国家会计学院', '资产评估');
const WORKSPACE = process.env.ESNAI_WORKSPACE || path.join(REPO_ROOT, 'data', '_workspace', 'esnai');
const CAP_DIR = path.join(WORKSPACE, 'cap');

function parseArgs(argv) {
  const a = {};
  for (let i = 2; i < argv.length; i += 1) {
    const k = argv[i];
    if (k.startsWith('--')) a[k.slice(2)] = (argv[i + 1] && !argv[i + 1].startsWith('--')) ? argv[++i] : true;
  }
  return a;
}
const sanitize = (n) => String(n).replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();

function httpsGet(url, { redirects = 0, timeout = 25000 } = {}) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('too many redirects'));
    const u = new URL(url);
    const rq = https.request({
      hostname: u.hostname, path: u.pathname + u.search,
      headers: { 'User-Agent': 'Mozilla/5.0 Chrome/158', Referer: 'https://ce.esnai.net/' },
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return resolve(httpsGet(new URL(res.headers.location, url).href, { redirects: redirects + 1 }));
      }
      if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
      const ch = [];
      res.on('data', (d) => ch.push(d));
      res.on('end', () => resolve(Buffer.concat(ch)));
    });
    rq.on('error', reject);
    rq.setTimeout(timeout, () => rq.destroy(new Error('timeout')));
    rq.end();
  });
}

async function main() {
  const args = parseArgs(process.argv);
  const cw = args.cw;
  if (!cw) throw new Error('必须提供 --cw <courseWareId>');
  const concurrency = parseInt(args.concurrency || '12', 10);
  const limit = args.limit ? parseInt(args.limit, 10) : 0;

  const capDir = path.join(CAP_DIR, cw);
  const meta = JSON.parse(fs.readFileSync(path.join(capDir, 'meta.json'), 'utf8'));
  const pdxBuf = fs.readFileSync(path.join(capDir, 'pdx.json'));
  const playBuf = fs.readFileSync(path.join(capDir, 'playsafe.bin'));
  const { vid } = meta;

  // 匿名拉 secure，解密得 seed_const
  const secRaw = await httpsGet(`https://player.polyv.net/secure/${vid}.json`);
  const secJson = JSON.parse(secRaw.toString('utf8'));
  const secInfo = decryptSecure(vid, secJson.body);
  const seedConst = secInfo.seed_const;
  const minSeekHole = seedConst / 2;

  const stage1 = deriveStage1(playBuf, minSeekHole);
  const m3u8 = decryptPdx(pdxBuf, seedConst);
  const { iv, segments } = parseM3u8(m3u8);
  const total = limit ? Math.min(limit, segments.length) : segments.length;

  const courseName = sanitize(meta.courseName);
  const outCourse = path.join(VIDEO_DIR, courseName);
  const tsDir = path.join(outCourse, 'raw', 'ts');
  fs.mkdirSync(tsDir, { recursive: true });

  console.log(`课程: ${courseName}`);
  console.log(`seed_const=${seedConst} stage1=${stage1.toString('hex')}`);
  console.log(`分片总数=${segments.length} 本次处理=${total} 并发=${concurrency}`);

  const segPath = (i) => path.join(tsDir, `seg_${String(i).padStart(4, '0')}.ts`);
  let done = 0;
  let skipped = 0;
  const failures = [];
  const t0 = Date.now();

  async function processOne(i) {
    const fp = segPath(i);
    if (fs.existsSync(fp) && fs.statSync(fp).size > 0) {
      skipped += 1;
    } else {
      let lastErr;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const enc = await httpsGet(segments[i]);
          const dec = decryptTs(enc, stage1, iv);
          fs.writeFileSync(fp, dec);
          lastErr = null;
          break;
        } catch (e) {
          lastErr = e;
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        }
      }
      if (lastErr) failures.push({ i, msg: lastErr.message });
    }
    done += 1;
    if (done % 50 === 0 || done === total) {
      const spd = (done / ((Date.now() - t0) / 1000)).toFixed(1);
      console.log(`进度 ${done}/${total}（跳过${skipped}，失败${failures.length}，${spd}片/秒）`);
    }
  }

  let cursor = 0;
  async function worker() {
    while (cursor < total) {
      const i = cursor;
      cursor += 1;
      await processOne(i);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));

  console.log(`\n下载阶段结束：成功落盘 ${done - failures.length}，跳过 ${skipped}，失败 ${failures.length}，耗时 ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  if (failures.length) {
    console.log('失败分片:', failures.slice(0, 20).map((f) => f.i).join(','));
    process.exitCode = 1;
  }
}

main().catch((e) => { console.error('[FAIL]', e.message); process.exit(1); });
