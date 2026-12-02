"""Generate v3.5 museum-grade About wall poster & open growth chronicle book spread."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "assets/rooms-v33"
PAPER_TEX = ROOT / "assets/collage-v30/cotton-paper-base.png"
PORTRAIT = ROOT / "assets/rooms-v33/about-portrait-v33.png"

SERIF = ROOT / "assets/fonts/InstrumentSerif-Regular.ttf"
SERIF_ITALIC = ROOT / "assets/fonts/InstrumentSerif-Italic.ttf"
SANS = ROOT / "assets/fonts/InstrumentSans-Regular.ttf"
ZH_REG = Path(r"C:\Windows\Fonts\msyh.ttc")
ZH_BOLD = Path(r"C:\Windows\Fonts\msyhbd.ttc")


def fnt(path, size):
    return ImageFont.truetype(str(path), size)


def wrap_zh(draw, text, font_obj, max_w):
    """Wrap mixed CJK/ASCII text without splitting English words or stranding closing punctuation."""
    tokens = []
    buf = ""
    for ch in text:
        if ch.isascii() and (ch.isalnum() or ch in "-._/"):
            buf += ch
        else:
            if buf:
                tokens.append(buf)
                buf = ""
            tokens.append(ch)
    if buf:
        tokens.append(buf)

    no_start = set("”，。、！？；：）》】·")
    lines, cur = [], ""
    for tok in tokens:
        cand = cur + tok
        if draw.textlength(cand, font=font_obj) <= max_w or (tok in no_start and cur):
            cur = cand
        else:
            if cur:
                lines.append(cur.rstrip())
            cur = tok.lstrip()
    if cur:
        lines.append(cur.rstrip())
    return lines


def make_cotton_canvas(w, h, wash_rgb=(248, 244, 236), blend=0.66):
    paper = Image.open(PAPER_TEX).convert("RGB")
    base = Image.new("RGB", (w, h), wash_rgb)
    pw, ph = paper.size
    for y in range(0, h, ph):
        for x in range(0, w, pw):
            base.paste(paper, (x, y))
    wash = Image.new("RGB", (w, h), wash_rgb)
    return Image.blend(base, wash, blend)


def build_wall_poster():
    W, H = 2080, 1296
    canvas = make_cotton_canvas(W, H, (248, 243, 234), 0.66)
    draw = ImageDraw.Draw(canvas)

    ink = (32, 35, 33)
    ink_body = (52, 55, 52)
    muted = (104, 100, 92)
    terra = (160, 77, 62)
    bronze = (172, 139, 92)
    rule = (212, 203, 189)
    rule_light = (228, 222, 211)
    chip_bg = (242, 237, 227)

    # Outer double architectural frame
    draw.rectangle([44, 44, W - 44, H - 44], outline=rule, width=2)
    draw.rectangle([58, 58, W - 58, H - 58], outline=rule_light, width=1)

    # Top bar
    f_kicker = fnt(SANS, 25)
    top_y = 92
    draw.text((112, top_y), "04 / ABOUT   ·   PERSONAL ARCHIVE", font=f_kicker, fill=terra)
    right_tag = "2014 — NOW"
    draw.text((W - 112 - draw.textlength(right_tag, font=f_kicker), top_y), right_tag, font=f_kicker, fill=muted)
    draw.line([(112, top_y + 44), (W - 112, top_y + 44)], fill=rule, width=2)

    # Left: 4:5 editorial portrait with archival mat
    px, py = 112, 184
    pw, ph = 520, 650
    draw.rectangle([px - 12, py - 12, px + pw + 12, py + ph + 12], fill=(252, 249, 243), outline=bronze, width=2)
    p_im = Image.open(PORTRAIT).convert("RGB")
    iw, ih = p_im.size
    target_ratio = pw / ph
    cur_ratio = iw / ih
    if cur_ratio > target_ratio:
        new_w = int(ih * target_ratio)
        left = (iw - new_w) // 2
        p_crop = p_im.crop((left, 0, left + new_w, ih))
    else:
        new_h = int(iw / target_ratio)
        p_crop = p_im.crop((0, 0, iw, new_h))
    p_crop = p_crop.resize((pw, ph), Image.Resampling.LANCZOS)
    canvas.paste(p_crop, (px, py))

    # Right: Editorial Identity & Bio
    hx = px + pw + 92
    max_text_w = W - hx - 112

    f_name = fnt(SERIF, 126)
    f_role = fnt(SANS, 30)
    f_lead = fnt(ZH_BOLD, 34)
    f_body = fnt(ZH_REG, 30)
    f_tag = fnt(ZH_REG, 24)

    draw.text((hx, py + 4), "Rizet Ngan", font=f_name, fill=ink)
    draw.text((hx + 4, py + 162), "AI Product Manager  ·  Product Builder", font=f_role, fill=terra)
    draw.line([(hx, py + 220), (W - 112, py + 220)], fill=rule, width=2)

    lead_text = "关注 AI 产品、Agent、智能交互与软件创作。"
    draw.text((hx, py + 258), lead_text, font=f_lead, fill=ink)

    bio_text = (
        "喜欢研究新技术如何变成真正好用的产品，从真实业务和用户场景中探索技术背后的“真需求”，"
        "也喜欢亲自动手验证自己的想法。从 AI 应用设计到软件开发，始终对新的产品形态保持好奇。"
    )
    bio_lines = wrap_zh(draw, bio_text, f_body, max_text_w)
    by = py + 332
    for line in bio_lines:
        draw.text((hx, by), line, font=f_body, fill=ink_body)
        by += 52

    # Subtle domain chips
    tags = ["AI 产品", "Agent", "智能交互", "软件创作"]
    tx = hx
    ty = py + ph - 58
    for tg in tags:
        tw = draw.textlength(tg, font=f_tag)
        bw = int(tw + 44)
        draw.rounded_rectangle([tx, ty, tx + bw, ty + 50], radius=6, fill=chip_bg, outline=rule, width=2)
        draw.text((tx + 22, ty + 10), tg, font=f_tag, fill=ink_body)
        tx += bw + 18

    # Bottom: 4-Stage Timeline Anchor Rail (airy, museum-grade visual index)
    sec_y = py + ph + 78
    draw.line([(112, sec_y), (W - 112, sec_y)], fill=bronze, width=2)

    anchors = [
        ("2014", "第一次对话", "微软小冰 · 早期启蒙"),
        ("2022", "AI 进入日常", "ChatGPT · 内容与视觉生产"),
        ("2025", "从使用到创造", "Vibe Coding · 通用 Agent"),
        ("2026", "走向 Agent", "OpenClaw · Personal Agent"),
    ]

    rail_y = sec_y + 72
    left_x = 130
    right_x = W - 130
    step_x = (right_x - left_x - 360) / 3
    draw.line([(left_x, rail_y), (left_x + step_x * 3, rail_y)], fill=rule, width=3)

    f_yr = fnt(SERIF, 58)
    f_an_title = fnt(ZH_BOLD, 30)
    f_an_sub = fnt(ZH_REG, 23)

    for i, (yr, title_zh, sub_zh) in enumerate(anchors):
        ax = int(left_x + i * step_x)
        is_latest = i == len(anchors) - 1
        r = 11 if is_latest else 9
        draw.ellipse(
            [ax - r, rail_y - r, ax + r, rail_y + r],
            fill=terra if is_latest else (248, 243, 234),
            outline=terra if is_latest else bronze,
            width=3,
        )
        draw.text((ax - 2, rail_y + 24), yr, font=f_yr, fill=terra if is_latest else ink)
        draw.text((ax, rail_y + 94), title_zh, font=f_an_title, fill=ink)
        draw.text((ax, rail_y + 136), sub_zh, font=f_an_sub, fill=muted)

    # Bottom-right CTA
    cta = "GROWTH ARCHIVE · 17 NOTES →"
    f_cta = fnt(SANS, 25)
    cw = draw.textlength(cta, font=f_cta)
    draw.text((W - 112 - cw, H - 104), cta, font=f_cta, fill=terra)

    out_png = OUT_DIR / "about-journey-poster-v35.png"
    out_webp = OUT_DIR / "about-journey-poster-v35.webp"
    canvas.save(out_png, optimize=True)
    canvas.save(out_webp, quality=92, method=5)
    print("Saved poster:", out_webp, out_webp.stat().st_size)


def build_open_book_spread():
    W, H = 1600, 1060
    canvas = make_cotton_canvas(W, H, (249, 245, 237), 0.72)

    # Subtle realistic center spine gutter shading
    px_data = canvas.load()
    mid = W // 2
    gutter_w = 56
    for x in range(mid - gutter_w, mid + gutter_w + 1):
        d = abs(x - mid) / gutter_w
        shade = 0.84 + 0.16 * (d ** 0.7)
        for y in range(H):
            r, g, b = px_data[x, y]
            px_data[x, y] = (int(r * shade), int(g * shade), int(b * shade))

    draw = ImageDraw.Draw(canvas)

    ink = (32, 35, 33)
    ink_body = (52, 55, 52)
    muted = (104, 100, 92)
    terra = (160, 77, 62)
    bronze = (172, 139, 92)
    rule = (212, 203, 189)

    # Subtle inner margins on left & right pages
    draw.rectangle([42, 42, mid - 38, H - 42], outline=(230, 224, 214), width=1)
    draw.rectangle([mid + 38, 42, W - 42, H - 42], outline=(230, 224, 214), width=1)

    f_kicker = fnt(SANS, 21)
    f_serif_lg = fnt(SERIF, 108)
    f_serif_md = fnt(SERIF, 42)
    f_zh_h = fnt(ZH_BOLD, 28)
    f_zh_b = fnt(ZH_REG, 24)
    f_zh_sm = fnt(ZH_REG, 21)

    # ---- LEFT PAGE ----
    lx = 86
    lw = mid - 150
    draw.text((lx, 84), "04 / ABOUT  ·  PERSONAL ARCHIVE", font=f_kicker, fill=terra)
    draw.text((lx, 128), "Growth", font=f_serif_lg, fill=ink)
    draw.text((lx + 4, 250), "2014 — NOW   ·   17 ENTRIES", font=f_kicker, fill=muted)
    draw.line([(lx, 298), (lx + lw, 298)], fill=bronze, width=2)

    preface = (
        "从 2014 年第一次在微信群里与微软小冰对话，"
        "到用 Vibe Coding 亲手把想法做成可运行原型，"
        "再到持续思考 Personal Agent 的边界。"
    )
    py = 334
    for line in wrap_zh(draw, preface, f_zh_b, lw):
        draw.text((lx, py), line, font=f_zh_b, fill=ink_body)
        py += 42

    # Era 05 & 04 preview on left bottom
    draw.line([(lx, 540), (lx + lw, 540)], fill=rule, width=1)
    left_eras = [
        ("05", "2026 — NOW", "从 AI 助手走向 Agent", "Personal Agent · Agent 编排 · OpenClaw"),
        ("04", "2025", "从使用 AI 到亲手创造产品", "多模态视频 · Vibe Coding · Manus · DeepSeek-R1"),
    ]
    ey = 576
    for num, rng, title, sub in left_eras:
        draw.text((lx, ey), f"{num}  /  {rng}", font=f_kicker, fill=terra)
        draw.text((lx, ey + 34), title, font=f_zh_h, fill=ink)
        draw.text((lx, ey + 78), sub, font=f_zh_sm, fill=muted)
        ey += 166

    draw.text((lx, H - 96), "01", font=f_kicker, fill=muted)

    # ---- RIGHT PAGE ----
    rx = mid + 86
    rw = W - rx - 86
    draw.text((rx, 84), "CHRONICLE INDEX  ·  FIVE ERAS", font=f_kicker, fill=muted)
    draw.line([(rx, 122), (rx + rw, 122)], fill=rule, width=2)

    right_eras = [
        ("03", "2024", "AI 开始理解更复杂的内容", "NotebookLM · AI 语音交互 / GPT-4o · Kimi 长文本"),
        ("02", "2022 — 2023", "AI 走进日常工作与创作", "GPT-3.5 内容生产 · AI 图像生成 · ChatGPT"),
        ("01", "2014 — 2021", "从第一次与 AI 对话开始", "GPT-3 Playground · 智能语音助手 · 微软小冰"),
    ]
    ry = 166
    for num, rng, title, sub in right_eras:
        draw.text((rx, ry), rng, font=f_serif_md, fill=terra if num == "03" else ink)
        draw.text((rx + 250, ry + 14), f"CHAPTER {num}", font=f_kicker, fill=muted)
        draw.text((rx, ry + 62), title, font=f_zh_h, fill=ink)
        draw.text((rx, ry + 106), sub, font=f_zh_sm, fill=ink_body)
        draw.line([(rx, ry + 160), (rx + rw, ry + 160)], fill=rule, width=1)
        ry += 206

    # Footer prompt on right page
    cta = "点击翻阅完整成长年谱 →"
    draw.text((rx, H - 150), cta, font=f_zh_h, fill=terra)
    p2 = "02"
    draw.text((rx + rw - draw.textlength(p2, font=f_kicker), H - 96), p2, font=f_kicker, fill=muted)

    out_png = OUT_DIR / "about-growth-book-spread-v35.png"
    out_webp = OUT_DIR / "about-growth-book-spread-v35.webp"
    canvas.save(out_png, optimize=True)
    canvas.save(out_webp, quality=92, method=5)
    print("Saved book spread:", out_webp, out_webp.stat().st_size)


if __name__ == "__main__":
    build_wall_poster()
    build_open_book_spread()
