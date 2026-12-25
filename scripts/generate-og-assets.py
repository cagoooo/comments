"""
點石成金蜂 — OG 社群分享圖與全套 Favicon / PWA 圖示產生器
使用 Pillow 2x 超採樣繪製，字型採用本機 Noto Sans TC（或微軟正黑體粗體備援），
輸出後印出 og-preview.png 的 SHA-256 前 12 碼供 index.html cache-bust 使用。
"""
import hashlib
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
PUBLIC.mkdir(parents=True, exist_ok=True)

# 品牌蜜糖紙感色票（對齊 tokens.css）
INK = (31, 27, 22, 255)          # #1F1B16
INK_SOFT = (107, 98, 88, 255)    # #6B6258
PAPER = (251, 245, 230, 255)     # #FBF5E6
PAPER_2 = (244, 235, 214, 255)   # #F4EBD6
WHITE = (255, 255, 255, 255)
HONEY = (244, 184, 38, 255)      # #F4B826
HONEY_SOFT = (252, 231, 168, 255)# #FCE7A8
MINT = (101, 196, 150, 255)      # #65C496
MINT_SOFT = (212, 242, 226, 255)
SKY = (119, 185, 242, 255)       # #77B9F2
SKY_SOFT = (214, 236, 252, 255)
PEACH_SOFT = (248, 227, 207, 255)
CORAL = (232, 108, 92, 255)
LAV_SOFT = (225, 217, 241, 255)


def load_font(size: int, weight: int = 700) -> ImageFont.FreeTypeFont:
    noto = Path(r"C:\Windows\Fonts\NotoSansTC-VF.ttf")
    if noto.exists():
        f = ImageFont.truetype(str(noto), size)
        try:
            f.set_variation_by_axes([weight])
        except Exception:
            pass
        return f
    msjh_bold = Path(r"C:\Windows\Fonts\msjhbd.ttc")
    if weight >= 600 and msjh_bold.exists():
        return ImageFont.truetype(str(msjh_bold), size)
    return ImageFont.truetype(r"C:\Windows\Fonts\msjh.ttc", size)


def draw_sparkle(draw: ImageDraw.ImageDraw, cx: float, cy: float, r: float, fill, outline=INK, width=5):
    pts = []
    for i in range(8):
        ang = i * math.pi / 4
        rad = r if i % 2 == 0 else r * 0.34
        pts.append((cx + math.cos(ang) * rad, cy + math.sin(ang) * rad))
    draw.polygon(pts, fill=fill, outline=outline)
    if width > 1:
        draw.line(pts + [pts[0]], fill=outline, width=width, joint="curve")


