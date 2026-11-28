# -*- coding: utf-8 -*-
"""
FortuneByte 64 卦 SEO 內容頁 + OG 圖產生器

讀 ../64gua.js 的 guaData，輸出：
  ../gua/NN.html        64 個靜態卦頁（含完整 meta/OG/JSON-LD）
  ../gua/index.html     64 卦索引
  ../gua/og/NN.png      64 張 1200x630 OG 卡
  ../sitemap.xml        網站地圖
  ../robots.txt         指向 sitemap

用法：
  python gen_gua_pages.py --sample      只生成第 1 卦（含 OG）供預覽
  python gen_gua_pages.py --all         生成全部 64 卦 + 索引 + sitemap + robots
"""
import os, re, json, sys, html

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GUA_JS = os.path.join(ROOT, "64gua.js")
OUT_DIR = os.path.join(ROOT, "gua")
OG_DIR = os.path.join(OUT_DIR, "og")
BASE_URL = "https://fortunebytepromt.github.io"

FONT_TITLE = r"C:\Windows\Fonts\kaiu.ttf"     # 標楷體（卦名）
FONT_BODY = r"C:\Windows\Fonts\msjh.ttc"       # 微軟正黑（內文）

# 八卦元素字 → 三爻二進位（由下而上，1=陽爻實線，0=陰爻斷線）
TRIGRAM = {"天": "111", "澤": "110", "火": "101", "雷": "100",
           "風": "011", "水": "010", "山": "001", "地": "000"}


def hexagram_lines(name):
    """由卦名推導六爻（由下而上的 6 位字串）；無法解析則回 None。"""
    try:
        if "為" in name:
            elem = name.split("為", 1)[1][0]
            upper = lower = TRIGRAM[elem]
        else:
            upper = TRIGRAM[name[0]]
            lower = TRIGRAM[name[1]]
        return lower + upper  # index0 = 最下爻
    except (KeyError, IndexError):
        return None


def load_gua():
    t = open(GUA_JS, encoding="utf-8").read()
    m = re.search(r"const guaData\s*=\s*(\{.*?\})\s*;", t, re.S)
    body = re.sub(r",(\s*[}\]])", r"\1", m.group(1))  # 去尾逗號
    data = json.loads(body)
    items = []
    for key, v in data.items():
        num = int(key.split("_")[0])
        name = key.split("_", 1)[1]
        items.append({"num": num, "name": name, "guaci": v["卦辭"], "yao": v["爻辭"]})
    items.sort(key=lambda x: x["num"])
    return items


def desc_for(g):
    gc = g["guaci"].replace("\n", " ").strip()
    d = f"第{g['num']}卦 {g['name']}：{gc} 易經數字卦的卦辭白話與六爻爻辭解析。"
    return d[:150]


