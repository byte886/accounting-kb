/**
 * login_esnai.js — esnai.net 账号登录辅助（凭证走环境变量，不落盘）
 *
 * 用法：
 *   ESNAI_CERT=<证书号> ESNAI_IDCARD=<身份证号> node scripts/esnai/login_esnai.js prepare
 *   node scripts/esnai/login_esnai.js submit <验证码>
 *
 * 流程：prepare 开弹窗、填证书号/身份证、拉验证码图到 workspace/captcha_login.png 并读出验证码 key；
 *       submit 填验证码、调 userLogin()，轮询是否跳转到 study.do，返回成功/失败提示。
 * 登录接口：POST /cpvcas/login.do {username,password,loginType,verificationCode,verificationCodeKey}
 */
'use strict';
const fs = require('fs');
const path = require('path');
const {
  connectDailyChrome, findPage, safeDisconnect,
} = require('../cdp/connect_browser');

const REPO_ROOT = path.resolve(__dirname, '../../../');
const WORKSPACE = process.env.ESNAI_WORKSPACE || path.join(REPO_ROOT, 'data', '_workspace', 'esnai');
const CAPTCHA = path.join(WORKSPACE, 'captcha_login.png');
const HOME = 'https://ce.esnai.net/cpvcas/index.do';
const SUBMIT = '/cpvcas/login.do';

const mode = process.argv[2] || 'prepare';
const code = process.argv[3] || '';

async function openDialog(p) {
  await p.goto(HOME, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await new Promise((r) => setTimeout(r, 2000));
  await p.evaluate(() => { if (typeof openLoginDialog === 'function') openLoginDialog(); });
  await new Promise((r) => setTimeout(r, 1000));
}

async function main() {
  const browser = await connectDailyChrome({ ensureRunning: false, timeoutMs: 30000 });
  try {
    const page = (await findPage(browser, 'index.do')) || (await findPage(browser, 'esnai.net')) || await browser.newPage();

    if (mode === 'prepare') {
      const cert = process.env.ESNAI_CERT || '';
      const idcard = process.env.ESNAI_IDCARD || '';
      if (!cert || !idcard) throw new Error('缺少 ESNAI_CERT / ESNAI_IDCARD 环境变量');
      await openDialog(page);
      await page.evaluate(({ cert, idcard }) => {
        document.getElementById('login-username').value = cert;
        document.getElementById('login-password').value = idcard;
        if (typeof refreshCode === 'function') refreshCode('login');
      }, { cert, idcard });
      await new Promise((r) => setTimeout(r, 1000));
      const cap = await page.evaluate(() => ({
        src: document.getElementById('loginVerificationCodeImg').src,
        key: document.getElementById('loginVerificationCodeKey').value,
        loginType: document.getElementById('loginType').value,
      }));
      const m = String(cap.src).match(/^data:image\/\w+;base64,(.*)$/);
      if (!m) throw new Error('验证码图片未加载：' + String(cap.src).slice(0, 80));
      fs.writeFileSync(CAPTCHA, Buffer.from(m[1], 'base64'));
      console.log(JSON.stringify({ ok: true, captcha: CAPTCHA, key: cap.key, loginType: cap.loginType }));
    } else if (mode === 'submit') {
      if (!code) throw new Error('submit 需要验证码参数');
      await page.bringToFront().catch(() => {});
      const before = page.url();
      const res = await page.evaluate((vcode) => {
        document.getElementById('loginVerificationCode').value = vcode;
        return new Promise((resolve) => {
          let done = false;
          const finish = (r) => { if (!done) { done = true; resolve(r); } };
          // 劫持 jQuery ajax 成功/失败，抓取登录响应
          if (window.$ && window.$.ajax) {
            const orig = window.$.ajax;
            window.$.ajax = function (opts) {
              if (opts && opts.url && opts.url.indexOf('login.do') >= 0) {
                const success = opts.success;
                opts.success = (data) => finish({ kind: 'success', data });
                if (opts.error) { const oe = opts.error; opts.error = (x) => finish({ kind: 'error', msg: (x.responseText || '').slice(0, 200) }); }
              }
              return orig.call(this, opts);
            };
          }
          try { window.userLogin(); } catch (e) { finish({ kind: 'throw', msg: e.message }); }
          setTimeout(() => finish({ kind: 'timeout' }), 8000);
        });
      }, code);
      await new Promise((r) => setTimeout(r, 1200));
      const after = page.url();
      const alertText = await page.evaluate(() => {
        const el = document.querySelector('.error-alert, .messager-body, .dialog-content, .l-dialog-content');
        return el ? el.innerText.trim() : '';
      }).catch(() => '');
      console.log(JSON.stringify({ ok: res.kind === 'success' && res.data && res.data.success, res, before, after, alertText }));
    }
  } finally {
    await safeDisconnect(browser);
  }
}

main().catch((e) => { console.error('ERR', e.message); process.exit(1); });