def draw_bee(img: Image.Image, cx: float, cy: float, scale: float = 1.0):
    """在指定中心繪製可愛粗墨框手繪風蜜蜂吉祥物"""
    draw = ImageDraw.Draw(img, "RGBA")
    s = scale
    lw = max(4, int(round(12 * s)))

    # 左、右半透明天藍翅膀（放在身體後方）
    wing_layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    wd = ImageDraw.Draw(wing_layer, "RGBA")
    # 左翼
    wd.ellipse([cx - 125 * s, cy - 150 * s, cx + 10 * s, cy - 10 * s], fill=(225, 244, 255, 235), outline=INK, width=lw)
    # 右翼
    wd.ellipse([cx - 10 * s, cy - 160 * s, cx + 128 * s, cy - 18 * s], fill=(214, 238, 255, 235), outline=INK, width=lw)
    img.alpha_composite(wing_layer)
    draw = ImageDraw.Draw(img, "RGBA")

    # 尾針
    stinger = [
        (cx - 145 * s, cy + 5 * s),
        (cx - 195 * s, cy + 16 * s),
        (cx - 145 * s, cy + 36 * s),
    ]
    draw.polygon(stinger, fill=INK)

    # 身體（黃色橢圓＋粗墨框）
    bx0, by0, bx1, by1 = cx - 152 * s, cy - 86 * s, cx + 150 * s, cy + 114 * s
    # 用遮罩繪製條紋不超出橢圓
    body_mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(body_mask).ellipse([bx0, by0, bx1, by1], fill=255)
    body_layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    bd = ImageDraw.Draw(body_layer, "RGBA")
    bd.ellipse([bx0, by0, bx1, by1], fill=HONEY)
    # 腹部高光
    bd.ellipse([cx - 120 * s, cy - 72 * s, cx + 115 * s, cy - 8 * s], fill=(255, 218, 96, 200))
    # 兩條深墨條紋（偏中左側）
    bd.rectangle([cx - 98 * s, by0 - 10, cx - 56 * s, by1 + 10], fill=INK)
    bd.rectangle([cx - 26 * s, by0 - 10, cx + 16 * s, by1 + 10], fill=INK)
    img.paste(body_layer, (0, 0), body_mask)

    draw = ImageDraw.Draw(img, "RGBA")
    draw.ellipse([bx0, by0, bx1, by1], outline=INK, width=lw)

    # 觸角（右上角兩根帶圓球）
    draw.line([(cx + 78 * s, cy - 72 * s), (cx + 108 * s, cy - 134 * s)], fill=INK, width=lw)
    draw.ellipse([cx + 94 * s, cy - 154 * s, cx + 128 * s, cy - 120 * s], fill=HONEY, outline=INK, width=max(3, lw - 3))
    draw.line([(cx + 114 * s, cy - 58 * s), (cx + 158 * s, cy - 104 * s)], fill=INK, width=lw)
    draw.ellipse([cx + 146 * s, cy - 122 * s, cx + 180 * s, cy - 88 * s], fill=HONEY, outline=INK, width=max(3, lw - 3))

    # 臉部（大眼睛＋閃亮高光＋紅臉頰＋微笑）
    # 眼睛
    ex, ey = cx + 82 * s, cy - 2 * s
    er = 20 * s
    draw.ellipse([ex - er, ey - er, ex + er, ey + er], fill=INK)
    draw.ellipse([ex - 8 * s, ey - 10 * s, ex + 4 * s, ey + 2 * s], fill=WHITE)
    # 小臉頰
    draw.ellipse([cx + 42 * s, cy + 20 * s, cx + 84 * s, cy + 48 * s], fill=(244, 128, 114, 210))
    # 微笑弧線
    draw.arc([cx + 76 * s, cy + 16 * s, cx + 126 * s, cy + 56 * s], start=15, end=155, fill=INK, width=max(4, int(9 * s)))


def make_app_icon(size: int, maskable: bool = False, solid_bg: bool = False) -> Image.Image:
    S = 1024
    img = Image.new("RGBA", (S, S), PAPER if (maskable or solid_bg) else (0, 0, 0, 0))
    draw = ImageDraw.Draw(img, "RGBA")

    if maskable or solid_bg:
        # 滿版暖蜜糖紙背景＋柔和中心光暈
        draw.rectangle([0, 0, S, S], fill=HONEY_SOFT)
        draw.ellipse([96, 96, S - 96, S - 96], fill=PAPER)
        if not maskable:
            # apple-touch-icon 邊框質感
            draw.rounded_rectangle([38, 38, S - 38, S - 38], radius=160, fill=PAPER, outline=INK, width=22)
    else:
        # 圓角方塊＋硬陰影（透明底 PWA / Favicon）
        draw.rounded_rectangle([90, 96, S - 54, S - 48], radius=210, fill=INK)
        draw.rounded_rectangle([64, 64, S - 80, S - 80], radius=210, fill=PAPER, outline=INK, width=28)
        # 上方紙膠帶感蜜糖條
        draw.rounded_rectangle([310, 26, S - 330, 108], radius=16, fill=HONEY, outline=INK, width=16)

    scale = 1.48 if maskable else 1.72
    cx = S * 0.49
    cy = S * 0.54 if not maskable else S * 0.53
    draw_bee(img, cx, cy, scale=scale)

    # 兩顆點石成金小星星
    draw = ImageDraw.Draw(img, "RGBA")
    if maskable:
        draw_sparkle(draw, 268, 286, 44, HONEY, INK, 7)
        draw_sparkle(draw, 768, 710, 34, MINT, INK, 6)
    else:
        draw_sparkle(draw, 224, 240, 52, HONEY, INK, 8)
        draw_sparkle(draw, 792, 748, 42, MINT, INK, 7)

    return img.resize((size, size), Image.Resampling.LANCZOS)


