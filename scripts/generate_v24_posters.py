"""Spatial Experience 2.4 — 原创编辑式平面海报与独立出版物封面生成器。
严格从真实项目数据与真实产品截图生成可编辑 SVG 源文件，并用本机 Chrome 渲染超清无锯齿纹理 PNG。
输出目录隔离至当前 2.4 Worktree：assets/posters-v24/（保留全部 .svg 源文件于 src/）。
"""
from pathlib import Path
import base64
import html
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "posters-v24"
SRC_DIR = OUT / "src"
OUT.mkdir(parents=True, exist_ok=True)
SRC_DIR.mkdir(parents=True, exist_ok=True)

CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"

# 品牌七色令牌
C_IVORY = "#F2F0EB"
C_PAPER = "#F8F6F1"
C_STONE = "#E4E0D7"
C_WALNUT = "#8E715F"
C_SAGE = "#849176"
C_INK = "#202321"
C_MUTED = "#656159"
C_TERRA = "#A04D3E"
C_BRONZE = "#AC8B5C"


def img_data_uri(path: Path) -> str:
    b = path.read_bytes()
    mime = "image/png" if path.suffix.lower() == ".png" else "image/jpeg"
    return f"data:{mime};base64,{base64.b64encode(b).decode('ascii')}"


def font_face_css() -> str:
    f_dir = ROOT / "assets" / "fonts"
    serif_r = (f_dir / "InstrumentSerif-Regular.ttf").as_uri()
    serif_i = (f_dir / "InstrumentSerif-Italic.ttf").as_uri()
    sans_v = (f_dir / "InstrumentSans-Variable.woff2").as_uri()
    return f"""
    @font-face {{ font-family: 'Instrument Serif'; src: url('{serif_r}') format('truetype'); font-weight: 400; font-style: normal; }}
    @font-face {{ font-family: 'Instrument Serif'; src: url('{serif_i}') format('truetype'); font-weight: 400; font-style: italic; }}
    @font-face {{ font-family: 'Instrument Sans'; src: url('{sans_v}') format('woff2'); font-weight: 400 700; font-style: normal; }}
    """


def wrap_svg_lines(text: str, max_chars: int):
    no_head = set("”，。？！、：；）]】》")
    lines = []
    cur = ""
    w = 0.0
    for ch in text:
        cw = 0.55 if ord(ch) < 128 else 1.0
        if w + cw > max_chars and cur and ch not in no_head:
            lines.append(cur)
            cur = ch
            w = cw
        else:
            cur += ch
            w += cw
    if cur:
        lines.append(cur)
    return lines


