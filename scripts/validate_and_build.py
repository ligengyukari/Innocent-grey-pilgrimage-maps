#!/usr/bin/env python3
"""
validate_and_build.py

1. 校验 data/spots.json 的 JSON 合法性、必填字段（含 category 主线分类与纯 3 级 confidence）、
   日本本土经纬度边界、枚举值与 ID 唯一性；
2. 校验通过后自动生成：
   - web/data.js（导出 window.PILGRIMAGE_DATA 与构建时间戳）
   - output/google_maps_import.csv（UTF-8 编码，供导入 Google My Maps）
   - dist/ig-pilgrimage-standalone.html（内联本地 CSS/JS/config/data 的单文件分享版，可直接双击离线打开）
"""

from __future__ import annotations

import csv
import datetime as dt
import json
import re
import sys
from pathlib import Path
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parent.parent
SPOTS_JSON = ROOT / "data" / "spots.json"
WEB_DIR = ROOT / "web"
WEB_DATA_JS = WEB_DIR / "data.js"
OUTPUT_CSV = ROOT / "output" / "google_maps_import.csv"
DIST_STANDALONE_HTML = ROOT / "dist" / "ig-pilgrimage-standalone.html"

VALID_WORKS = {"cartagra", "kara1", "kara2", "kara3"}
WORK_NAMES = {
    "cartagra": "恋狱～月狂病～",
    "kara1": "壳之少女",
    "kara2": "虚之少女",
    "kara3": "天之少女",
}
VALID_CATEGORIES = {"cg_pilgrimage", "historical_prototype"}
CATEGORY_NAMES = {
    "cg_pilgrimage": "原CG取景巡礼",
    "historical_prototype": "历史原型参考",
}
VALID_REGIONS = {"东京圈", "中部北陆", "西日本", "北海道及其他"}
VALID_STATUSES = {
    "正常开放",
    "限时或需预约",
    "仅限外观远观",
    "已闭店或拆迁",
    "私有禁入或避雷",
}
VALID_CONFIDENCES = {
    "高-多源交叉确认",
    "中-单源明确考据",
    "低-出处存疑或推测",
}
VALID_SOURCE_TYPES = {
    "日文考据博客",
    "Anitabi",
    "中文游记",
    "Google Maps",
    "官方网站",
}

REQUIRED_SPOT_FIELDS = [
    "id",
    "name_cn",
    "name_jp",
    "category",
    "area",
    "region_group",
    "route_order",
    "lat",
    "lng",
    "nearest_station",
    "walk_minutes",
    "opening_hours",
    "best_time",
    "tips",
    "works",
    "game_refs",
    "status",
    "confidence",
    "needs_manual_review",
    "review_note",
    "sources",
    "local_cg_filename",
]

LAT_MIN, LAT_MAX = 24.0, 46.0
LNG_MIN, LNG_MAX = 122.0, 146.0