def draw_pill(draw, x, y, text, font, bg, fg=INK, pad_x=28, pad_y=14, border=5):
    bbox = draw.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    w = tw + pad_x * 2
    h = th + pad_y * 2
    # 硬陰影
    draw.rounded_rectangle([x + 6, y + 6, x + w + 6, y + h + 6], radius=h // 2, fill=INK)
    draw.rounded_rectangle([x, y, x + w, y + h], radius=h // 2, fill=bg, outline=INK, width=border)
    tx = x + pad_x - bbox[0]
    ty = y + pad_y - bbox[1]
    draw.text((tx, ty), text, font=font, fill=fg)
    return w, h


def make_og_image() -> Image.Image:
    W, H = 2400, 1260  # 2x super-sampling for 1200x630
    img = Image.new("RGBA", (W, H), PAPER)
    draw = ImageDraw.Draw(img, "RGBA")

    # 柔和背景光暈
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow, "RGBA")
    gd.ellipse([-260, -260, 1100, 1000], fill=(244, 184, 38, 62))
    gd.ellipse([1420, 340, 2680, 1520], fill=(248, 200, 165, 72))
    gd.ellipse([1600, -240, 2500, 560], fill=(119, 185, 242, 46))
    img.alpha_composite(glow)
    draw = ImageDraw.Draw(img, "RGBA")

    # 手帳點陣底紋
    for gx in range(48, W, 56):
        for gy in range(48, H, 56):
            draw.ellipse([gx - 3, gy - 3, gx + 3, gy + 3], fill=(31, 27, 22, 26))

    # 主手帳卡片（粗墨框＋硬陰影）
    cx0, cy0, cx1, cy1 = 112, 108, W - 112, H - 108
    draw.rounded_rectangle([cx0 + 20, cy0 + 20, cx1 + 20, cy1 + 20], radius=56, fill=INK)
    draw.rounded_rectangle([cx0, cy0, cx1, cy1], radius=56, fill=WHITE, outline=INK, width=10)

    # 卡片頂部兩條彩色紙膠帶（透過旋轉圖層繪製）
    for (tx, ty, angle, col) in [(320, 96, -5, (244, 184, 38, 195)), (1980, 96, 6, (197, 180, 227, 205))]:
        tape = Image.new("RGBA", (320, 90), (0, 0, 0, 0))
        td = ImageDraw.Draw(tape, "RGBA")
        td.rounded_rectangle([8, 8, 312, 82], radius=10, fill=col, outline=(31, 27, 22, 110), width=4)
        rot = tape.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)
        img.alpha_composite(rot, (tx - rot.width // 2, ty - rot.height // 2))
    draw = ImageDraw.Draw(img, "RGBA")

    # 左側吉祥物圓底徽章
    badge_cx, badge_cy = 515, 600
    badge_r = 285
    draw.ellipse([badge_cx - badge_r + 14, badge_cy - badge_r + 16, badge_cx + badge_r + 14, badge_cy + badge_r + 16], fill=INK)
    draw.ellipse([badge_cx - badge_r, badge_cy - badge_r, badge_cx + badge_r, badge_cy + badge_r], fill=HONEY_SOFT, outline=INK, width=10)
    draw_bee(img, badge_cx - 6, badge_cy + 18, scale=1.18)
    draw = ImageDraw.Draw(img, "RGBA")
    draw_sparkle(draw, badge_cx - 210, badge_cy - 195, 42, HONEY, INK, 6)
    draw_sparkle(draw, badge_cx + 215, badge_cy + 180, 34, MINT, INK, 6)
    draw_sparkle(draw, badge_cx + 225, badge_cy - 175, 24, SKY, INK, 5)

    # 右側文字排版
    rx = 910

    # 1) 頂部標籤膠囊
    f_badge = load_font(44, 700)
    draw_pill(draw, rx, 212, "AI 學生評語產生器", f_badge, SKY_SOFT, INK, pad_x=34, pad_y=16, border=6)

    # 2) 主標題（點石成金蜂 + 蜜糖底線強調）
    f_title = load_font(154, 900)
    title = "點石成金蜂"
    tb = draw.textbbox((0, 0), title, font=f_title)
    tw, th = tb[2] - tb[0], tb[3] - tb[1]
    ty = 345
    # 標題底部蜜糖色螢光筆劃線
    draw.rounded_rectangle([rx + 4, ty + th - 26, rx + tw + 18, ty + th + 12], radius=16, fill=HONEY)
    draw.text((rx - tb[0], ty - tb[1]), title, font=f_title, fill=INK)

    # 3) 副標題
    f_sub = load_font(62, 700)
    sub = "老師的期末評語神隊友"
    sb = draw.textbbox((0, 0), sub, font=f_sub)
    draw.text((rx - sb[0], 560 - sb[1]), sub, font=f_sub, fill=INK_SOFT)

    # 4) 三顆特色膠囊
    f_chip = load_font(40, 700)
    chips = [
        ("特質個人化生成", HONEY_SOFT),
        ("成語庫與多風格", MINT_SOFT),
        ("清晰分頁 PDF", PEACH_SOFT),
    ]
    cx_cur = rx
    cy_chip = 696
    for label, bg in chips:
        w, _ = draw_pill(draw, cx_cur, cy_chip, label, f_chip, bg, INK, pad_x=30, pad_y=18, border=5)
        cx_cur += w + 28

    # 5) 虛線分隔與底部署名列
    line_y = 890
    for lx in range(rx, cx1 - 80, 32):
        draw.line([(lx, line_y), (min(lx + 18, cx1 - 80), line_y)], fill=(31, 27, 22, 95), width=4)

    f_footer = load_font(42, 700)
    f_url = load_font(34, 500)
    draw.text((rx, 932), "阿凱老師 製作  ·  桃園市石門國小", font=f_footer, fill=INK)
    draw.text((rx, 1004), "cagoooo.github.io/comments", font=f_url, fill=INK_SOFT)

    return img.resize((1200, 630), Image.Resampling.LANCZOS)


def main():
    # 1. OG 分享預覽圖
    og = make_og_image()
    og_path = PUBLIC / "og-preview.png"
    og.save(og_path, "PNG", optimize=True)
    og_hash = hashlib.sha256(og_path.read_bytes()).hexdigest()[:12]

    # 2. PWA / Apple Touch / Favicon PNGs
    icon_512 = make_app_icon(512, maskable=False)
    icon_512.save(PUBLIC / "bee-512.png", "PNG", optimize=True)

    icon_192 = make_app_icon(192, maskable=False)
    icon_192.save(PUBLIC / "bee-192.png", "PNG", optimize=True)

    icon_maskable = make_app_icon(512, maskable=True)
    icon_maskable.save(PUBLIC / "bee-maskable-512.png", "PNG", optimize=True)

    apple_icon = make_app_icon(180, maskable=False, solid_bg=True)
    apple_icon.save(PUBLIC / "apple-touch-icon.png", "PNG", optimize=True)

    fav_32 = make_app_icon(32, maskable=False)
    fav_32.save(PUBLIC / "favicon-32.png", "PNG", optimize=True)

    # 3. 多尺寸 favicon.ico
    ico_src = make_app_icon(256, maskable=False)
    ico_src.save(PUBLIC / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32), (48, 48)])

    print(f"OG_PREVIEW_PATH: {og_path}")
    print(f"OG_PREVIEW_BYTES: {og_path.stat().st_size}")
    print(f"OG_PREVIEW_HASH: {og_hash}")
    for name in ["bee-512.png", "bee-192.png", "bee-maskable-512.png", "apple-touch-icon.png", "favicon-32.png", "favicon.ico"]:
        p = PUBLIC / name
        print(f"ICON: {name} ({p.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
