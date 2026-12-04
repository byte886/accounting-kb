'use strict';
/**
 * polyv.js — 保利威 secure json 本地解密工具（备用：取 title/duration/清晰度清单校验）
 *
 * 算法逆推自 player.js decryptVideoJson（已实测复现成功，见 workspace/LINK_NOTES.md §2）：
 *   m   = md5(vid)
 *   key = Buffer.from(m.substr(0,16), 'utf8')
 *   iv  = Buffer.from(m.substr(16,32), 'utf8')
 *   AES-128-CBC 解密 hex(body) → Base64 字符串 → Base64.decode → JSON
 */
const crypto = require('crypto');

/**
 * 解密 secure json body
 * @param {string} vid 完整 vid（含 `_8` 后缀）
 * @param {string} hexBody secure json 返回的 body（hex 字符串）
 * @returns {object} videoInfo
 */
function decryptSecure(vid, hexBody) {
  const m = crypto.createHash('md5').update(vid).digest('hex');
  const key = Buffer.from(m.substring(0, 16), 'utf8');
  const iv = Buffer.from(m.substring(16, 32), 'utf8');
  const ct = Buffer.from(hexBody, 'hex');
  const dc = crypto.createDecipheriv('aes-128-cbc', key, iv);
  const b64 = Buffer.concat([dc.update(ct), dc.final()]).toString('utf8');
  return JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
}

/** 由 vid（`<vid32>_8`）派生 m3u8 直链：`https://hls.videocc.net/<uid>/f/<vid32>_<n>.m3u8` */
function hlsUrl(vid, level = 1) {
  const vid32 = vid.replace(/_\d+$/, '');
  const uid = vid32.slice(0, 12);
  return `https://hls.videocc.net/${uid}/f/${vid32}_${level}.m3u8`;
}

module.exports = { decryptSecure, hlsUrl };