def validate_data(data: Dict[str, Any]) -> List[str]:
    errors: List[str] = []

    if not isinstance(data, dict):
        return ["根节点必须为 JSON 对象"]

    spots = data.get("spots")
    if not isinstance(spots, list) or not spots:
        return ["spots 必须为非空数组"]

    seen_ids = set()
    area_styles = data.get("area_styles") or {}

    for idx, spot in enumerate(spots, start=1):
        prefix = f"spots[{idx - 1}] ({spot.get('id', 'NO_ID')})"
        if not isinstance(spot, dict):
            errors.append(f"{prefix}: 点位必须是对象")
            continue

        for field in REQUIRED_SPOT_FIELDS:
            if field not in spot:
                errors.append(f"{prefix}: 缺少必填字段 '{field}'")

        sid = spot.get("id")
        if not isinstance(sid, str) or not sid.strip():
            errors.append(f"{prefix}: id 必须为非空字符串")
        elif sid in seen_ids:
            errors.append(f"{prefix}: 存在重复 id '{sid}'")
        else:
            seen_ids.add(sid)

        for sfield in ("name_cn", "name_jp", "area", "nearest_station", "opening_hours", "local_cg_filename"):
            val = spot.get(sfield)
            if not isinstance(val, str) or not val.strip():
                errors.append(f"{prefix}: '{sfield}' 必须为非空字符串")

        if spot.get("category") not in VALID_CATEGORIES:
            errors.append(f"{prefix}: category '{spot.get('category')}' 非法（须为 {sorted(VALID_CATEGORIES)}）")

        if area_styles and spot.get("area") not in area_styles:
            errors.append(f"{prefix}: area '{spot.get('area')}' 未在 area_styles 中定义")

        lat = spot.get("lat")
        lng = spot.get("lng")
        if not isinstance(lat, (int, float)) or not isinstance(lng, (int, float)):
            errors.append(f"{prefix}: lat/lng 必须为数值")
        elif not (LAT_MIN <= lat <= LAT_MAX and LNG_MIN <= lng <= LNG_MAX):
            errors.append(f"{prefix}: 坐标 ({lat}, {lng}) 超出日本本土合理范围")

        if spot.get("region_group") not in VALID_REGIONS:
            errors.append(f"{prefix}: region_group '{spot.get('region_group')}' 非法")

        if spot.get("status") not in VALID_STATUSES:
            errors.append(f"{prefix}: status '{spot.get('status')}' 非法")

        if spot.get("confidence") not in VALID_CONFIDENCES:
            errors.append(f"{prefix}: confidence '{spot.get('confidence')}' 非法（须为纯 3 级置信度）")

        works = spot.get("works")
        if not isinstance(works, list) or not works:
            errors.append(f"{prefix}: works 必须为非空数组")
        else:
            bad_works = [w for w in works if w not in VALID_WORKS]
            if bad_works:
                errors.append(f"{prefix}: works 包含非法值 {bad_works}")

        if not isinstance(spot.get("needs_manual_review"), bool):
            errors.append(f"{prefix}: needs_manual_review 必须为布尔值")
        elif spot["needs_manual_review"] and not str(spot.get("review_note", "")).strip():
            errors.append(f"{prefix}: needs_manual_review 为 true 时 review_note 不可为空")

        refs = spot.get("game_refs")
        if not isinstance(refs, list) or not refs:
            errors.append(f"{prefix}: game_refs 必须为非空数组")
        else:
            ref_works = set()
            for r_idx, ref in enumerate(refs):
                r_pre = f"{prefix}.game_refs[{r_idx}]"
                if not isinstance(ref, dict):
                    errors.append(f"{r_pre}: 必须为对象")
                    continue
                if ref.get("work_id") not in VALID_WORKS:
                    errors.append(f"{r_pre}: work_id '{ref.get('work_id')}' 非法")
                else:
                    ref_works.add(ref["work_id"])
                for rf in ("chapter", "scene_title", "scene_summary", "camera_angle"):
                    if not isinstance(ref.get(rf), str) or not ref.get(rf).strip():
                        errors.append(f"{r_pre}: '{rf}' 必须为非空字符串")
                if not isinstance(ref.get("characters"), list):
                    errors.append(f"{r_pre}: characters 必须为数组")
                if not isinstance(ref.get("is_spoiler"), bool):
                    errors.append(f"{r_pre}: is_spoiler 必须为布尔值")
                cg_links = ref.get("cg_reference_links")
                if not isinstance(cg_links, list):
                    errors.append(f"{r_pre}: cg_reference_links 必须为数组")
                else:
                    for l_idx, lk in enumerate(cg_links):
                        if not isinstance(lk, dict) or not lk.get("title") or not str(lk.get("url", "")).startswith("http"):
                            errors.append(f"{r_pre}.cg_reference_links[{l_idx}]: 需包含有效 title 与 http(s) url")
            if isinstance(works, list) and not ref_works.issubset(set(works)):
                errors.append(f"{prefix}: game_refs 中的 work_id {sorted(ref_works)} 未完全包含在 works {works} 中")

        sources = spot.get("sources")
        if not isinstance(sources, list) or not sources:
            errors.append(f"{prefix}: sources 必须为非空数组")
        else:
            for s_idx, src in enumerate(sources):
                s_pre = f"{prefix}.sources[{s_idx}]"
                if not isinstance(src, dict):
                    errors.append(f"{s_pre}: 必须为对象")
                    continue
                if src.get("type") not in VALID_SOURCE_TYPES:
                    errors.append(f"{s_pre}: type '{src.get('type')}' 非法")
                if not src.get("title") or not str(src.get("url", "")).startswith("http"):
                    errors.append(f"{s_pre}: 需包含有效 title 与 http(s) url")

        wiki_img = spot.get("wikimedia_image")
        if wiki_img is not None:
            if not isinstance(wiki_img, dict):
                errors.append(f"{prefix}: wikimedia_image 必须为 null 或对象")
            else:
                for wf in ("url", "thumb_url", "author", "license", "page_url"):
                    if not isinstance(wiki_img.get(wf), str) or not wiki_img.get(wf).strip():
                        errors.append(f"{prefix}.wikimedia_image: 缺少有效字段 '{wf}'")

    return errors


