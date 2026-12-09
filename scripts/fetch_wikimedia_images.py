#!/usr/bin/env python3
"""
fetch_wikimedia_images.py

通过 Wikimedia Commons 与日文 Wikipedia 官方免费公开 API，
为 data/spots.json 中的现实巡礼点位检索具备自由许可协议
（CC BY / CC BY-SA / CC0 / Public Domain）且署名完整的实景照片。

严禁抓取商业游戏 CG 或未经授权的个人博主实拍图；
未匹配到高相关性且自由许可图片的点位将保持 wikimedia_image = null。
"""

from __future__ import annotations

import argparse
import html
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional

ROOT = Path(__file__).resolve().parent.parent
SPOTS_JSON = ROOT / "data" / "spots.json"

USER_AGENT = (
    "InnocentGreyPilgrimageArchive/2.0 "
    "(https://github.com/open-pilgrimage-archive; non-commercial research)"
)

ALLOWED_EXTENSIONS = (".jpg", ".jpeg", ".png", ".webp")
REJECT_FILENAME_TOKENS = (
    "map",
    "logo",
    "flag",
    "icon",
    "diagram",
    "locator",
    "emblem",
    "symbol",
    "coat_of_arms",
    "blank",
    "plan",
    "floorplan",
    "station_number",
    "route",
    "signboard",
)

FREE_LICENSE_PATTERNS = (
    r"\bcc[\s\-]*by[\s\-]*sa\b",
    r"\bcc[\s\-]*by\b",
    r"\bcc0\b",
    r"public\s*domain",
    r"\bpd[\-\s]",
    r"attribution[\-\s]sharealike",
    r"creative\s+commons\s+attribution",
)

NONFREE_PATTERNS = (
    r"non[\-\s]*free",
    r"fair[\-\s]*use",
    r"copyrighted",
    r"all\s+rights\s+reserved",
)


def api_get_json(base_url: str, params: Dict[str, Any], timeout: int = 15) -> Optional[Dict[str, Any]]:
    query = urllib.parse.urlencode(params)
    url = f"{base_url}?{query}"
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        print(f"  [WARN] API 请求失败: {exc}", file=sys.stderr)
        return None


def strip_html(raw: str) -> str:
    text = re.sub(r"<[^>]+>", " ", raw or "")
    text = html.unescape(text)
    return re.sub(r"\s+", " ", text).strip()


def is_valid_photo_filename(title: str) -> bool:
    lower = title.lower()
    if not lower.endswith(ALLOWED_EXTENSIONS):
        return False
    return not any(tok in lower for tok in REJECT_FILENAME_TOKENS)


def is_free_license(license_name: str, usage_terms: str = "") -> bool:
    combined = f"{license_name} {usage_terms}".lower().strip()
    if not combined:
        return False
    if any(re.search(pat, combined) for pat in NONFREE_PATTERNS):
        return False
    return any(re.search(pat, combined) for pat in FREE_LICENSE_PATTERNS)


def build_candidate_queries(spot: Dict[str, Any]) -> List[str]:
    name_jp = (spot.get("name_jp") or "").strip()
    queries: List[str] = []

    def add(q: str) -> None:
        q = re.sub(r"\s+", " ", q).strip(" ・/　")
        if len(q) >= 2 and q not in queries:
            queries.append(q)

    # 1. 若含书名号「...」先提取括号内主地标或去掉引号部分
    quoted = re.findall(r"「([^」]+)」", name_jp)
    before_quote = re.split(r"「", name_jp)[0].strip()

    # 2. 去掉常见行政前缀与括号附注
    no_paren = re.sub(r"（[^）]*）|\([^)]*\)", " ", name_jp).strip()
    no_prefix = re.sub(
        r"^(東京都立|都立|新宿区立|練馬区立|国指定重要文化財|越後一宮|社会福祉法人[^\s　]+\s*)",
        "",
        no_paren,
    ).strip()

    add(no_prefix)
    add(no_paren)
    if before_quote and len(before_quote) >= 3:
        add(re.sub(r"^(東京都立|都立|新宿区立|練馬区立)", "", before_quote).strip())
    for q in quoted:
        # 跳过纯游戏粉丝俗称（如“冬子との出会いのベンチ”）
        if any(bad in q for bad in ("冬子", "ベンチ", "桜の木")):
            continue
        add(re.sub(r"（[^）]*）", "", q).strip())

    # 3. 拆分中点“・”后的独立建筑/景点名
    for part in re.split(r"[・／/]", no_prefix):
        p = part.strip()
        if len(p) >= 3:
            add(p)

    # 4. 对特定拆建旧址，避免错配到现代无关条目的保守处理：仍允许匹配对应历史地标条目
    return queries[:5]