def page_html(g, prev_g, next_g):
    nn = f"{g['num']:02d}"
    name = g["name"]
    title = f"第{g['num']}卦 {name} — 卦辭白話與六爻爻辭解析 | Fortune Byte"
    desc = desc_for(g)
    canonical = f"{BASE_URL}/gua/{nn}.html"
    og_img = f"{BASE_URL}/gua/og/{nn}.png"

    e = html.escape
    yao_rows = "\n".join(
        f'      <li><span class="yao-name">{e(k)}</span><span class="yao-text">{e(v)}</span></li>'
        for k, v in g["yao"].items()
    )

    prev_link = (
        f'<a class="nav-prev" href="{prev_g["num"]:02d}.html">← 第{prev_g["num"]}卦 {e(prev_g["name"])}</a>'
        if prev_g else '<span></span>'
    )
    next_link = (
        f'<a class="nav-next" href="{next_g["num"]:02d}.html">第{next_g["num"]}卦 {e(next_g["name"])} →</a>'
        if next_g else '<span></span>'
    )

    jsonld = json.dumps({
        "@context": "https://schema.org",
        "@type": "Article",
        "headline": f"第{g['num']}卦 {name}",
        "about": "易經 I Ching",
        "inLanguage": "zh-Hant",
        "mainEntityOfPage": canonical,
        "publisher": {"@type": "Organization", "name": "Fortune Byte"},
        "description": desc,
    }, ensure_ascii=False)

    return f"""<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{canonical}">
<meta property="og:type" content="article">
<meta property="og:title" content="{e('第'+str(g['num'])+'卦 '+name+' | Fortune Byte')}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{canonical}">
<meta property="og:image" content="{og_img}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{e('第'+str(g['num'])+'卦 '+name)}">
<meta name="twitter:description" content="{e(desc)}">
<meta name="twitter:image" content="{og_img}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@400;700&family=Noto+Sans+TC:wght@300;400;500&display=swap" rel="stylesheet">
<script type="application/ld+json">{jsonld}</script>
<style>
  *,*::before,*::after{{box-sizing:border-box;margin:0;padding:0}}
  :root{{--ink:#0e1120;--deep:#141829;--card:#1b2038;--border:#2a3358;--gold:#c9a84c;--gold-lt:#e8c97a;--silver:#8fa0c0;--text:#dce4f5;--muted:#6b7fa8;--radius:14px}}
  body{{font-family:"Noto Sans TC",sans-serif;background:var(--ink);color:var(--text);line-height:1.9;max-width:760px;margin:0 auto;padding:20px}}
  a{{color:var(--gold-lt);text-decoration:none}}
  a:hover{{text-decoration:underline}}
  .topnav{{display:flex;gap:14px;flex-wrap:wrap;font-size:.95rem;padding-bottom:16px;border-bottom:1px solid var(--border);margin-bottom:24px}}
  h1{{font-family:"Noto Serif TC",serif;color:var(--gold-lt);font-size:2.1rem;margin:8px 0 4px}}
  .num{{color:var(--muted);font-size:.95rem;letter-spacing:2px}}
  h2{{font-family:"Noto Serif TC",serif;color:var(--gold);font-size:1.3rem;margin:30px 0 12px;border-bottom:1px solid var(--border);padding-bottom:8px}}
  .guaci{{background:var(--card);border-left:4px solid var(--gold);border-radius:var(--radius);padding:18px 20px;font-size:1.1rem}}
  ul.yao{{list-style:none}}
  ul.yao li{{background:var(--deep);border:1px solid var(--border);border-radius:10px;padding:12px 16px;margin-bottom:10px;display:flex;gap:14px;align-items:baseline}}
  .yao-name{{color:var(--gold-lt);font-weight:500;white-space:nowrap;min-width:3em}}
  .yao-text{{color:var(--text)}}
  .intro{{color:var(--silver)}}
  .cta{{display:inline-block;margin:8px 0;background:linear-gradient(135deg,var(--gold),var(--gold-lt));color:#1a1400;padding:12px 22px;border-radius:999px;font-weight:600}}
  .cta:hover{{text-decoration:none;opacity:.92}}
  .pager{{display:flex;justify-content:space-between;gap:12px;margin:34px 0 10px;font-size:.95rem}}
  footer{{margin-top:30px;padding-top:16px;border-top:1px solid var(--border);color:var(--muted);font-size:.85rem}}
  @media(max-width:600px){{h1{{font-size:1.7rem}}body{{padding:14px}}}}
</style>
</head>
<body>
  <nav class="topnav">
    <a href="../index.html">🏠 首頁</a>
    <a href="index.html">📖 64 卦索引</a>
    <a href="../fortune.html">🔮 開始占卜</a>
    <a href="../articles.html">📚 文章</a>
  </nav>

  <p class="num">第 {g['num']} 卦 · 易經數字卦</p>
  <h1>{e(name)}</h1>

  <h2>卦辭</h2>
  <p class="guaci">{e(g['guaci'])}</p>

  <h2>六爻爻辭</h2>
  <ul class="yao">
{yao_rows}
  </ul>

  <h2>關於「{e(name)}」</h2>
  <p class="intro">{e(name)}是易經六十四卦中的第 {g['num']} 卦。以上為其卦辭與六爻爻辭原文，可作為占得此卦時的解讀依據。想針對自己的問題求得卦象與白話解析，歡迎使用數字卦占卜。</p>
  <p><a class="cta" href="../fortune.html">🔮 用易經數字卦為我占卜</a></p>

  <div class="pager">
    {prev_link}
    {next_link}
  </div>

  <footer>
    本頁內容僅供易經學習與反思參考，非決定論預言。© Fortune Byte ·
    <a href="index.html">回 64 卦索引</a>
  </footer>
</body>
</html>
"""


