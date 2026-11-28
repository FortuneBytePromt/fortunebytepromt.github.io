# -*- coding: utf-8 -*-
"""產生品牌圖示（墨金）：favicon.ico、apple-touch-icon、PWA 192/512 與 maskable。
用法：python tools/gen-icons.py   （輸出到 public/）
"""
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public")
INK = (14, 17, 32)
GOLD = (212, 176, 98)


def mark(size, safe=1.0, rounded=True):
    """乾、離、乾三爻的簡化標記；safe = 標記佔畫面比例（maskable 需留安全區）"""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    radius = int(size * 0.22) if rounded else 0
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=INK)
    span = size * 0.62 * safe
    x0 = (size - span) / 2
    th = size * 0.085 * safe
    gap = span * 0.24
    ys = [size / 2 - th * 2.6, size / 2 - th / 2, size / 2 + th * 1.6]
    for i, y in enumerate(ys):
        r = th / 2
        if i == 1:  # 中爻為陰：兩段
            half = (span - gap) / 2
            d.rounded_rectangle([x0, y, x0 + half, y + th], radius=r, fill=GOLD)
            d.rounded_rectangle([x0 + half + gap, y, x0 + span, y + th], radius=r, fill=GOLD)
        else:
            d.rounded_rectangle([x0, y, x0 + span, y + th], radius=r, fill=GOLD)
    return img


os.makedirs(OUT, exist_ok=True)
mark(192).save(os.path.join(OUT, "icon-192.png"), optimize=True)
mark(512).save(os.path.join(OUT, "icon-512.png"), optimize=True)
mark(512, safe=0.72, rounded=False).save(os.path.join(OUT, "icon-maskable-512.png"), optimize=True)
mark(180, rounded=False).save(os.path.join(OUT, "apple-touch-icon.png"), optimize=True)
mark(64).save(os.path.join(OUT, "favicon.ico"), sizes=[(16, 16), (32, 32), (48, 48)])
print("已輸出 favicon.ico、apple-touch-icon.png、icon-192/512、icon-maskable-512")