def build_web_data_js(data: Dict[str, Any], built_at: str) -> str:
    spots = data["spots"]
    works_counts = {w: sum(1 for s in spots if w in s["works"]) for w in ("cartagra", "kara1", "kara2", "kara3")}
    category_counts = {c: sum(1 for s in spots if s["category"] == c) for c in ("cg_pilgrimage", "historical_prototype")}
    confidence_counts = {
        c: sum(1 for s in spots if s["confidence"] == c)
        for c in ("高-多源交叉确认", "中-单源明确考据", "低-出处存疑或推测")
    }
    wiki_hits = sum(1 for s in spots if s.get("wikimedia_image"))

    enriched = dict(data)
    meta = dict(data.get("meta") or {})
    meta["total_spots"] = len(spots)
    meta["works_counts"] = works_counts
    meta["category_counts"] = category_counts
    meta["confidence_counts"] = confidence_counts
    meta["wikimedia_hit_count"] = wiki_hits
    meta["built_at"] = built_at
    enriched["meta"] = meta

    WEB_DATA_JS.parent.mkdir(parents=True, exist_ok=True)
    js_content = (
        "// Auto-generated by scripts/validate_and_build.py — DO NOT EDIT MANUALLY.\n"
        f"// Built at: {built_at}\n"
        f"window.PILGRIMAGE_DATA = {json.dumps(enriched, ensure_ascii=False, indent=2)};\n"
    )
    WEB_DATA_JS.write_text(js_content, encoding="utf-8")
    return js_content


def build_google_maps_csv(data: Dict[str, Any]) -> None:
    OUTPUT_CSV.parent.mkdir(parents=True, exist_ok=True)
    header = [
        "点位名称",
        "日文原名",
        "所属区域",
        "纬度",
        "经度",
        "对应作品与场景",
        "营业与现状",
        "交通与机位提示",
        "参考来源URL",
    ]
    spots = sorted(data["spots"], key=lambda s: (s.get("route_order", 999), s["id"]))

    with OUTPUT_CSV.open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(header)
        for s in spots:
            works_label = " / ".join(WORK_NAMES[w] for w in s["works"])
            cat_label = CATEGORY_NAMES.get(s["category"], s["category"])
            scene_parts = []
            for ref in s["game_refs"]:
                tag = "[剧透] " if ref["is_spoiler"] else ""
                scene_parts.append(f"{WORK_NAMES[ref['work_id']]}({ref['chapter']}): {tag}{ref['scene_title']}")
            scene_str = f"[{cat_label}｜{works_label}] " + "；".join(scene_parts)

            status_str = f"{s['status']}｜置信度:{s['confidence']}｜开放:{s['opening_hours']}"
            if s.get("needs_manual_review") and s.get("review_note"):
                status_str += f"｜[复核提示]{s['review_note']}"

            first_cam = s["game_refs"][0]["camera_angle"] if s["game_refs"] else ""
            transit_str = f"{s['nearest_station']}（{s['walk_minutes']}）｜最佳时段:{s['best_time']}｜机位:{first_cam}｜提示:{s['tips']}"

            urls = " ; ".join(src["url"] for src in s["sources"][:4])
            writer.writerow([
                s["name_cn"],
                s["name_jp"],
                f"{s['region_group']} / {s['area']}",
                s["lat"],
                s["lng"],
                scene_str,
                status_str,
                transit_str,
                urls,
            ])


def safe_inline_script(js_text: str) -> str:
    """防止脚本文本内偶发 </script> 提前闭合 HTML 标签。"""
    return re.sub(r"</script", r"<\/script", js_text, flags=re.IGNORECASE)