def index_html(items):
    e = html.escape
    cells = "\n".join(
        f'    <a class="cell" href="{g["num"]:02d}.html"><span class="cn">{g["num"]}</span><span class="cnm">{e(g["name"])}</span></a>'
        for g in items
    )
    desc = "易經六十四卦總覽：每卦卦辭白話與六爻爻辭解析。點選任一卦深入了解，或用數字卦占卜。"
    return f"""<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>易經六十四卦總覽 — 卦辭爻辭解析 | Fortune Byte</title>
<meta name="description" content="{desc}">
<link rel="canonical" href="{BASE_URL}/gua/index.html">
<meta property="og:type" content="website">
<meta property="og:title" content="易經六十四卦總覽 | Fortune Byte">
<meta property="og:description" content="{desc}">
<meta property="og:url" content="{BASE_URL}/gua/index.html">
<meta property="og:image" content="{BASE_URL}/gua/og/01.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@400;700&family=Noto+Sans+TC:wght@300;400;500&display=swap" rel="stylesheet">
<style>
  *,*::before,*::after{{box-sizing:border-box;margin:0;padding:0}}
  :root{{--ink:#0e1120;--deep:#141829;--card:#1b2038;--border:#2a3358;--gold:#c9a84c;--gold-lt:#e8c97a;--text:#dce4f5;--muted:#6b7fa8}}
  body{{font-family:"Noto Sans TC",sans-serif;background:var(--ink);color:var(--text);max-width:900px;margin:0 auto;padding:20px;line-height:1.6}}
  a{{color:var(--gold-lt);text-decoration:none}}
  .topnav{{display:flex;gap:14px;flex-wrap:wrap;font-size:.95rem;padding-bottom:16px;border-bottom:1px solid var(--border);margin-bottom:24px}}
  h1{{font-family:"Noto Serif TC",serif;color:var(--gold-lt);font-size:2rem;text-align:center;margin-bottom:6px}}
  .sub{{text-align:center;color:var(--muted);margin-bottom:24px}}
  .grid{{display:grid;grid-template-columns:repeat(8,1fr);gap:10px}}
  .cell{{background:var(--card);border:1px solid var(--border);border-radius:10px;padding:12px 6px;text-align:center;display:flex;flex-direction:column;gap:4px;transition:.15s}}
  .cell:hover{{border-color:var(--gold);background:var(--deep)}}
  .cn{{color:var(--muted);font-size:.8rem}}
  .cnm{{font-family:"Noto Serif TC",serif;color:var(--gold-lt);font-size:1rem}}
  @media(max-width:760px){{.grid{{grid-template-columns:repeat(4,1fr)}}}}
  @media(max-width:420px){{.grid{{grid-template-columns:repeat(3,1fr)}}}}
</style>
</head>
<body>
  <nav class="topnav">
    <a href="../index.html">🏠 首頁</a>
    <a href="../fortune.html">🔮 開始占卜</a>
    <a href="../articles.html">📚 文章</a>
  </nav>
  <h1>易經六十四卦</h1>
  <p class="sub">點選任一卦，查看卦辭與六爻爻辭解析</p>
  <div class="grid">
{cells}
  </div>
</body>
</html>
"""


# ---------- OG 圖 ----------
def wrap_cjk(text, n):
    text = text.replace("\n", " ")
    return [text[i:i + n] for i in range(0, len(text), n)]