def extract_core_tokens(text: str) -> List[str]:
    cleaned = re.sub(
        r"(東京都立|都立|新宿区立|練馬区立|国指定重要文化財|越後一宮|社会福祉法人|（[^）]*）|\([^)]*\)|「[^」]*」)",
        " ",
        text or "",
    )
    tokens = re.findall(r"[\u4e00-\u9fff\u3040-\u30ffA-Za-z0-9]{2,}", cleaned)
    stop = {"公園", "記念館", "美術館", "神社", "寺院", "ビル", "大学", "病院", "駅", "住宅", "東京", "日本"}
    prioritized = [t for t in tokens if t not in stop]
    return prioritized or tokens


def title_matches_spot(wiki_title: str, spot: Dict[str, Any]) -> bool:
    tokens = extract_core_tokens(spot.get("name_jp", ""))
    if not tokens:
        return False
    norm_title = re.sub(r"\s+", "", wiki_title)
    # 至少命中一个长度>=2的核心词，或标题完全被包含在 name_jp 中
    if len(norm_title) >= 3 and norm_title in re.sub(r"\s+", "", spot.get("name_jp", "")):
        return True
    hits = [t for t in tokens if t in norm_title]
    return len(hits) >= 1


def fetch_commons_file_info(file_title: str) -> Optional[Dict[str, str]]:
    if not file_title.startswith("File:"):
        file_title = f"File:{file_title}"
    if not is_valid_photo_filename(file_title):
        return None

    data = api_get_json(
        "https://commons.wikimedia.org/w/api.php",
        {
            "action": "query",
            "format": "json",
            "titles": file_title,
            "prop": "imageinfo",
            "iiprop": "url|extmetadata|mime|size",
            "iiurlwidth": 960,
        },
    )
    if not data:
        return None

    pages = data.get("query", {}).get("pages", {})
    for page in pages.values():
        if "missing" in page:
            continue
        infos = page.get("imageinfo") or []
        if not infos:
            continue
        info = infos[0]
        width = info.get("width", 0)
        height = info.get("height", 0)
        if width < 400 or height < 250:
            continue

        ext = info.get("extmetadata") or {}
        license_short = strip_html(ext.get("LicenseShortName", {}).get("value", ""))
        usage_terms = strip_html(ext.get("UsageTerms", {}).get("value", ""))
        artist = strip_html(ext.get("Artist", {}).get("value", ""))
        credit = strip_html(ext.get("Credit", {}).get("value", ""))

        if not is_free_license(license_short, usage_terms):
            continue

        author = artist or credit
        if not author:
            continue
        # 截断过长作者说明
        if len(author) > 100:
            author = author[:97].rstrip() + "..."

        url = info.get("url", "")
        thumb_url = info.get("thumburl") or url
        page_url = info.get("descriptionurl", "")
        if not (url and thumb_url and page_url):
            continue

        return {
            "url": url,
            "thumb_url": thumb_url,
            "author": author,
            "license": license_short or usage_terms,
            "page_url": page_url,
        }
    return None


