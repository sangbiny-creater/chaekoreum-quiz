#!/usr/bin/env python3
"""GPT로 받은 '한 장에 10개' 그림(흰 배경, 또는 #FF00FF·#00FF00 배경)을 하나씩 잘라 투명 배경 webp 로 만든다.

  python3 tools/crop_sheet.py <그림.png> <이름앞> [--cols 5 --rows 2] [--out img/room] [--width 420]

  예) python3 tools/crop_sheet.py ~/Downloads/침대.png bed  →  img/room/bed_01.webp … bed_10.webp
  - 배경색은 네 귀퉁이에서 자동으로 찾는다 (마젠타·초록 모두 됨).
  - 가장자리의 배경색 번짐(분홍·초록 테두리)은 반투명으로 바꾸고 색을 빼 준다.
  - 칸(cols×rows)마다 가장 큰 덩어리와 그 칸에 속한 작은 조각(손잡이·잎 등)을 모아 한 아이템으로 자른다.
  - 칸 순서: 왼쪽 위부터 오른쪽으로, 다음 줄. 비어 있는 칸은 건너뛰고 경고를 출력한다.
  - 끝에 img/room/files.json(백오피스 그림 목록)을 다시 만든다.
"""
import argparse, json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage


def key_out(rgb, bg, lo=60, hi=150):
    """배경색과의 거리로 알파를 만들고, 반투명 가장자리의 배경색 번짐을 뺀다."""
    f = rgb.astype(np.float32)
    d = np.sqrt(((f - np.array(bg, np.float32)) ** 2).sum(-1))
    a = np.clip((d - lo) / (hi - lo), 0, 1)
    # 번짐 빼기: 관찰색 = a*전경 + (1-a)*배경 → 전경 = (관찰 - (1-a)*배경)/a
    with np.errstate(divide="ignore", invalid="ignore"):
        fg = (f - (1 - a[..., None]) * np.array(bg, np.float32)) / np.maximum(a[..., None], 1e-3)
    fg = np.clip(np.where(a[..., None] > 0, fg, 0), 0, 255)
    # 마젠타면 초록 대비 빨강·파랑이 튀는 것, 초록이면 초록이 튀는 것을 눌러 준다
    if bg[1] > 200:   # 초록 배경
        fg[..., 1] = np.minimum(fg[..., 1], np.maximum(fg[..., 0], fg[..., 2]) * 1.15 + 10)
    else:             # 마젠타 배경
        m = np.minimum(fg[..., 0], fg[..., 2])
        over = np.clip(m - fg[..., 1] * 1.25 - 20, 0, None)
        edge = (a < 0.98)[..., None]
        fg = np.where(edge, fg - np.stack([over, np.zeros_like(over), over], -1) * 0.8, fg)
    return np.clip(fg, 0, 255).astype(np.uint8), (a * 255).astype(np.uint8)


