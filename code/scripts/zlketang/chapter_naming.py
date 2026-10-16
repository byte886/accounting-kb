#!/usr/bin/env python3
"""本地章目录名 → 飞书章节点标题（NN_章名）的公共逻辑。

v2 建树脚本（wiki_build_tree_v2.py）与两级清单脚本（gen_wiki_listings.py）共用：
解析章目录名首部序数（中文「第一章~第二十四章」、阿拉伯「第1章~第30章」、
合并章「第九、十章」）→ 两位阿拉伯序号；章名 = 序号_去掉序数前缀后的章名
（保留括号注释，如「第四章 审计证据（原第三章）」→「04_审计证据（原第三章）」）。

无首部序数时：可用 fallback_num 按出现位置补号，否则保持原名不加序号。
"""
import re

_CN_DIGIT = {"一": 1, "二": 2, "三": 3, "四": 4, "五": 5,
             "六": 6, "七": 7, "八": 8, "九": 9}

_PAT = re.compile(
    r"^第\s*([0-9]{1,2}|[一二三四五六七八九十]{1,3})"
    r"(?:、\s*(?:第\s*)?([0-9]{1,2}|[一二三四五六七八九十]{1,3}))?章[\s\u3000]*(.*)$"
)


def cn_to_int(s):
    """中文序数转整数：一~二十四（含 十/二十/二十四 等组合）。"""
    if s == "十":
        return 10
    if len(s) == 1:
        return _CN_DIGIT[s]
    if s[0] == "十":
        return 10 + _CN_DIGIT[s[1]]
    if s[-1] == "十":
        return _CN_DIGIT[s[0]] * 10
    return _CN_DIGIT[s[0]] * 10 + _CN_DIGIT[s[-1]]


def _conv(s):
    return int(s) if s.isdigit() else cn_to_int(s)


def parse_ordinal(name):
    """返回 (序号, 去掉序数前缀后的章名)；无序号返回 (None, 原名)。"""
    m = _PAT.match(name)
    if not m:
        return None, name
    rest = (m.group(3) or "").strip()
    return _conv(m.group(1)), rest


def chapter_title(name, fallback_num=None):
    """章节点标题：序号_章名。无序号时用 fallback_num 补号；都没有则保持原名。"""
    num, rest = parse_ordinal(name)
    if num is None:
        num = fallback_num
        rest = name
    return f"{num:02d}_{rest}" if num is not None else name