def render_svg_to_png(svg_path: Path, png_path: Path, width: int, height: int):
    # 用极简 HTML 容器包裹 SVG，确保自托管字体完美渲染与零边缘裁剪
    html_doc = f"""<!doctype html>
<html><head><meta charset="utf-8"><style>
{font_face_css()}
* {{ margin:0; padding:0; box-sizing:border-box; }}
html, body {{ width:{width}px; height:{height}px; overflow:hidden; background:{C_PAPER}; }}
svg {{ display:block; width:{width}px; height:{height}px; }}
</style></head><body>{svg_path.read_text(encoding='utf-8')}</body></html>"""
    with tempfile.NamedTemporaryFile("w", suffix=".html", encoding="utf-8", delete=False) as tf:
        tf.write(html_doc)
        tmp_html = Path(tf.name)
    try:
        cmd = [
            CHROME, "--headless=new", "--disable-gpu",
            f"--window-size={width},{height}",
            "--force-device-scale-factor=1",
            "--hide-scrollbars",
            f"--screenshot={png_path}",
            tmp_html.as_uri(),
        ]
        subprocess.run(cmd, check=True, timeout=25, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    finally:
        tmp_html.unlink(missing_ok=True)


def build_actape_hero_poster():
    """E01: Actape 大横幅核心产品主海报（1360x960，严格对应 H03 北端暖石主展墙）"""
    W, H = 1360, 960
    shot = img_data_uri(ROOT / "assets" / "actape-windows-preview.png")
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">
  <rect width="{W}" height="{H}" fill="{C_PAPER}"/>
  <rect x="28" y="28" width="{W-56}" height="{H-56}" fill="none" stroke="{C_INK}" stroke-opacity="0.16" stroke-width="2"/>

  <!-- 顶部出版物眉标 -->
  <text x="66" y="84" font-family="'Instrument Sans','Microsoft YaHei',sans-serif" font-size="20" font-weight="600" letter-spacing="4" fill="{C_TERRA}">01 / SELECTED PRODUCT · WINDOWS DESKTOP</text>
  <text x="{W-66}" y="84" text-anchor="end" font-family="'Instrument Sans',sans-serif" font-size="20" font-weight="500" letter-spacing="2" fill="{C_MUTED}">RIZET NGAN · 2026</text>
  <line x1="66" y1="106" x2="{W-66}" y2="106" stroke="{C_INK}" stroke-opacity="0.18" stroke-width="1.5"/>

  <!-- 左侧核心标题与产品判断区 -->
  <text x="66" y="246" font-family="'Instrument Serif',Georgia,serif" font-size="132" fill="{C_INK}">Actape</text>
  <text x="68" y="302" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="28" font-weight="600" fill="{C_WALNUT}">轻量可控的桌面自动化工作流</text>

  <rect x="66" y="346" width="440" height="2" fill="{C_TERRA}"/>
  <text x="66" y="394" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="21" font-weight="600" fill="{C_INK}">核心产品判断</text>
  <text x="66" y="434" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="20" fill="{C_MUTED}">放弃复杂的节点连线画布，收敛为</text>
  <text x="66" y="468" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="20" fill="{C_MUTED}">“线性步骤列表 + 单步可控抽屉 + 全局</text>
  <text x="66" y="502" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="20" fill="{C_MUTED}">急停热键”，保障 60 秒跑通首个宏。</text>

  <!-- 极简建筑感架构示意框 -->
  <g transform="translate(66, 560)">
    <rect x="0" y="0" width="128" height="72" rx="4" fill="{C_STONE}" stroke="{C_INK}" stroke-opacity="0.25"/>
    <text x="64" y="33" text-anchor="middle" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="17" font-weight="600" fill="{C_INK}">录制去抖</text>
    <text x="64" y="56" text-anchor="middle" font-family="'Instrument Sans',sans-serif" font-size="13" fill="{C_MUTED}">STEP 01</text>
    <line x1="128" y1="36" x2="156" y2="36" stroke="{C_BRONZE}" stroke-width="2"/>
    <rect x="156" y="0" width="128" height="72" rx="4" fill="{C_STONE}" stroke="{C_INK}" stroke-opacity="0.25"/>
    <text x="220" y="33" text-anchor="middle" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="17" font-weight="600" fill="{C_INK}">线性审阅</text>
    <text x="220" y="56" text-anchor="middle" font-family="'Instrument Sans',sans-serif" font-size="13" fill="{C_MUTED}">STEP 02</text>
    <line x1="284" y1="36" x2="312" y2="36" stroke="{C_BRONZE}" stroke-width="2"/>
    <rect x="312" y="0" width="128" height="72" rx="4" fill="{C_TERRA}" fill-opacity="0.14" stroke="{C_TERRA}"/>
    <text x="376" y="33" text-anchor="middle" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="17" font-weight="600" fill="{C_TERRA}">F6/F7 急停</text>
    <text x="376" y="56" text-anchor="middle" font-family="'Instrument Sans',sans-serif" font-size="13" fill="{C_TERRA}">SAFETY</text>
  </g>

  <!-- 底部标签 -->
  <rect x="66" y="688" width="440" height="122" rx="4" fill="{C_IVORY}" stroke="{C_INK}" stroke-opacity="0.12"/>
  <text x="86" y="726" font-family="'Instrument Sans',sans-serif" font-size="15" font-weight="600" letter-spacing="2" fill="{C_BRONZE}">ROLE &amp; ROUTE</text>
  <text x="86" y="760" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="18" fill="{C_INK}">独立主导 · 确定性本地引擎 + AI 草稿辅助</text>
  <text x="86" y="792" font-family="'Instrument Sans',sans-serif" font-size="16" fill="{C_MUTED}">github.com/rizetngan/Actape</text>

  <!-- 右侧真实 Actape 产品界面装裱框 -->
  <rect x="556" y="152" width="738" height="658" rx="6" fill="{C_STONE}" stroke="{C_INK}" stroke-opacity="0.14" stroke-width="1.5"/>
  <rect x="596" y="218" width="664" height="444" rx="4" fill="#CFC8BA"/>
  <image x="588" y="210" width="664" height="444" href="{shot}" preserveAspectRatio="xMidYMid slice"/>
  <rect x="588" y="210" width="664" height="444" fill="none" stroke="{C_INK}" stroke-opacity="0.22" stroke-width="1.5"/>
  <text x="588" y="704" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="19" font-weight="600" fill="{C_INK}">真实 Windows 客户端界面 · 单屏低噪主工作台</text>
  <text x="588" y="738" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="17" fill="{C_MUTED}">左侧宏集合目录 + 右侧线性步骤与单步属性抽屉 · 本地持久化</text>
  <rect x="1164" y="758" width="88" height="16" fill="{C_TERRA}"/>

  <!-- 底边线与页脚 -->
  <line x1="66" y1="868" x2="{W-66}" y2="868" stroke="{C_INK}" stroke-opacity="0.18" stroke-width="1.5"/>
  <text x="66" y="906" font-family="'Instrument Sans','Microsoft YaHei',sans-serif" font-size="18" letter-spacing="2" fill="{C_MUTED}">GARDEN EXHIBITION · 01 / 09</text>
  <text x="{W-66}" y="906" text-anchor="end" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="18" font-weight="600" fill="{C_TERRA}">点击展开完整项目案例 →</text>
</svg>"""
    sp = SRC_DIR / "poster-actape.svg"
    sp.write_text(svg, encoding="utf-8")
    render_svg_to_png(sp, OUT / "poster-actape.png", W, H)


def build_snug_poster():
    """E02: Snug for Windows 竖版核心产品海报（960x1320，西拱廊北翼展壁）"""
    W, H = 960, 1320
    shot = img_data_uri(ROOT / "assets" / "snug-phone-running.png")
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">
  <rect width="{W}" height="{H}" fill="{C_PAPER}"/>
  <rect x="28" y="28" width="{W-56}" height="{H-56}" fill="none" stroke="{C_INK}" stroke-opacity="0.16" stroke-width="2"/>

  <text x="64" y="84" font-family="'Instrument Sans',sans-serif" font-size="20" font-weight="600" letter-spacing="4" fill="{C_SAGE}">02 / SELECTED PRODUCT</text>
  <text x="{W-64}" y="84" text-anchor="end" font-family="'Instrument Sans',sans-serif" font-size="20" fill="{C_MUTED}">WINDOWS · 2026</text>
  <line x1="64" y1="106" x2="{W-64}" y2="106" stroke="{C_INK}" stroke-opacity="0.18" stroke-width="1.5"/>

  <text x="64" y="216" font-family="'Instrument Serif',Georgia,serif" font-size="108" fill="{C_INK}">Snug</text>
  <text x="276" y="212" font-family="'Instrument Serif',Georgia,serif" font-style="italic" font-size="56" fill="{C_WALNUT}">for Windows</text>
  <text x="64" y="272" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="25" font-weight="600" fill="{C_INK}">克制而直觉的桌面运行态管理与注意力伴侣</text>

  <!-- 中央真实界面画框 -->
  <rect x="64" y="316" width="{W-128}" height="640" rx="6" fill="{C_STONE}" stroke="{C_INK}" stroke-opacity="0.14"/>
  <!-- 左侧真实 Snug 界面截图 -->
  <rect x="132" y="356" width="320" height="546" rx="10" fill="#CFC8BA"/>
  <image x="122" y="346" width="320" height="546" href="{shot}" preserveAspectRatio="xMidYMid meet"/>
  <rect x="122" y="346" width="320" height="546" rx="6" fill="none" stroke="{C_INK}" stroke-opacity="0.22" stroke-width="1.5"/>

  <!-- 右侧克制减法说明卡片 -->
  <g transform="translate(490, 366)">
    <rect x="0" y="0" width="360" height="150" rx="5" fill="{C_PAPER}" stroke="{C_INK}" stroke-opacity="0.14"/>
    <text x="24" y="38" font-family="'Instrument Sans',sans-serif" font-size="14" font-weight="700" letter-spacing="2" fill="{C_TERRA}">DESIGN REDUCTION</text>
    <text x="24" y="76" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="21" font-weight="600" fill="{C_INK}">砍掉监控仪表盘焦虑</text>
    <text x="24" y="112" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="17" fill="{C_MUTED}">两周自用未点击指标全部移除，</text>
    <text x="24" y="138" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="17" fill="{C_MUTED}">把窗口管理还原为注意力秩序。</text>

    <rect x="0" y="178" width="360" height="150" rx="5" fill="{C_PAPER}" stroke="{C_INK}" stroke-opacity="0.14"/>
    <text x="24" y="216" font-family="'Instrument Sans',sans-serif" font-size="14" font-weight="700" letter-spacing="2" fill="{C_SAGE}">CORE INTERACTION</text>
    <text x="24" y="254" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="21" font-weight="600" fill="{C_INK}">3 秒扫清运行态</text>
    <text x="24" y="290" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="17" fill="{C_MUTED}">仅留“运行中 / 全部”双视图，</text>
    <text x="24" y="316" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="17" fill="{C_MUTED}">单行直达「置顶」与「关闭」。</text>

    <rect x="0" y="356" width="360" height="150" rx="5" fill="{C_SAGE}" fill-opacity="0.15" stroke="{C_SAGE}"/>
    <text x="24" y="394" font-family="'Instrument Sans',sans-serif" font-size="14" font-weight="700" letter-spacing="2" fill="{C_INK}">AI RESTRAINT</text>
    <text x="24" y="432" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="21" font-weight="600" fill="{C_INK}">不为贴标签硬塞模型</text>
    <text x="24" y="468" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="17" fill="{C_INK}">高频检索 100% 本地原生毫秒级响应。</text>
  </g>

  <text x="64" y="1032" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="22" font-weight="600" fill="{C_INK}">“用极度安静的列表秩序替代嘈杂的任务栏噪音。”</text>
  <text x="64" y="1076" font-family="'Instrument Sans',sans-serif" font-size="18" fill="{C_MUTED}">github.com/rizetngan/snug-for-windows</text>

  <line x1="64" y1="1214" x2="{W-64}" y2="1214" stroke="{C_INK}" stroke-opacity="0.18" stroke-width="1.5"/>
  <text x="64" y="1256" font-family="'Instrument Sans',sans-serif" font-size="18" letter-spacing="2" fill="{C_MUTED}">GARDEN EXHIBITION · 02 / 09</text>
  <rect x="{W-154}" y="1240" width="90" height="16" fill="{C_SAGE}"/>
</svg>"""
    sp = SRC_DIR / "poster-snug.svg"
    sp.write_text(svg, encoding="utf-8")
    render_svg_to_png(sp, OUT / "poster-snug.png", W, H)


def build_workflow_poster():
    """E03: 商业内容与产品协作的 AI 工作流方法论海报（960x1320，西拱廊南翼展壁）"""
    W, H = 960, 1320
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">
  <rect width="{W}" height="{H}" fill="{C_PAPER}"/>
  <rect x="28" y="28" width="{W-56}" height="{H-56}" fill="none" stroke="{C_INK}" stroke-opacity="0.16" stroke-width="2"/>

  <text x="64" y="84" font-family="'Instrument Sans',sans-serif" font-size="20" font-weight="600" letter-spacing="4" fill="{C_WALNUT}">03 / METHODOLOGY &amp; DELIVERY</text>
  <text x="{W-64}" y="84" text-anchor="end" font-family="'Instrument Sans',sans-serif" font-size="20" fill="{C_MUTED}">2025–2026</text>
  <line x1="64" y1="106" x2="{W-64}" y2="106" stroke="{C_INK}" stroke-opacity="0.18" stroke-width="1.5"/>

  <text x="64" y="196" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="54" font-weight="700" fill="{C_INK}">商业内容与产品协作的</text>
  <text x="64" y="268" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="54" font-weight="700" fill="{C_TERRA}">AI 工作流方法论</text>
  <text x="64" y="324" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="22" fill="{C_MUTED}">源自真实商业与跨部门交付现场 · 拒绝概念演示式 AI 试点</text>

  <!-- 四段式业务工作流编辑图解 -->
  <rect x="64" y="368" width="{W-128}" height="520" rx="6" fill="{C_STONE}" stroke="{C_INK}" stroke-opacity="0.14"/>
  <text x="98" y="418" font-family="'Instrument Sans',sans-serif" font-size="16" font-weight="700" letter-spacing="3" fill="{C_WALNUT}">FOUR-STAGE DELIVERY ARCHITECTURE</text>

  <g transform="translate(98, 452)">
    <!-- Step 1 -->
    <rect x="0" y="0" width="764" height="86" rx="5" fill="{C_PAPER}" stroke="{C_INK}" stroke-opacity="0.16"/>
    <rect x="0" y="0" width="12" height="86" rx="2" fill="{C_WALNUT}"/>
    <text x="34" y="36" font-family="'Instrument Sans',sans-serif" font-size="15" font-weight="700" fill="{C_WALNUT}">01 / INPUT STRUCTURING</text>
    <text x="34" y="68" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="22" font-weight="600" fill="{C_INK}">输入结构化：统一业务参考素材、口径与风控约束</text>
    <!-- Step 2 -->
    <rect x="0" y="106" width="764" height="86" rx="5" fill="{C_PAPER}" stroke="{C_INK}" stroke-opacity="0.16"/>
    <rect x="0" y="106" width="12" height="86" rx="2" fill="{C_SAGE}"/>
    <text x="34" y="142" font-family="'Instrument Sans',sans-serif" font-size="15" font-weight="700" fill="{C_SAGE}">02 / MODULAR DRAFTING</text>
    <text x="34" y="174" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="22" font-weight="600" fill="{C_INK}">多案草拟对比：可替换底层模型的模块化标准步骤</text>
    <!-- Step 3 -->
    <rect x="0" y="212" width="764" height="86" rx="5" fill="{C_PAPER}" stroke="{C_TERRA}" stroke-width="1.5"/>
    <rect x="0" y="212" width="12" height="86" rx="2" fill="{C_TERRA}"/>
    <text x="34" y="248" font-family="'Instrument Sans',sans-serif" font-size="15" font-weight="700" fill="{C_TERRA}">03 / EXPLICIT RISK GATE</text>
    <text x="34" y="280" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="22" font-weight="600" fill="{C_INK}">显性风控门禁：事实核验、合规边界与可逆性标注</text>
    <!-- Step 4 -->
    <rect x="0" y="318" width="764" height="86" rx="5" fill="{C_PAPER}" stroke="{C_INK}" stroke-opacity="0.16"/>
    <rect x="0" y="318" width="12" height="86" rx="2" fill="{C_BRONZE}"/>
    <text x="34" y="354" font-family="'Instrument Sans',sans-serif" font-size="15" font-weight="700" fill="{C_BRONZE}">04 / TEAM RULE FEEDBACK</text>
    <text x="34" y="386" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="22" font-weight="600" fill="{C_INK}">经验回流规则库：人工审定修正沉淀为团队共享资产</text>
  </g>

  <!-- 核心原则摘要 -->
  <rect x="64" y="926" width="{W-128}" height="184" rx="5" fill="{C_IVORY}" stroke="{C_INK}" stroke-opacity="0.14"/>
  <text x="96" y="968" font-family="'Instrument Sans',sans-serif" font-size="15" font-weight="700" letter-spacing="2" fill="{C_TERRA}">FIELD PRACTICE</text>
  <text x="96" y="1012" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="23" font-weight="600" fill="{C_INK}">“算清全链路综合交付成本（生成+核验+返工+对齐）”</text>
  <text x="96" y="1056" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="19" fill="{C_MUTED}">沉淀自省广集团 · 广东新华集团 · 希扬集团等真实商业协作一线</text>
  <text x="96" y="1090" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="17" fill="{C_MUTED}">推进节奏：可运行原型先行 → 2 周小团队任务试点 → 返工率复盘</text>

  <line x1="64" y1="1214" x2="{W-64}" y2="1214" stroke="{C_INK}" stroke-opacity="0.18" stroke-width="1.5"/>
  <text x="64" y="1256" font-family="'Instrument Sans',sans-serif" font-size="18" letter-spacing="2" fill="{C_MUTED}">GARDEN EXHIBITION · 03 / 09</text>
  <rect x="{W-154}" y="1240" width="90" height="16" fill="{C_WALNUT}"/>
</svg>"""
    sp = SRC_DIR / "poster-ai-workflow.svg"
    sp.write_text(svg, encoding="utf-8")
    render_svg_to_png(sp, OUT / "poster-ai-workflow.png", W, H)


THOUGHTS = [
    ("thought-01", "04", "OBSERVATIONS · 观察", C_TERRA, "为什么越像“全能聊天机器人”，用户越不知从何开口？",
     "空白输入框把拆解问题的认知负担全部推给了用户；好用的 AI 产品先给上下文脚手架，再保留对话逃生通道。",
     "持续观察：桌面效率工具中结构化动作与自由输入的最佳比例。", "arch"),
    ("thought-02", "05", "PERSPECTIVES · 判断", C_SAGE, "基础模型每半年跃迁一次，应用层真正的壁垒在哪里？",
     "不是藏在后台的一段复杂 Prompt，而是业务上下文流入、结果无缝进入下一步与低成本回退的编排信任积累。",
     "对照领域：笔记、会议记录与代码编辑器三个赛道的上下文沉淀。", "grid"),
    ("thought-03", "06", "QUESTIONS · 问题", C_WALNUT, "“越快越好”真的是所有 AI 体验的唯一目标吗？",
     "思考型任务里，恰当的停顿、引用与留白反而帮助人保持主导感，而不被瀑布流式生成文本淹没。",
     "对应验证：Lab《锚点式引导阅读原型》。", "rings"),
    ("thought-04", "07", "PERSPECTIVES · 判断", C_BRONZE, "个人用 AI 变快后，为什么很多团队整体交付并未变快？",
     "零散个人技巧未沉淀为团队可评审、可验收的共享流程时，单点加速会把瓶颈推向返工核查与跨部门对齐。",
     "延伸思考：在业务团队建立轻量、低负担的 AI 经验共享规范。", "steps"),
    ("thought-05", "08", "QUESTIONS · 问题", C_TERRA, "产品经理能直接写出可运行原型后，PRD 的不可替代价值是什么？",
     "文档不再费力描述按钮点了会怎样，而应聚焦业务目标、边界条件、风控红线与“为什么否决另外三个方案”。",
     "延伸阅读：Notes《Vibe Coding 如何重塑产品闭环》。", "arch"),
    ("thought-06", "09", "OBSERVATIONS · 观察", C_SAGE, "安静克制的界面与高信息密度一定矛盾吗？",
     "只要空间秩序稳定、层次清晰、留白有章法，人在安静界面里反而能更从容地消化高密度深度内容。",
     "本空间 2.4 建筑编辑式克制美学的核心出发点。", "grid"),
]


def motif_svg(kind: str, accent: str) -> str:
    if kind == "arch":
        return f"""
        <rect x="64" y="210" width="672" height="260" rx="4" fill="{C_STONE}" fill-opacity="0.7"/>
        <path d="M180 440 L180 320 A110 110 0 0 1 400 320 L400 440" fill="none" stroke="{C_INK}" stroke-width="3"/>
        <circle cx="520" cy="316" r="68" fill="{accent}" fill-opacity="0.82"/>
        <rect x="466" y="250" width="180" height="190" fill="none" stroke="{C_INK}" stroke-opacity="0.4" stroke-width="2"/>"""
    if kind == "grid":
        return f"""
        <rect x="64" y="210" width="672" height="260" rx="4" fill="{C_STONE}" fill-opacity="0.7"/>
        <rect x="120" y="254" width="168" height="172" fill="{accent}" fill-opacity="0.22" stroke="{accent}" stroke-width="2.5"/>
        <rect x="316" y="254" width="168" height="172" fill="none" stroke="{C_INK}" stroke-width="2.5"/>
        <rect x="512" y="254" width="168" height="172" fill="{C_INK}" fill-opacity="0.86"/>
        <line x1="120" y1="340" x2="680" y2="340" stroke="{C_BRONZE}" stroke-width="2.5"/>"""
    if kind == "rings":
        return f"""
        <rect x="64" y="210" width="672" height="260" rx="4" fill="{C_STONE}" fill-opacity="0.7"/>
        <circle cx="310" cy="340" r="96" fill="none" stroke="{C_INK}" stroke-width="2.5"/>
        <circle cx="400" cy="340" r="96" fill="{accent}" fill-opacity="0.24" stroke="{accent}" stroke-width="2.5"/>
        <circle cx="490" cy="340" r="96" fill="none" stroke="{C_BRONZE}" stroke-width="2.5" stroke-dasharray="8 6"/>"""
    return f"""
    <rect x="64" y="210" width="672" height="260" rx="4" fill="{C_STONE}" fill-opacity="0.7"/>
    <rect x="130" y="380" width="120" height="60" fill="{C_INK}" fill-opacity="0.16" stroke="{C_INK}" stroke-width="2"/>
    <rect x="280" y="330" width="140" height="110" fill="{accent}" fill-opacity="0.28" stroke="{accent}" stroke-width="2"/>
    <rect x="450" y="264" width="210" height="176" fill="{C_PAPER}" stroke="{C_INK}" stroke-width="2.5"/>"""


def build_thought_posters():
    W, H = 800, 1100
    for tid, num, kicker, accent, title, view, branch, motif in THOUGHTS:
        # 正面：高辨识度大字号标题 + 建筑几何插画构图
        t_lines = wrap_svg_lines(title, 13)
        t_svg = "\n".join(
            f'<text x="64" y="{558 + i * 56}" font-family="\'Noto Sans SC\',\'Microsoft YaHei\',sans-serif" font-size="39" font-weight="700" fill="{C_INK}">{html.escape(ln)}</text>'
            for i, ln in enumerate(t_lines[:4])
        )
        v_lines = wrap_svg_lines(view, 26)
        v_svg = "\n".join(
            f'<text x="64" y="{816 + i * 36}" font-family="\'Noto Sans SC\',\'Microsoft YaHei\',sans-serif" font-size="22" fill="{C_MUTED}">{html.escape(ln)}</text>'
            for i, ln in enumerate(v_lines[:3])
        )
        front_svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">
  <rect width="{W}" height="{H}" fill="{C_PAPER}"/>
  <rect x="26" y="26" width="{W-52}" height="{H-52}" fill="none" stroke="{C_INK}" stroke-opacity="0.16" stroke-width="2"/>
  <text x="64" y="84" font-family="'Instrument Sans','Microsoft YaHei',sans-serif" font-size="20" font-weight="700" letter-spacing="3" fill="{accent}">{html.escape(kicker)}</text>
  <text x="{W-64}" y="84" text-anchor="end" font-family="'Instrument Serif',Georgia,serif" font-size="34" fill="{C_INK}">No.{num}</text>
  <line x1="64" y1="108" x2="{W-64}" y2="108" stroke="{C_INK}" stroke-opacity="0.18" stroke-width="1.5"/>
  <text x="64" y="166" font-family="'Instrument Serif',Georgia,serif" font-style="italic" font-size="30" fill="{C_WALNUT}">Garden Essay Sheet · Rizet Ngan</text>
  {motif_svg(motif, accent)}
  {t_svg}
  <line x1="64" y1="774" x2="180" y2="774" stroke="{accent}" stroke-width="3"/>
  {v_svg}
  <line x1="64" y1="998" x2="{W-64}" y2="998" stroke="{C_INK}" stroke-opacity="0.18" stroke-width="1.5"/>
  <text x="64" y="1040" font-family="'Instrument Sans',sans-serif" font-size="18" letter-spacing="2" fill="{C_MUTED}">GARDEN · {num} / 09</text>
  <text x="{W-64}" y="1040" text-anchor="end" font-family="'Noto Sans SC','Microsoft YaHei',sans-serif" font-size="18" font-weight="600" fill="{accent}">点击展开思考 →</text>
</svg>"""
        sp_f = SRC_DIR / f"poster-{tid}.svg"
        sp_f.write_text(front_svg, encoding="utf-8")
        render_svg_to_png(sp_f, OUT / f"poster-{tid}.png", W, H)

        # 背面：悬挂纸张离绳翻转 180° 后清晰可读的完整判断摘要
        vb_lines = wrap_svg_lines(view, 22)
        vb_svg = "\n".join(
            f'<text x="92" y="{426 + i * 44}" font-family="\'Noto Sans SC\',\'Microsoft YaHei\',sans-serif" font-size="26" font-weight="500" fill="{C_INK}">{html.escape(ln)}</text>'
            for i, ln in enumerate(vb_lines[:5])
        )
        br_lines = wrap_svg_lines(branch, 25)
        br_svg = "\n".join(
            f'<text x="64" y="{768 + i * 38}" font-family="\'Noto Sans SC\',\'Microsoft YaHei\',sans-serif" font-size="22" fill="{C_MUTED}">{html.escape(ln)}</text>'
            for i, ln in enumerate(br_lines[:3])
        )
        back_svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">
  <rect width="{W}" height="{H}" fill="{C_IVORY}"/>
  <rect x="26" y="26" width="{W-52}" height="{H-52}" fill="none" stroke="{C_BRONZE}" stroke-opacity="0.45" stroke-width="2"/>
  <text x="64" y="84" font-family="'Instrument Sans',sans-serif" font-size="19" font-weight="700" letter-spacing="3" fill="{accent}">REVERSE NOTES · {num} / 09</text>
  <line x1="64" y1="108" x2="{W-64}" y2="108" stroke="{C_INK}" stroke-opacity="0.16" stroke-width="1.5"/>
  {''.join(f'<text x="64" y="{182 + i * 46}" font-family="Noto Sans SC,Microsoft YaHei,sans-serif" font-size="31" font-weight="700" fill="{C_INK}">{html.escape(ln)}</text>' for i, ln in enumerate(wrap_svg_lines(title, 16)[:3]))}
  <rect x="64" y="360" width="{W-128}" height="310" rx="6" fill="{C_PAPER}" stroke="{C_INK}" stroke-opacity="0.12"/>
  <rect x="64" y="360" width="10" height="310" rx="2" fill="{accent}"/>
  {vb_svg}
  <text x="64" y="726" font-family="'Instrument Sans','Microsoft YaHei',sans-serif" font-size="18" font-weight="700" letter-spacing="2" fill="{C_WALNUT}">OPEN BRANCH · 延伸方向</text>
  {br_svg}
  <line x1="64" y1="998" x2="{W-64}" y2="998" stroke="{C_INK}" stroke-opacity="0.16" stroke-width="1.5"/>
  <text x="64" y="1040" font-family="'Instrument Sans',sans-serif" font-size="18" fill="{C_MUTED}">RIZET NGAN · GARDEN COLLECTION</text>
</svg>"""
        sp_b = SRC_DIR / f"poster-{tid}-back.svg"
        sp_b.write_text(back_svg, encoding="utf-8")
        render_svg_to_png(sp_b, OUT / f"poster-{tid}-back.png", W, H)


if __name__ == "__main__":
    build_actape_hero_poster()
    build_snug_poster()
    build_workflow_poster()
    build_thought_posters()
    print("V24_GARDEN_POSTERS_COMPLETE:", len(list(OUT.glob("*.png"))), "pngs")