def key_white(rgb, min_hole):
    """흰 배경: 바깥과 이어진 흰 영역 + 가구 안에 갇힌 큰 흰 틈(책상 다리 사이 등)을 배경으로 본다.
    가구는 진한 테두리가 있어서 크림색·흰 가구도 바깥 흰색과 이어지지 않는다."""
    mn, mx = rgb.min(-1).astype(int), rgb.max(-1).astype(int)
    neutral = (mn >= 244) & (mx - mn <= 8)
    lab, n = ndimage.label(neutral)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    sizes = ndimage.sum(neutral, lab, range(1, n + 1))
    dark = rgb.min(-1) < 170
    keep = []
    for k in range(n):
        if (k + 1) in border: keep.append(k + 1); continue
        if sizes[k] < min_hole: continue
        # 안쪽 흰 틈은 둘레 대부분이 진한 테두리일 때만 배경(책상 다리 사이). 이불·시트의 흰 면은 둘레가 옅은 그림자라 남긴다.
        sl = ndimage.find_objects((lab == k + 1).astype(int))[0]
        sl = tuple(slice(max(0, q.start - 4), q.stop + 4) for q in sl)
        h = lab[sl] == k + 1
        ring = ndimage.binary_dilation(h, iterations=3) & ~h & ~neutral[sl]
        if ring.sum() and dark[sl][ring].mean() > 0.55: keep.append(k + 1)
    bgm = np.isin(lab, keep)
    a = np.where(bgm, 0.0, 1.0)
    # 배경과 맞닿은 2px 띠: 흰색과 섞인 테두리를 반투명으로 풀어 흰 테두리가 남지 않게
    band = ndimage.binary_dilation(bgm, iterations=2) & ~bgm
    f = rgb.astype(np.float32)
    ab = np.clip((252 - f.min(-1)) / 140, 0, 1)
    a = np.where(band, ab, a)
    with np.errstate(divide="ignore", invalid="ignore"):
        un = (f - (1 - a[..., None]) * 255) / np.maximum(a[..., None], 1e-3)
    fg = np.where(band[..., None], np.clip(un, 0, 255), f)
    return fg.astype(np.uint8), (a * 255).astype(np.uint8)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("sheet"); p.add_argument("prefix")
    p.add_argument("--cols", type=int, default=5); p.add_argument("--rows", type=int, default=2)
    p.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "..", "img", "room"))
    p.add_argument("--width", type=int, default=420, help="잘라 낸 그림의 최대 가로 px")
    p.add_argument("--start", type=int, default=1, help="번호 시작")
    o = p.parse_args()
    im = Image.open(o.sheet).convert("RGB")
    rgb = np.asarray(im)
    H, W = rgb.shape[:2]
    corners = np.concatenate([rgb[:8, :8].reshape(-1, 3), rgb[:8, -8:].reshape(-1, 3), rgb[-8:, :8].reshape(-1, 3), rgb[-8:, -8:].reshape(-1, 3)])
    bg = tuple(int(x) for x in np.median(corners, 0))
    print(f"배경색 {bg} ({W}×{H})")
    white = min(bg) >= 235 and max(bg) - min(bg) <= 10
    if white:
        print("흰 배경 — 테두리 기준으로 자릅니다")
        fg, alpha = key_white(rgb, min_hole=W * H * 0.0003)
    else:
        fg, alpha = key_out(rgb, bg)
    mask = alpha > 40
    lab, n = ndimage.label(mask)
    if not n: sys.exit("그림을 찾지 못했어요")
    sizes = ndimage.sum(mask, lab, range(1, n + 1))
    coms = ndimage.center_of_mass(mask, lab, range(1, n + 1))
    min_px = W * H * 0.0004
    cells = {}
    for k in range(n):
        if sizes[k] < min_px: continue
        cy, cx = coms[k]
        c = (min(o.rows - 1, int(cy / H * o.rows)), min(o.cols - 1, int(cx / W * o.cols)))
        cells.setdefault(c, []).append(k + 1)
    os.makedirs(o.out, exist_ok=True)
    num = o.start
    for r in range(o.rows):
        for c in range(o.cols):
            ids = cells.get((r, c))
            if not ids:
                print(f"  ! {r + 1}줄 {c + 1}칸이 비어 있어요 — 건너뜀"); continue
            m = np.isin(lab, ids)
            ys, xs = np.where(m)
            y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
            # 덩어리에 붙은 옅은 가장자리까지 포함하도록 2px 여유
            y0, x0 = max(0, y0 - 2), max(0, x0 - 2); y1, x1 = min(H, y1 + 2), min(W, x1 + 2)
            a = alpha[y0:y1, x0:x1].copy()
            near = ndimage.binary_dilation(m[y0:y1, x0:x1], iterations=3)
            a[~near] = 0
            out = Image.fromarray(np.dstack([fg[y0:y1, x0:x1], a]))
            if out.width > o.width:
                out = out.resize((o.width, round(out.height * o.width / out.width)), Image.LANCZOS)
            name = f"{o.prefix}_{num:02d}.webp"
            out.save(os.path.join(o.out, name), "WEBP", quality=90, method=6)
            print(f"  {name}  {out.width}×{out.height}")
            num += 1
    files = sorted(f for f in os.listdir(o.out) if f.lower().endswith((".webp", ".png", ".jpg")))
    json.dump({"files": files}, open(os.path.join(o.out, "files.json"), "w"), ensure_ascii=False)
    print(f"files.json 갱신 ({len(files)}개)")


if __name__ == "__main__":
    main()
