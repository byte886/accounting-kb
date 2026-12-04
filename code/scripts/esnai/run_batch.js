'use strict';
/**
 * run_batch.js — 新流水线批量编排：每门课依次 capture → download → merge
 *
 * 每阶段 spawn 独立子进程（隔离崩溃），成品 mp4 已存在则该门跳过。
 * 单门失败不中断其余，状态落 workspace/run_batch_status.json。
 *
 * 用法:
 *   node scripts/esnai/run_batch.js                # 全量（已完成自动跳过）
 *   node scripts/esnai/run_batch.js --only 5,6,7   # 只跑清单序号（1 起）
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const REPO_ROOT = path.resolve(__dirname, '../../../');
const WORKSPACE = process.env.ESNAI_WORKSPACE || path.join(REPO_ROOT, 'data', '_workspace', 'esnai');
const SELECTED = path.join(WORKSPACE, 'selected.json');
const STATUS = path.join(WORKSPACE, 'run_batch_status.json');
const SCRIPTS = __dirname;
const VIDEO_DIR = process.env.ESNAI_LOCAL_ROOT || path.join(REPO_ROOT, 'data', '上海国家会计学院', '资产评估');

const sanitize = (n) => String(n).replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();

function parseArgs(argv) {
  const a = {};
  for (let i = 2; i < argv.length; i += 1) {
    const k = argv[i];
    if (k.startsWith('--')) a[k.slice(2)] = (argv[i + 1] && !argv[i + 1].startsWith('--')) ? argv[++i] : true;
  }
  return a;
}

function runStep(script, args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(SCRIPTS, script), ...args], {
      cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env },
    });
    let out = '';
    child.stdout.on('data', (d) => { out += d; process.stdout.write(d); });
    child.stderr.on('data', (d) => { out += d; process.stderr.write(d); });
    child.on('close', (code) => resolve({ code, out: out.slice(-3000) }));
  });
}

async function main() {
  const args = parseArgs(process.argv);
  const list = JSON.parse(fs.readFileSync(SELECTED, 'utf8'));
  const only = args.only ? String(args.only).split(',').map((s) => parseInt(s.trim(), 10)).filter(Boolean) : null;
  const targets = list.map((c, i) => ({ c, i: i + 1 })).filter(({ i }) => !only || only.includes(i));

  let status = {};
  if (fs.existsSync(STATUS)) { try { status = JSON.parse(fs.readFileSync(STATUS, 'utf8')); } catch { status = {}; } }

  for (const { c, i } of targets) {
    const cw = c.courseWareId;
    const oi = c.orderItemId;
    console.log(`\n========== [${i}] ${c.title} (cw=${cw}) ==========`);

    // 成品是否已存在：需先采集拿课程名，这里用 cap meta（若有）；否则跑一遍 capture
    const steps = [
      ['capture_course.js', ['--cw', cw, '--oi', oi]],
      ['download_course.js', ['--cw', cw, '--concurrency', '16']],
      ['merge_course.js', ['--cw', cw]],
    ];

    let failed = null;
    let stepOut = '';
    for (const [script, sargs] of steps) {
      const r = await runStep(script, sargs);
      stepOut = r.out;
      if (r.code !== 0) { failed = script; break; }
    }

    // 读 cap meta 确认课程名/成品
    let courseName = '';
    const metaPath = path.join(WORKSPACE, 'cap', cw, 'meta.json');
    if (fs.existsSync(metaPath)) courseName = JSON.parse(fs.readFileSync(metaPath, 'utf8')).courseName;
    const mp4 = courseName ? path.join(VIDEO_DIR, sanitize(courseName), `${sanitize(courseName)}.mp4`) : '';
    const ok = !failed && mp4 && fs.existsSync(mp4);

    status[cw] = {
      idx: i, title: c.title, teacher: c.teacher, hours: c.hours,
      courseWareId: cw, orderItemId: oi,
      status: ok ? 'ok' : 'fail', failedStep: failed,
      mp4, updatedAt: new Date().toISOString(),
      tail: ok ? '' : stepOut,
    };
    fs.writeFileSync(STATUS, JSON.stringify(status, null, 2));
    console.log(`----- [${i}] ${ok ? 'OK' : 'FAIL @ ' + failed} -----`);
  }

  const summary = Object.values(status);
  const okN = summary.filter((s) => s.status === 'ok').length;
  const failN = summary.filter((s) => s.status === 'fail').length;
  console.log(`\n===== 汇总：成功 ${okN}，失败 ${failN}，共 ${summary.length} =====`);
  if (failN) {
    summary.filter((s) => s.status === 'fail').forEach((s) => console.log(`  失败：${s.title} (cw=${s.courseWareId}) @ ${s.failedStep}`));
    process.exit(2);
  }
}

main().catch((e) => { console.error('[BATCH-FAIL]', e.message); process.exit(1); });
