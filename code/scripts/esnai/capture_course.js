'use strict';
/**
 * capture_course.js — 单门 esnai 课程的浏览器采集（一次播放几秒，抓三样）
 *
 * 采集产物落 workspace/cap/<courseWareId>/：
 *   meta.json    vid、courseName、cw、oi
 *   pdx.json     子清单 pdx 原始响应（JSON，含加密 body）
 *   playsafe.bin playsafe 一次性返回的 32 字节原始 key
 *
 * 用法: node scripts/esnai/capture_course.js --cw 10525 --oi 104271611
 * 已存在且完整时默认跳过，--force 强制重采。
 */
const fs = require('fs');
const path = require('path');
const { connectDailyChrome, safeDisconnect } = require('../cdp/connect_browser');

const REPO_ROOT = path.resolve(__dirname, '../../../');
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

async function capture(cw, oi) {
  const browser = await connectDailyChrome({ ensureRunning: false, timeoutMs: 60000, protocolTimeout: 150000 });
  let page;
  try {
    page = await browser.newPage();
    const cdp = await page.createCDPSession();
    await cdp.send('Network.enable');

    const ids = { secure: null, sub: null, play: null };
    cdp.on('Network.responseReceived', (ev) => {
      const u = ev.response.url;
      if (u.includes('/secure/') && !ids.secure) ids.secure = ev.requestId;
      if (u.includes('_1.pdx?pid') && !ids.sub) ids.sub = ev.requestId;
      if (u.includes('playsafe') && !ids.play) ids.play = ev.requestId;
    });

    await page.goto(`https://ce.esnai.net/cpvcas/studyView.do?courseWareId=${cw}&orderItemId=${oi}`,
      { waitUntil: 'domcontentloaded', timeout: 30000 });
    await new Promise((r) => setTimeout(r, 4000));

    // 取 vid / 课程名
    const info = await page.evaluate(({ cw, oi }) => {
      const body = new URLSearchParams({ orderItemId: oi, courseWareId: cw }).toString();
      return fetch('/cpvcas/studyView/studyViewCourseInfo.do', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body, credentials: 'include',
      }).then((r) => r.json());
    }, { cw, oi });
    const courseware = (info.data && info.data.courseware) || {};
    const vid = courseware.mp4Url3;
    const courseName = (info.data.courses && info.data.courses.courseName) || vid;
    if (!vid) throw new Error('未返回 vid: ' + JSON.stringify(info).slice(0, 200));

    // 触发播放，让 pdx / playsafe 请求发生
    await page.evaluate(() => {
      const b = document.querySelector('.pv-icon-btn-play');
      if (b) b.click();
      const v = document.querySelector('video');
      if (v) v.play().catch(() => {});
    }).catch(() => {});

    // 等待三个响应齐全（最多 ~20s）
    for (let i = 0; i < 20; i += 1) {
      if (ids.sub && ids.play && ids.secure) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    if (!ids.sub || !ids.play) throw new Error(`采集不全: sub=${!!ids.sub} play=${!!ids.play} secure=${!!ids.secure}`);

    const bodyBuf = async (id) => {
      const r = await cdp.send('Network.getResponseBody', { requestId: id });
      return Buffer.from(r.body, r.base64Encoded ? 'base64' : 'utf8');
    };
    const pdxBuf = await bodyBuf(ids.sub);
    const playBuf = await bodyBuf(ids.play);

    const outDir = path.join(CAP_DIR, cw);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'pdx.json'), pdxBuf);
    fs.writeFileSync(path.join(outDir, 'playsafe.bin'), playBuf);
    fs.writeFileSync(path.join(outDir, 'meta.json'), JSON.stringify({ cw, oi, vid, courseName }, null, 2));
    return { vid, courseName, pdx: pdxBuf.length, play: playBuf.length };
  } finally {
    if (page) await page.close().catch(() => {});
    await safeDisconnect(browser);
  }
}

async function main() {
  const args = parseArgs(process.argv);
  const cw = args.cw, oi = args.oi;
  if (!cw || !oi) throw new Error('必须提供 --cw <courseWareId> --oi <orderItemId>');
  const outDir = path.join(CAP_DIR, cw);
  const complete = ['pdx.json', 'playsafe.bin', 'meta.json'].every((f) => fs.existsSync(path.join(outDir, f)));
  if (complete && args.force !== true) {
    console.log(`[跳过] 采集已存在: ${outDir}（--force 可重采）`);
    return;
  }
  const r = await capture(cw, oi);
  console.log(`[OK] cw=${cw} vid=${r.vid} pdx=${r.pdx}B playsafe=${r.play}B course=${r.courseName}`);
}

main().catch((e) => { console.error('[FAIL]', e.message); process.exit(1); });
