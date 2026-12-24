#!/usr/bin/env python3
"""
generate_face_patches.py

非破坏性局部面部差分图生成器（方案 B：同画布透明差分 .webp）。
- 保留原 idle.webp / blink.webp / smile.webp 不删除、不覆盖；
- 自动定位与 idle.webp 差异显著的面部区域，剔除身体区域的 WebP 有损压缩微噪点；
- 在面部包围盒外扩 4px 并施加 3px 柔和边缘羽化，其余身体像素全部置为完全透明 (alpha=0)；
- 以无损透明 WebP 导出 blink_face.webp 与 smile_face.webp（同画布宽高，杜绝缩放 1px 接缝）。
"""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path
from typing import Tuple

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
TARGET_DIRS = [
    ROOT / "web" / "assets_local" / "characters",
    ROOT / "web" / "assets" / "characters",
]


def read_webp_size(path: Path) -> Tuple[int, int]:
    b = path.read_bytes()
    if b[:4] != b"RIFF" or b[8:12] != b"WEBP":
        raise ValueError(f"非有效 WebP 文件: {path}")
    chunk = b[12:16]
    if chunk == b"VP8X":
        w = 1 + int.from_bytes(b[24:27], "little")
        h = 1 + int.from_bytes(b[27:30], "little")
        return w, h
    raise ValueError(f"暂不支持的 WebP 块类型 {chunk!r}: {path}")


def decode_rgba(path: Path) -> np.ndarray:
    w, h = read_webp_size(path)
    res = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-f", "rawvideo", "-pix_fmt", "rgba", "pipe:1"],
        capture_output=True,
        check=True,
    )
    return np.frombuffer(res.stdout, dtype=np.uint8).reshape((h, w, 4)).copy()


def encode_lossless_webp(rgba: np.ndarray, out_path: Path) -> None:
    h, w, _ = rgba.shape
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgba",
            "-s",
            f"{w}x{h}",
            "-i",
            "pipe:0",
            "-c:v",
            "libwebp",
            "-lossless",
            "1",
            "-compression_level",
            "6",
            str(out_path),
        ],
        input=rgba.tobytes(),
        capture_output=True,
        check=True,
    )


def build_face_diff_rgba(
    idle: np.ndarray,
    expr: np.ndarray,
    pad: int = 6,
    feather: int = 4,
) -> Tuple[np.ndarray, Tuple[int, int, int, int]]:
    h, w, _ = idle.shape
    rgb_diff = np.abs(expr[:, :, :3].astype(np.int16) - idle[:, :, :3].astype(np.int16)).max(axis=2)
    alpha_mask = expr[:, :, 3] > 0

    # 先用高阈值 (>20) + 3x3 邻域密度定位核心面部变化区域
    strong = (rgb_diff > 20) & alpha_mask
    padded = np.pad(strong.astype(np.uint8), 1, mode="constant")
    nbr_sum = (
        padded[:-2, :-2] + padded[:-2, 1:-1] + padded[:-2, 2:]
        + padded[1:-1, :-2] + padded[1:-1, 1:-1] + padded[1:-1, 2:]
        + padded[2:, :-2] + padded[2:, 1:-1] + padded[2:, 2:]
    )
    core = strong & (nbr_sum >= 2)
    ys, xs = np.where(core)
    if len(xs) == 0:
        ys, xs = np.where(strong)
    if len(xs) == 0:
        return np.zeros_like(expr), (0, 0, 0, 0)

    # 在核心面部包围盒周边 ±24px 内，吸纳较细腻的眼角/唇角变化 (diff > 12)，防止微表情边缘被裁切
    cx0, cy0, cx1, cy1 = int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())
    yy_all, xx_all = np.ogrid[:h, :w]
    near_face = (
        (xx_all >= max(0, cx0 - 24))
        & (xx_all <= min(w - 1, cx1 + 24))
        & (yy_all >= max(0, cy0 - 24))
        & (yy_all <= min(h - 1, cy1 + 24))
    )
    subtle = (rgb_diff > 12) & alpha_mask & near_face
    ys2, xs2 = np.where(core | subtle)

    x0 = max(0, int(xs2.min()) - pad)
    y0 = max(0, int(ys2.min()) - pad)
    x1 = min(w - 1, int(xs2.max()) + pad)
    y1 = min(h - 1, int(ys2.max()) + pad)

    # 构造带柔和羽化的面部遮罩，身体其余区域严格 alpha = 0
    dx = np.maximum(0, np.maximum(x0 - xx_all, xx_all - x1))
    dy = np.maximum(0, np.maximum(y0 - yy_all, yy_all - y1))
    dist_out = np.hypot(dx, dy)

    mask_f = np.clip(1.0 - dist_out / float(max(1, feather + 1)), 0.0, 1.0)
    in_box = (xx_all >= x0) & (xx_all <= x1) & (yy_all >= y0) & (yy_all <= y1)
    mask_f = np.where(in_box, 1.0, mask_f)

    out = np.zeros_like(expr)
    active = mask_f > 0.0
    out[:, :, :3] = np.where(active[:, :, None], expr[:, :, :3], 0)
    out[:, :, 3] = np.round(expr[:, :, 3].astype(np.float32) * mask_f).astype(np.uint8)
    zero_a = out[:, :, 3] == 0
    out[zero_a] = 0
    return out, (x0, y0, x1, y1)


def main() -> int:
    if not shutil.which("ffmpeg"):
        print("[ERROR] 未找到 ffmpeg，无法解码/编码 WebP。", file=sys.stderr)
        return 1

    generated = 0
    for base in TARGET_DIRS:
        if not base.exists():
            continue
        print(f"=== 处理目录: {base} ===")
        for idle_path in sorted(base.rglob("idle.webp")):
            folder = idle_path.parent
            rel = folder.relative_to(base).as_posix()
            idle = decode_rgba(idle_path)
            for expr_name in ("blink", "smile"):
                src_path = folder / f"{expr_name}.webp"
                if not src_path.exists():
                    continue
                expr = decode_rgba(src_path)
                patch, bbox = build_face_diff_rgba(idle, expr)
                out_path = folder / f"{expr_name}_face.webp"
                encode_lossless_webp(patch, out_path)
                src_kb = src_path.stat().st_size / 1024
                out_kb = out_path.stat().st_size / 1024
                print(
                    f"  {rel}/{expr_name}_face.webp | bbox={bbox} ({bbox[2]-bbox[0]+1}x{bbox[3]-bbox[1]+1}) "
                    f"| {out_kb:.1f} KB (原整图 {src_kb:.1f} KB)"
                )
                generated += 1

    print(f"\n[DONE] 共非破坏性生成 {generated} 张同画布透明面部差分贴片（原整图全部完好保留）。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