def search_ja_wikipedia_image(spot: Dict[str, Any]) -> Optional[Dict[str, str]]:
    queries = build_candidate_queries(spot)
    for query in queries:
        res = api_get_json(
            "https://ja.wikipedia.org/w/api.php",
            {
                "action": "query",
                "format": "json",
                "list": "search",
                "srsearch": query,
                "srlimit": 3,
            },
        )
        if not res:
            continue
        hits = res.get("query", {}).get("search", [])
        for hit in hits:
            title = hit.get("title", "")
            if not title_matches_spot(title, spot):
                continue

            img_res = api_get_json(
                "https://ja.wikipedia.org/w/api.php",
                {
                    "action": "query",
                    "format": "json",
                    "titles": title,
                    "prop": "pageimages",
                    "piprop": "name|original",
                },
            )
            if not img_res:
                continue
            for page in img_res.get("query", {}).get("pages", {}).values():
                img_name = page.get("pageimage")
                if not img_name:
                    continue
                commons_info = fetch_commons_file_info(img_name)
                if commons_info:
                    return commons_info
        time.sleep(0.15)
    return None


def search_commons_geosearch_image(spot: Dict[str, Any]) -> Optional[Dict[str, str]]:
    lat = spot.get("lat")
    lng = spot.get("lng")
    if lat is None or lng is None:
        return None

    res = api_get_json(
        "https://commons.wikimedia.org/w/api.php",
        {
            "action": "query",
            "format": "json",
            "list": "geosearch",
            "gscoord": f"{lat}|{lng}",
            "gsradius": 200,
            "gsnamespace": 6,
            "gslimit": 12,
        },
    )
    if not res:
        return None

    tokens = extract_core_tokens(spot.get("name_jp", ""))
    candidates = res.get("query", {}).get("geosearch", [])
    for item in candidates:
        title = item.get("title", "")
        if not is_valid_photo_filename(title):
            continue
        # 严格要求文件名命中至少一个日文核心词（防止胡乱配图）
        if not any(tok in title for tok in tokens):
            continue
        info = fetch_commons_file_info(title)
        if info:
            return info
    return None


def main() -> int:
    parser = argparse.ArgumentParser(description="检索 Wikimedia 自由许可实景图并写回 data/spots.json")
    parser.add_argument("--force", action="store_true", help="重新检索已有 wikimedia_image 的点位")
    parser.add_argument("--dry-run", action="store_true", help="仅打印结果不写回文件")
    args = parser.parse_args()

    if not SPOTS_JSON.exists():
        print(f"[ERROR] 找不到 {SPOTS_JSON}", file=sys.stderr)
        return 1

    data = json.loads(SPOTS_JSON.read_text(encoding="utf-8"))
    spots: List[Dict[str, Any]] = data.get("spots", [])

    matched = 0
    skipped = 0
    for idx, spot in enumerate(spots, start=1):
        sid = spot.get("id", f"#{idx}")
        name = spot.get("name_cn", "")
        if spot.get("wikimedia_image") and not args.force:
            matched += 1
            skipped += 1
            print(f"[{idx:02d}/{len(spots):02d}] {sid} {name} -> 已有配图（跳过）")
            continue

        print(f"[{idx:02d}/{len(spots):02d}] 检索 {sid} {name} ({spot.get('name_jp', '')}) ...")
        img = search_ja_wikipedia_image(spot)
        if not img:
            img = search_commons_geosearch_image(spot)

        if img:
            spot["wikimedia_image"] = img
            matched += 1
            print(f"    [OK] {img['license']} | Author: {img['author']}")
        else:
            spot["wikimedia_image"] = None
            print("    [--] 未找到高相关性自由许可图片，保持 null")
        time.sleep(0.2)

    print(f"\n完成：命中 {matched} / {len(spots)} 个点位（命中率 {matched / max(len(spots), 1) * 100:.1f}%；其中沿用既有 {skipped} 个）")

    if not args.dry_run:
        SPOTS_JSON.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"已写回：{SPOTS_JSON}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
