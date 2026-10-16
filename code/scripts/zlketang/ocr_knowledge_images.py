#!/usr/bin/env python3
"""之了课堂知识详解图片 OCR 文本化脚本。

原则（用户既定）：所有 OCR 都解析成文本，知识详解尽量不用图片。
- 扫描 8 门知识详解 md 中 `![img](相对路径)` 图片引用；
- 解析本地 png 路径 → RapidOCR（PP-OCRv6，code/venvs/ocr）→ 文本；
- 把图片行替换为 OCR 文本块（blockquote），并保留原图路径注释
  （原图在 原始资源/讲义/{章}/images/ 中保留，元数据不丢）；
- 幂等：处理后文件不再含 `![img]`；同图多处引用共用 OCR 缓存。

用法:
  code/venvs/ocr/bin/python scripts/zlketang/ocr_knowledge_images.py            # 全量处理
  code/venvs/ocr/bin/python scripts/zlketang/ocr_knowledge_images.py --dry-run   # 只列出待处理引用
  code/venvs/ocr/bin/python scripts/zlketang/ocr_knowledge_images.py --course 审计（张恒超）  # 指定课程
"""
import argparse
import os
import re
import sys
from pathlib import Path

ROOT = Path("/Users/wenjiechen/Desktop/accounting-kb")
KB_ROOT = ROOT / "data/之了课堂/CPA"
IMG_RE = re.compile(r"!\[([^\]]*)\]\(([^)]+)\)")

# OCR 缓存：绝对路径 -> 文本
_ocr_cache = {}
_engine = None


def get_engine():
    global _engine
    if _engine is None:
        from rapidocr import RapidOCR
        _engine = RapidOCR()
    return _engine


def ocr_image(path: Path) -> str:
    """OCR 单张图片，返回文本行（按阅读顺序）。带缓存。"""
    key = str(path)
    if key in _ocr_cache:
        return _ocr_cache[key]
    out = get_engine()(str(path))
    txts = list(out.txts or [])
    text = "\n".join(txts) if txts else "（该图 OCR 无文字结果）"
    _ocr_cache[key] = text
    return text


def resolve_img_path(md_file: Path, rel: str) -> Path | None:
    """把 md 中的相对图片路径解析为本地绝对路径。"""
    # 相对路径形如 ../../../原始资源/讲义/{章}/images/xxx.png
    # md 位于 知识详解/{NN-科目}/{章}/{篇}.md，../../../ 指到 知识详解 上级的课程根
    # 用 md 所在目录逐级解析即可（路径语义从 md 文件出发）
    candidate = (md_file.parent / rel).resolve()
    if candidate.exists():
        return candidate
    return None


def collect_refs(dry_run: bool, course_filter: str = "") -> list:
    """收集全部待处理引用 (md_file, rel, abs_path)。"""
    refs = []
    for course_dir in sorted(KB_ROOT.iterdir()):
        if not course_dir.is_dir():
            continue
        if course_filter and course_filter not in course_dir.name:
            continue
        kd = course_dir / "知识详解"
        if not kd.exists():
            continue
        for md in sorted(kd.rglob("*.md")):
            if md.name == "README.md":
                continue
            text = md.read_text(encoding="utf-8")
            for m in IMG_RE.finditer(text):
                alt = m.group(1).strip()
                rel = m.group(2).strip()
                abs_path = resolve_img_path(md, rel)
                refs.append((md, rel, abs_path))
    return refs


def process_file(md: Path) -> tuple[int, list[str]]:
    """处理单个 md：替换全部图片引用为 OCR 文本块。返回 (替换数, 预览行)。"""
    text = md.read_text(encoding="utf-8")
    previews = []
    count = 0

    def repl(m: re.Match) -> str:
        nonlocal count
        alt = m.group(1).strip()
        rel = m.group(2).strip()
        abs_path = resolve_img_path(md, rel)
        if abs_path is None:
            previews.append(f"  [缺失] {md.name}: {rel}")
            # 图片文件缺失：改为注释保留引用信息，避免坏链
            count += 1
            return f"<!-- 讲义原图缺失: {rel} -->"
        ocr_text = ocr_image(abs_path)
        count += 1
        # 段落分隔：OCR 文本行用换行合并（多行文本在 blockquote 中）
        ocr_block = "\n".join(f"> {ln}" for ln in ocr_text.splitlines() if ln.strip())
        alt_note = f"（图示：{alt}）" if alt and alt != "img" else ""
        previews.append(f"  [OK] {md.name}: {rel.split('/')[-1]} → OCR {len(ocr_text)} 字")
        return (
            f"{ocr_block}\n"
            f"> {alt_note}OCR 文字，原图：{rel.split('/')[-1]}\n"
            f"<!-- 原始图片: {rel}（知识源保留于 原始资源/讲义） -->"
        )

    new_text = IMG_RE.sub(repl, text)
    if new_text != text:
        md.write_text(new_text, encoding="utf-8")
    return count, previews


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--course", default="", help="只处理指定课程（名称包含匹配）")
    args = ap.parse_args()

    refs = collect_refs(args.dry_run, args.course)
    print(f"共收集图片引用: {len(refs)} 处（{len({r[0] for r in refs})} 个文件）")
    if args.dry_run:
        for md, rel, abs_path in refs:
            status = abs_path is not None and "存在" or "缺失"
            print(f"  [{status}] {md.relative_to(ROOT)} :: {rel}")
        return

    by_file = {}
    for md, rel, abs_path in refs:
        by_file.setdefault(md, []).append((rel, abs_path))

    total = 0
    for md, items in sorted(by_file.items()):
        count, previews = process_file(md)
        total += count
        for p in previews:
            print(p)
        print(f"  -- {md.relative_to(ROOT)}: {count} 处替换")
    print(f"\n完成: 共替换 {total} 处图片引用为 OCR 文本")


if __name__ == "__main__":
    main()
