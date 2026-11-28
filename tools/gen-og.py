# -*- coding: utf-8 -*-
"""產生社群分享卡（OG 圖，1200x630）：每卦一張 + 全站預設一張。
卦頁本身由 Astro（src/pages/gua/[nn].astro）產生；這支腳本只負責圖片。
CI（Linux）沒有 Windows 中文字型，所以在本機執行後把產物提交到 public/。

用法：python tools/gen-og.py
輸出：public/gua/og/01.png … 64.png、public/og-default.png
"""
import json
import os

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GUA_JSON = os.path.join(ROOT, "src", "data", "gua.json")
OG_DIR = os.path.join(ROOT, "public", "gua", "og")

FONT_TITLE = r"C:\Windows\Fonts\kaiu.ttf"  # 標楷體（卦名）
FONT_BODY = r"C:\Windows\Fonts\msjh.ttc"  # 微軟正黑（內文）

W, H = 1200, 630
INK = (14, 17, 32)
GOLD = (232, 201, 122)
GOLD_D = (201, 168, 76)
SILVER = (143, 160, 192)
TEXT = (220, 228, 245)

# 八卦元素字 → 三爻（由下而上，1 = 陽）
TRIGRAM = {"天": "111", "澤": "110", "火": "101", "雷": "100", "風": "011", "水": "010", "山": "001", "地": "000"}


def hexagram_lines(name):
    """由卦名推導六爻（由下而上）；八純卦名為「X為Y」，其餘前兩字為上卦、下卦"""
    try:
        if "為" in name:
            upper = lower = TRIGRAM[name.split("為", 1)[1][0]]
        else:
            upper, lower = TRIGRAM[name[0]], TRIGRAM[name[1]]
        return lower + upper
    except (KeyError, IndexError):
        return None


def canvas():
    img = Image.new("RGB", (W, H), INK)
    d = ImageDraw.Draw(img)
    d.rectangle([24, 24, W - 24, H - 24], outline=GOLD_D, width=3)
    return img, d


def center(d, txt, font, y, fill):
    w = d.textlength(txt, font=font)
    d.text(((W - w) / 2, y), txt, font=font, fill=fill)


def make_gua_og(g, path):
    img, d = canvas()
    center(d, "FORTUNE BYTE · 易經數字卦", ImageFont.truetype(FONT_BODY, 28), 46, SILVER)
    center(d, f"第 {g['num']} 卦", ImageFont.truetype(FONT_BODY, 32), 98, GOLD_D)

    bits = hexagram_lines(g["name"])
    if bits:
        lw, th, vgap, midgap = 230, 18, 14, 38
        x0, y = (W - lw) / 2, 150
        for i in range(5, -1, -1):  # 由上（第 6 爻）畫到下（第 1 爻）
            if bits[i] == "1":
                d.rectangle([x0, y, x0 + lw, y + th], fill=GOLD)
            else:
                half = (lw - midgap) / 2
                d.rectangle([x0, y, x0 + half, y + th], fill=GOLD)
                d.rectangle([x0 + half + midgap, y, x0 + lw, y + th], fill=GOLD)
            y += th + vgap

    center(d, g["name"], ImageFont.truetype(FONT_TITLE, 104), 352, GOLD)
    body = g["guaci"].split("：", 1)[-1].strip().replace("\n", " ")
    if body:
        center(d, body[:26], ImageFont.truetype(FONT_BODY, 28), 500, TEXT)
    img.save(path, "PNG", optimize=True)


def make_default_og(path):
    img, d = canvas()
    center(d, "FORTUNE BYTE", ImageFont.truetype(FONT_BODY, 30), 90, SILVER)
    center(d, "易經數字卦占卜", ImageFont.truetype(FONT_TITLE, 130), 200, GOLD)
    center(d, "輸入三個數字起卦 · 卦辭爻辭與 AI 白話解析", ImageFont.truetype(FONT_BODY, 36), 420, TEXT)
    img.save(path, "PNG", optimize=True)


def main():
    with open(GUA_JSON, encoding="utf-8") as f:
        hexagrams = json.load(f)
    os.makedirs(OG_DIR, exist_ok=True)
    for g in hexagrams:
        make_gua_og(g, os.path.join(OG_DIR, f"{g['num']:02d}.png"))
    make_default_og(os.path.join(ROOT, "public", "og-default.png"))
    print(f"已輸出 {len(hexagrams)} 張卦圖與 og-default.png")


if __name__ == "__main__":
    main()