def build_standalone_html(built_at: str) -> None:
    index_path = WEB_DIR / "index.html"
    if not index_path.exists():
        print(f"[WARN] 跳过单文件打包：找不到 {index_path}", file=sys.stderr)
        return

    html_text = index_path.read_text(encoding="utf-8")

    # 1. 内联本地 CSS (<link rel="stylesheet" href="./styles.css" />)
    styles_path = WEB_DIR / "styles.css"
    if styles_path.exists():
        css_text = styles_path.read_text(encoding="utf-8")
        html_text, count = re.subn(
            r'<link\s+rel=["\']stylesheet["\']\s+href=["\']\.\/styles\.css["\']\s*\/?>',
            lambda _: f"<style>\n/* Inlined from web/styles.css ({built_at}) */\n{css_text}\n</style>",
            html_text,
            count=1,
        )
        if count == 0:
            print("[WARN] 未在 web/index.html 中匹配到 ./styles.css 引用", file=sys.stderr)

    # 2. 按顺序内联本地 JS (config.js, data.js, app.js)
    for rel_js in ("config.js", "data.js", "app.js"):
        js_path = WEB_DIR / rel_js
        if not js_path.exists():
            print(f"[WARN] 跳过内联：找不到 {js_path}", file=sys.stderr)
            continue
        js_text = safe_inline_script(js_path.read_text(encoding="utf-8"))
        pattern = rf'<script\s+src=["\']\.\/{re.escape(rel_js)}["\']\s*>\s*</script>'
        html_text, count = re.subn(
            pattern,
            lambda _, name=rel_js, body=js_text: f"<script>\n/* Inlined from web/{name} */\n{body}\n</script>",
            html_text,
            count=1,
        )
        if count == 0:
            print(f"[WARN] 未在 web/index.html 中匹配到 ./{rel_js} 引用", file=sys.stderr)

    # 顶部附加单文件构建标注注释
    banner = (
        f"<!-- Innocent Grey Showa Quadrilogy Pilgrimage Archive — Standalone Build ({built_at}) -->\n"
        "<!-- 可直接发送给他人双击在浏览器打开（需联网加载国土地理院地图瓦片与 Leaflet CDN） -->\n"
    )
    DIST_STANDALONE_HTML.parent.mkdir(parents=True, exist_ok=True)
    DIST_STANDALONE_HTML.write_text(banner + html_text, encoding="utf-8")


def main() -> int:
    if not SPOTS_JSON.exists():
        print(f"[ERROR] 找不到数据源文件: {SPOTS_JSON}", file=sys.stderr)
        return 1

    try:
        data = json.loads(SPOTS_JSON.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        print(f"[ERROR] data/spots.json JSON 语法错误: {exc}", file=sys.stderr)
        return 1

    errors = validate_data(data)
    if errors:
        print(f"[FAIL] 数据校验未通过，共发现 {len(errors)} 处错误：", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    built_at = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    build_web_data_js(data, built_at)
    build_google_maps_csv(data)
    build_standalone_html(built_at)

    spots = data["spots"]
    wiki_hits = sum(1 for s in spots if s.get("wikimedia_image"))
    works_summary = ", ".join(
        f"{WORK_NAMES[w]}={sum(1 for s in spots if w in s['works'])}"
        for w in ("cartagra", "kara1", "kara2", "kara3")
    )
    cat_summary = ", ".join(
        f"{CATEGORY_NAMES[c]}={sum(1 for s in spots if s['category'] == c)}"
        for c in ("cg_pilgrimage", "historical_prototype")
    )
    conf_summary = ", ".join(
        f"{c}={sum(1 for s in spots if s['confidence'] == c)}"
        for c in ("高-多源交叉确认", "中-单源明确考据", "低-出处存疑或推测")
    )
    print(f"[PASS] data/spots.json 校验通过！共 {len(spots)} 个点位")
    print(f"[INFO] 主线分布：{cat_summary}")
    print(f"[INFO] 置信度分布：{conf_summary}")
    print(f"[INFO] 四部曲分布：{works_summary}")
    print(f"[INFO] Wikimedia 合规配图：{wiki_hits}/{len(spots)} ({wiki_hits / len(spots) * 100:.1f}%)")
    print(f"[BUILD] 已生成 {WEB_DATA_JS}")
    print(f"[BUILD] 已生成 {OUTPUT_CSV}")
    if DIST_STANDALONE_HTML.exists():
        kb = DIST_STANDALONE_HTML.stat().st_size / 1024
        print(f"[BUILD] 已生成单文件分享版 {DIST_STANDALONE_HTML} ({kb:.1f} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
