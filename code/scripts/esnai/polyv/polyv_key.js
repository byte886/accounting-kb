"use strict";
const crypto = require("crypto");

// 固定 IV 常量（player.js 内 P），实际使用时各元素除以 2
const P_IV = [2, 4, 6, 10, 14, 22, 26, 34, 38, 46, 58, 14, 10, 6, 4, 2];
const DERIVE_IV = Buffer.from(P_IV.map((x) => x / 2));

// 模块13：相邻字节两两交换
function swapPairs(buf) {
  const out = Buffer.from(buf);
  for (let n = 0; n < out.length / 2; n++) {
    const r = 2 * n;
    const x = out[r];
    out[r] = out[r + 1];
    out[r + 1] = x;
  }
  return out;
}

// 从 playsafe 返回的 32 字节原始 key + minSeekHole 派生真实 AES-128 密钥（stage1）
function deriveStage1(raw32, minSeekHole) {
  if (raw32.length !== 32) throw new Error("raw32 must be 32 bytes, got " + raw32.length);
  const ky = crypto
    .createHash("md5")
    .update(String(2 * minSeekHole), "utf8")
    .digest("hex");
  const keyA = Buffer.from(ky.substring(0, 16), "utf8");
  const d = crypto.createDecipheriv("aes-128-cbc", keyA, DERIVE_IV);
  d.setAutoPadding(false);
  return Buffer.concat([d.update(raw32), d.final()]).slice(0, 16);
}

// 解密单个 HLS 分片（AES-128-CBC，显式 IV）
function decryptTs(encBuf, stage1, ivBuf) {
  const d = crypto.createDecipheriv("aes-128-cbc", stage1, ivBuf);
  d.setAutoPadding(false);
  return Buffer.concat([d.update(encBuf), d.final()]);
}

// 解析 m3u8：返回 iv(Buffer)、ts 列表、key 行
function parseM3u8(text) {
  const lines = text.split("\n");
  const keyLine = lines.find((l) => l.startsWith("#EXT-X-KEY"));
  if (!keyLine) throw new Error("no EXT-X-KEY in m3u8");
  const ivMatch = keyLine.match(/IV=0x([0-9a-fA-F]+)/);
  if (!ivMatch) throw new Error("no explicit IV in EXT-X-KEY");
  const iv = Buffer.from(ivMatch[1], "hex");
  const segments = lines.filter((l) => l.startsWith("http") && l.includes(".ts"));
  return { iv, segments, keyLine };
}

module.exports = { swapPairs, deriveStage1, decryptTs, parseM3u8, DERIVE_IV };
