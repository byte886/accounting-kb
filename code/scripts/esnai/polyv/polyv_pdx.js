"use strict";
const crypto = require("crypto");

// pdx 解密用固定盐（player.js Sn，version "0"）与 IV（斐波那契序列，直接使用不除 2）
const PDX_SALT = "NTQ1ZjhmY2QtMzk3OS00NWZhLTkxNjktYzk3NTlhNDNhNTQ4#";
const PDX_IV = Buffer.from([1, 1, 2, 3, 5, 8, 13, 21, 34, 21, 13, 8, 5, 3, 2, 1]);

function md5hex(x) {
  return crypto.createHash("md5").update(x, "utf8").digest("hex");
}

/**
 * 解密 pdx 响应为 m3u8 文本
 * @param {Buffer} pdxBuf pdx 响应（JSON：{version, body}）
 * @param {number} seedConst secure json 中的 seed_const（= 2 * minSeekHole）
 * @returns {string} m3u8 文本
 */
function decryptPdx(pdxBuf, seedConst) {
  const j = JSON.parse(pdxBuf.toString("utf8"));
  // key = UTF8(MD5(盐 + String(seedConst)).slice(1,17))
  const key = Buffer.from(md5hex(PDX_SALT + String(seedConst)).slice(1, 17), "utf8");
  const normalized = j.body
    .replace(/[-_]/g, (t) => ("-" === t ? "+" : "/"))
    .replace(/[^A-Za-z0-9+/]/g, "");
  const ct = Buffer.from(normalized, "base64");
  const d = crypto.createDecipheriv("aes-128-cbc", key, PDX_IV);
  return Buffer.concat([d.update(ct), d.final()]).toString("utf8");
}

module.exports = { decryptPdx, PDX_IV, PDX_SALT };