def make_og(g, path):
    from PIL import Image, ImageDraw, ImageFont
    W, H = 1200, 630
    img = Image.new("RGB", (W, H), (14, 17, 32))
    d = ImageDraw.Draw(img)
    gold = (232, 201, 122)
    gold_d = (201, 168, 76)
    silver = (143, 160, 192)

    # 外框
    d.rectangle([24, 24, W - 24, H - 24], outline=gold_d, width=3)

    f_brand = ImageFont.truetype(FONT_BODY, 28)
    f_num = ImageFont.truetype(FONT_BODY, 32)
    f_name = ImageFont.truetype(FONT_TITLE, 104)
    f_ci = ImageFont.truetype(FONT_BODY, 28)

    def center(txt, font, y, fill):
        w = d.textlength(txt, font=font)
        d.text(((W - w) / 2, y), txt, font=font, fill=fill)

    center("FORTUNE BYTE · 易經數字卦", f_brand, 46, silver)
    center(f"第 {g['num']} 卦", f_num, 98, gold_d)

    # 六爻符號（由上而下畫，最上爻為第 6 爻）
    bits = hexagram_lines(g["name"])
    if bits:
        LW, TH, VGAP, MIDGAP = 230, 18, 14, 38
        x0 = (W - LW) / 2
        y = 150
        for i in range(5, -1, -1):  # 由上（第6爻）到下（第1爻）
            yang = bits[i] == "1"
            if yang:
                d.rectangle([x0, y, x0 + LW, y + TH], fill=gold)
            else:
                half = (LW - MIDGAP) / 2
                d.rectangle([x0, y, x0 + half, y + TH], fill=gold)
                d.rectangle([x0 + half + MIDGAP, y, x0 + LW, y + TH], fill=gold)
            y += TH + VGAP

    center(g["name"], f_name, 352, gold)

    # 卦辭摘要（1 行）
    gc = g["guaci"].split("：", 1)[-1].strip()
    line = wrap_cjk(gc, 26)[:1]
    if line:
        center(line[0], f_ci, 500, (220, 228, 245))

    img.save(path, "PNG", optimize=True)


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "--sample"
    items = load_gua()
    os.makedirs(OG_DIR, exist_ok=True)

    if mode == "--sample":
        g = items[0]
        open(os.path.join(OUT_DIR, "01.html"), "w", encoding="utf-8").write(
            page_html(g, None, items[1])
        )
        make_og(g, os.path.join(OG_DIR, "01.png"))
        print("Sample 生成完成：gua/01.html, gua/og/01.png")
        return

    if mode == "--all":
        for i, g in enumerate(items):
            prev_g = items[i - 1] if i > 0 else None
            next_g = items[i + 1] if i < len(items) - 1 else None
            open(os.path.join(OUT_DIR, f"{g['num']:02d}.html"), "w", encoding="utf-8").write(
                page_html(g, prev_g, next_g)
            )
            make_og(g, os.path.join(OG_DIR, f"{g['num']:02d}.png"))
        open(os.path.join(OUT_DIR, "index.html"), "w", encoding="utf-8").write(index_html(items))

        # sitemap + robots
        urls = [f"{BASE_URL}/", f"{BASE_URL}/fortune.html", f"{BASE_URL}/articles.html",
                f"{BASE_URL}/books.html", f"{BASE_URL}/gua/index.html"]
        urls += [f"{BASE_URL}/gua/{g['num']:02d}.html" for g in items]
        sm = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        sm += "".join(f"  <url><loc>{u}</loc></url>\n" for u in urls)
        sm += "</urlset>\n"
        open(os.path.join(ROOT, "sitemap.xml"), "w", encoding="utf-8").write(sm)
        open(os.path.join(ROOT, "robots.txt"), "w", encoding="utf-8").write(
            f"User-agent: *\nAllow: /\nSitemap: {BASE_URL}/sitemap.xml\n"
        )
        print(f"全部生成完成：64 卦頁 + 索引 + {len(urls)} 筆 sitemap + robots")
        return

    print("用法：python gen_gua_pages.py [--sample|--all]")


if __name__ == "__main__":
    main()
