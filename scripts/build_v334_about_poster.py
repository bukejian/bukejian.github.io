"""Generate the single monumental museum-grade AI Journey wall poster for 04 / ABOUT."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT_PNG = ROOT / "assets/rooms-v33/about-journey-poster-v334.png"
OUT_WEBP = ROOT / "assets/rooms-v33/about-journey-poster-v334.webp"
PAPER_TEX = ROOT / "assets/collage-v30/cotton-paper-base.png"
PORTRAIT = ROOT / "assets/rooms-v33/about-portrait-v33.png"

SERIF = ROOT / "assets/fonts/InstrumentSerif-Regular.ttf"
SANS = ROOT / "assets/fonts/InstrumentSans-Regular.ttf"
ZH_REG = Path(r"C:\Windows\Fonts\msyh.ttc")
ZH_BOLD = Path(r"C:\Windows\Fonts\msyhbd.ttc")

W, H = 2080, 1296  # Exact 2.60m x 1.62m ratio (1.6049)


def font(path, size):
    return ImageFont.truetype(str(path), size)


def wrap_zh(draw, text, fnt, max_w):
    lines, cur = [], ""
    for ch in text:
        cand = cur + ch
        if draw.textlength(cand, font=fnt) <= max_w:
            cur = cand
        else:
            if cur:
                lines.append(cur)
            cur = ch
    if cur:
        lines.append(cur)
    return lines


def main():
    # 1. Warm handmade cotton paper canvas
    paper = Image.open(PAPER_TEX).convert("RGB")
    base = Image.new("RGB", (W, H), (245, 238, 224))
    pw, ph = paper.size
    for y in range(0, H, ph):
        for x in range(0, W, pw):
            base.paste(paper, (x, y))
    # Soft warm ivory editorial wash so text contrast is razor-sharp while keeping cotton grain
    wash = Image.new("RGB", (W, H), (247, 241, 229))
    canvas = Image.blend(base, wash, 0.62)
    draw = ImageDraw.Draw(canvas)

    ink = (38, 34, 29)
    ink_body = (66, 58, 49)
    muted = (118, 104, 88)
    terra = (162, 79, 58)
    bronze = (176, 144, 102)
    rule = (206, 193, 173)
    card_bg = (241, 233, 217)

    # Outer double architectural editorial frame
    draw.rectangle([42, 42, W - 42, H - 42], outline=rule, width=2)
    draw.rectangle([54, 54, W - 54, H - 54], outline=(224, 214, 198), width=1)

    # 2. Top-left Personal Portrait (with refined archival mat & thin warm frame)
    px, py = 104, 96
    p_size = 330
    draw.rectangle([px - 10, py - 10, px + p_size + 10, py + p_size + 10], fill=(250, 246, 238), outline=bronze, width=2)
    p_im = Image.open(PORTRAIT).convert("RGB")
    # Center-crop square
    iw, ih = p_im.size
    side = min(iw, ih)
    p_sq = p_im.crop(((iw - side) // 2, 0, (iw + side) // 2, side)).resize((p_size, p_size), Image.Resampling.LANCZOS)
    canvas.paste(p_sq, (px, py))

    # 3. Header block right next to the portrait
    hx = px + p_size + 62
    f_kicker = font(SANS, 25)
    f_name = font(SERIF, 96)
    f_role = font(ZH_BOLD, 30)
    f_lead = font(ZH_REG, 29)
    f_tag = font(ZH_REG, 23)

    draw.text((hx, py + 2), "04 / ABOUT  ·  AI JOURNEY & GROWTH", font=f_kicker, fill=terra)
    draw.text((hx, py + 38), "Rizet Ngan", font=f_name, fill=ink)
    draw.text((hx + 455, py + 76), "AI 产品经理  ·  独立创作者", font=f_role, fill=muted)
    draw.line([(hx, py + 150), (W - 104, py + 150)], fill=rule, width=2)

    lead_text = "用产品的眼光，看 AI 的变化 —— 不只是经历，更是兴趣怎样一点点变成方向。"
    draw.text((hx, py + 174), lead_text, font=f_lead, fill=ink_body)

    # Editorial domain tags
    tags = ["AI 产品实践", "引导式阅读", "Personal Agent", "产品拆解", "Vibe Coding"]
    tx = hx
    ty = py + 242
    for tg in tags:
        tw = draw.textlength(tg, font=f_tag)
        bw = int(tw + 38)
        draw.rounded_rectangle([tx, ty, tx + bw, ty + 46], radius=6, fill=card_bg, outline=rule, width=2)
        draw.text((tx + 19, ty + 8), tg, font=f_tag, fill=ink_body)
        tx += bw + 16

    # Section divider above the AI Journey Timeline
    sec_y = py + p_size + 58
    draw.line([(104, sec_y), (W - 104, sec_y)], fill=bronze, width=2)
    draw.text((104, sec_y + 20), "AI 接触与成长日程  ·  一路走来", font=font(ZH_BOLD, 34), fill=ink)
    draw.text((W - 104 - draw.textlength("TIMELINE  2025 — NOW", font=f_kicker), sec_y + 28),
              "TIMELINE  2025 — NOW", font=f_kicker, fill=muted)

    # 4. 4-Stage AI Journey Timeline (referencing melodyzpm.com growth cadence, 2x2 airy editorial grid with spine)
    timeline = [
        ("现在", "在做一个引导式阅读 App", "继续写 AI 产品观察，电脑快一个星期没关过，一直在跑任务，把想法做成可运行、可验证的真实产品。"),
        ("2025.10", "用 Cursor 做出会说话的小汤", "一只能语音对话的猫咪，第一次亲手把脑海里的想法变成真正能跑起来的东西。"),
        ("做运营时", "产品不好，投放也救不了", "这是做运营时最无力的事，也让我想往前一步，真正走向产品定义与体验本身。"),
        ("2025.01", "DeepSeek-R1 刷屏的那个月", "开始认真了解 AI，有空就写几篇文章记录观察，那时观点还比较浅，却埋下了方向的种子。"),
    ]

    # Clean vertical timeline list with generous breathing room & crisp dot spine
    list_top = sec_y + 92
    row_h = 152
    spine_x = 304
    draw.line([(spine_x, list_top + 22), (spine_x, list_top + row_h * 3 + 28)], fill=bronze, width=3)

    f_date = font(ZH_BOLD, 31)
    f_title = font(ZH_BOLD, 34)
    f_desc = font(ZH_REG, 27)

    for idx, (dt_str, title_str, desc_str) in enumerate(timeline):
        ry = list_top + idx * row_h
        # Right-aligned date on left of spine
        dw = draw.textlength(dt_str, font=f_date)
        draw.text((spine_x - 36 - dw, ry + 6), dt_str, font=f_date, fill=terra if idx == 0 else muted)

        # Spine node dot
        r_out = 11 if idx == 0 else 9
        draw.ellipse([spine_x - r_out, ry + 22 - r_out, spine_x + r_out, ry + 22 + r_out],
                     fill=terra if idx == 0 else (247, 241, 229), outline=terra if idx == 0 else bronze, width=3)

        # Title & wrapped description on right of spine
        cx = spine_x + 44
        draw.text((cx, ry + 2), title_str, font=f_title, fill=ink)
        lines = wrap_zh(draw, desc_str, f_desc, W - cx - 110)
        for li, line in enumerate(lines[:2]):
            draw.text((cx, ry + 54 + li * 38), line, font=f_desc, fill=ink_body)

        if idx < len(timeline) - 1:
            draw.line([(cx, ry + row_h - 18), (W - 104, ry + row_h - 18)], fill=(224, 214, 198), width=1)

    # 5. Footer contact + invitation
    fy = H - 102
    draw.line([(104, fy - 18), (W - 104, fy - 18)], fill=rule, width=2)
    draw.text((104, fy), "hello@rizetngan.com   ·   github.com/rizetngan", font=font(SANS, 25), fill=muted)
    cta = "点击海报阅读完整个人档案 →"
    cw = draw.textlength(cta, font=font(ZH_BOLD, 27))
    draw.text((W - 104 - cw, fy - 2), cta, font=font(ZH_BOLD, 27), fill=terra)

    OUT_PNG.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(OUT_PNG, optimize=True)
    canvas.save(OUT_WEBP, quality=92, method=5)
    print("Saved:", OUT_PNG, OUT_PNG.stat().st_size, "and", OUT_WEBP, OUT_WEBP.stat().st_size)


if __name__ == "__main__":
    main()
