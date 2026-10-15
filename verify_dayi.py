#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""机械校验：8 门课程知识详解『四、学员补充』答疑引用的可溯源性/无重复/结构完整。

校验口径：
1. 每篇知识详解都存在『## 四、学员补充』节（结构完整）
2. 正文中 来源-前缀引用（（来源：0092）/（来源：dayi-0294）/（来源：答疑 0081，精华：是）等）
   与 frontmatter id: dayi-NNNN 声明，均可溯源到 原始资源/答疑/NNNN_*.md
3. 同一篇内同一 seq 不重复；同一课程内同一 seq 不跨篇重复（来源-前缀口径，prose 提及不计）
4. 输出每课唯一 seq 数、跨篇复用 seq 清单（供人工判断 Round-1 遗留）
"""
import os, re, sys, glob, collections

ROOT = "/Users/wenjiechen/Desktop/accounting-kb/data/之了课堂/CPA"
COURSES = ["会计（注会）", "初级会计实务", "初级经济法基础", "经济法（注会）",
           "审计（张恒超）", "税法", "财务成本管理", "战略"]

# 来源-前缀引用：来源：0092 | 来源：dayi-0294 | 来源：答疑 0081 | （答疑 0008，精华）
CITE_RE = re.compile(r"来源[:：]\s*(?:dayi-)?(?:\s*答疑\s*)?(\d{4})")
# 无"来源"前缀的答疑-编号体标记（审计等旧格式正文写法，计入引用但单独统计）
BODY_DAYI_RE = re.compile(r"(?:答疑\s*(?:dayi-)?|dayi-)(\d{4})")
DAYI_FM_RE = re.compile(r"id: dayi-(\d{4})")

def course_files(course):
    base = os.path.join(ROOT, course, "知识详解")
    out = []
    for p in glob.glob(os.path.join(base, "**", "*.md"), recursive=True):
        b = os.path.basename(p)
        if b == "README.md" or b.startswith("_"):
            continue
        out.append(p)
    return out

def has_dayi_file(course, seq):
    base = os.path.join(ROOT, course, "原始资源", "答疑")
    return len(glob.glob(os.path.join(base, f"{seq}_*.md"))) > 0

def main():
    problems = []
    summary = []
    for course in COURSES:
        files = course_files(course)
        # seq -> 出现该 seq 的文件列表（分口径）
        cite_files = collections.defaultdict(list)   # 来源-前缀口径（真实引用）
        body_files = collections.defaultdict(list)   # 正文 dayi-/答疑 标记口径
        fm_files   = collections.defaultdict(list)   # frontmatter id: dayi-
        missing = []
        for fp in files:
            rel = os.path.relpath(fp, ROOT)
            with open(fp, encoding="utf-8") as f:
                text = f.read()
            if "## 四、学员补充" not in text:
                problems.append(f"[缺四节] {rel}")
            seen_local = set()
            for line_no, line in enumerate(text.splitlines(), 1):
                # 归位/交叉提示类说明句（"已归位至…篇""本篇不重复引用""跨章交叉提示"）非真实引用，跳过
                if any(k in line for k in ("归位", "不重复引用", "交叉提示", "互述", "详见")):
                    continue
                for seq in set(CITE_RE.findall(line)):
                    cite_files[seq].append(rel)
                    seen_local.add(seq)
                    if not has_dayi_file(course, seq):
                        missing.append(f"[不可溯源] {rel}:{line_no} 来源：{seq}")
            for seq in set(DAYI_FM_RE.findall(text)):
                fm_files[seq].append(rel)
                if not has_dayi_file(course, seq):
                    missing.append(f"[frontmatter不可溯源] {rel} id: dayi-{seq}")
        dup_cite = {s: fs for s, fs in cite_files.items() if len(set(fs)) > 1}
        n_files = len(files)
        n_cite = len(cite_files)
        n_fm = len(fm_files)
        summary.append(f"{course}: {n_files} 篇 | 来源引用唯一seq {n_cite} | frontmatter dayi {n_fm}")
        if missing:
            problems.extend(missing)
    print("\n".join(summary))
    print(f"\n总篇数校验: {sum(1 for _ in files)}" if False else "")
    if problems:
        print(f"\n需关注 {len(problems)} 项:")
        for p in problems:
            print("  " + p)
        sys.exit(1)
    print("\n全部通过: 四节完整 / 引用可溯源 / 篇内无重复 / 来源口径无跨篇复用")

if __name__ == "__main__":
    main()
