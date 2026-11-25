"""Spatial Experience 2.4 — Lab / Notes / About / Work 四大空间原创矢量编辑式平面图版与独立杂志封面生成器。
严格使用品牌七色令牌与 content.js 真实文案及真实产品截图，保留全部 .svg 源文件至 assets/rooms-v24/src/。
"""
from pathlib import Path
import base64
import html
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "rooms-v24"
SRC_DIR = OUT / "src"
OUT.mkdir(parents=True, exist_ok=True)
SRC_DIR.mkdir(parents=True, exist_ok=True)

CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"

# 品牌七色令牌
C_IVORY = "#F2F0EB"
C_PAPER = "#F8F6F1"
C_STONE = "#E4E0D7"
C_WALNUT = "#8E715F"
C_WALNUT_DEEP = "#5A4438"
C_SAGE = "#849176"
C_SAGE_DEEP = "#515E48"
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


def wrap_lines(text: str, max_chars: float):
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


def tspans(lines, x, y0, dy, attrs=""):
    out = []
    for i, ln in enumerate(lines):
        out.append(f'<text x="{x}" y="{y0 + i * dy}" {attrs}>{html.escape(ln)}</text>')
    return "\n".join(out)


def render_svg_to_png(svg_path: Path, png_path: Path, width: int, height: int):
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


def save_svg(name: str, svg: str, w: int, h: int):
    sp = SRC_DIR / f"{name}.svg"
    pp = OUT / f"{name}.png"
    sp.write_text(svg, encoding="utf-8")
    return (name, sp, pp, w, h)


# ==================== 1. S3 LAB（实验工坊 4 张） ====================

def make_lab_guided_reading():
    W, H = 1400, 900
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
  <rect width="{W}" height="{H}" fill="{C_IVORY}"/>
  <!-- 顶栏 -->
  <rect x="0" y="0" width="{W}" height="68" fill="{C_PAPER}"/>
  <line x1="0" y1="68" x2="{W}" y2="68" stroke="{C_STONE}" stroke-width="2"/>
  <circle cx="38" cy="34" r="7" fill="{C_TERRA}"/>
  <circle cx="62" cy="34" r="7" fill="{C_BRONZE}"/>
  <circle cx="86" cy="34" r="7" fill="{C_SAGE}"/>
  <text x="128" y="40" font-family="Instrument Sans, Microsoft YaHei" font-size="18" font-weight="600" fill="{C_INK}">LAB 01 · 锚点式引导阅读原型 — Guided Reading Workbench</text>
  <rect x="1164" y="18" width="196" height="32" rx="16" fill="{C_INK}"/>
  <text x="1262" y="39" text-anchor="middle" font-family="Instrument Sans, Microsoft YaHei" font-size="14" fill="{C_PAPER}">在线 Demo · 交互实验</text>

  <!-- 左栏：原文阅读区 -->
  <rect x="44" y="102" width="760" height="754" rx="14" fill="{C_PAPER}" stroke="{C_STONE}" stroke-width="2"/>
  <text x="84" y="154" font-family="Instrument Sans" font-size="13" letter-spacing="2.4" fill="{C_BRONZE}">SOURCE EXCERPT · 原文精读区</text>
  <text x="84" y="206" font-family="Instrument Sans, Microsoft YaHei" font-size="28" font-weight="700" fill="{C_INK}">从“一键总结”回到“带着问题精读”</text>
  <line x1="84" y1="228" x2="764" y2="228" stroke="{C_STONE}" stroke-width="1.5"/>

  <text x="84" y="276" font-family="Microsoft YaHei" font-size="20" fill="{C_MUTED}">许多 AI 阅读工具默认把整篇长文压缩成五条干瘪要点，看似节省了</text>
  <text x="84" y="314" font-family="Microsoft YaHei" font-size="20" fill="{C_MUTED}">十分钟，实则剥夺了读者在论证转折处停下来建立判断的机会。</text>

  <!-- 选中高亮锚点句 -->
  <rect x="76" y="346" width="696" height="96" rx="8" fill="#EFE7D8" stroke="{C_BRONZE}" stroke-width="2"/>
  <rect x="76" y="346" width="6" height="96" rx="3" fill="{C_TERRA}"/>
  <text x="102" y="386" font-family="Microsoft YaHei" font-size="21" font-weight="700" fill="{C_INK}">“真正有效的 AI 阅读辅助，不替你读完文章，而是在你选中</text>
  <text x="102" y="422" font-family="Microsoft YaHei" font-size="21" font-weight="700" fill="{C_INK}">关键句子时，递上一把追问前提与检验反例的轻脚手架。”</text>

  <text x="84" y="492" font-family="Microsoft YaHei" font-size="20" fill="{C_MUTED}">当人保持对原文节奏与锚点句的主导权，AI 的推理才不会以瀑布流</text>
  <text x="84" y="530" font-family="Microsoft YaHei" font-size="20" fill="{C_MUTED}">文本淹没独立思考，而成为可随时召回的思维对照镜。</text>

  <!-- 底部锚点进度 -->
  <rect x="84" y="610" width="680" height="196" rx="10" fill="{C_IVORY}" stroke="{C_STONE}" stroke-width="1.5"/>
  <text x="112" y="650" font-family="Instrument Sans, Microsoft YaHei" font-size="14" font-weight="600" fill="{C_WALNUT}">已建立精读锚点（3 / 5）</text>
  <rect x="112" y="676" width="200" height="96" rx="8" fill="{C_PAPER}" stroke="{C_STONE}"/>
  <text x="128" y="706" font-family="Instrument Sans" font-size="12" fill="{C_TERRA}">ANCHOR 01</text>
  <text x="128" y="734" font-family="Microsoft YaHei" font-size="15" font-weight="600" fill="{C_INK}">核心前提检验</text>
  <text x="128" y="758" font-family="Microsoft YaHei" font-size="13" fill="{C_MUTED}">为何摘要会削弱判断</text>

  <rect x="328" y="676" width="200" height="96" rx="8" fill="{C_PAPER}" stroke="{C_BRONZE}" stroke-width="2"/>
  <text x="344" y="706" font-family="Instrument Sans" font-size="12" fill="{C_BRONZE}">ANCHOR 02 · 当前</text>
  <text x="344" y="734" font-family="Microsoft YaHei" font-size="15" font-weight="600" fill="{C_INK}">轻脚手架边界</text>
  <text x="344" y="758" font-family="Microsoft YaHei" font-size="13" fill="{C_MUTED}">三类追问何时触发</text>

  <rect x="544" y="676" width="196" height="96" rx="8" fill="{C_PAPER}" stroke="{C_STONE}"/>
  <text x="560" y="706" font-family="Instrument Sans" font-size="12" fill="{C_SAGE}">ANCHOR 03</text>
  <text x="560" y="734" font-family="Microsoft YaHei" font-size="15" font-weight="600" fill="{C_INK}">反例情景对照</text>
  <text x="560" y="758" font-family="Microsoft YaHei" font-size="13" fill="{C_MUTED}">速读任务如何区分</text>

  <!-- 右栏：三种轻脚手架 -->
  <rect x="836" y="102" width="520" height="754" rx="14" fill="{C_PAPER}" stroke="{C_STONE}" stroke-width="2"/>
  <text x="872" y="152" font-family="Instrument Sans" font-size="13" letter-spacing="2.2" fill="{C_TERRA}">SCAFFOLDING MODES · 三种轻脚手架</text>

  <!-- 卡片 1 -->
  <rect x="872" y="182" width="448" height="186" rx="10" fill="{C_IVORY}" stroke="{C_BRONZE}" stroke-width="2"/>
  <rect x="896" y="204" width="112" height="28" rx="14" fill="{C_INK}"/>
  <text x="952" y="223" text-anchor="middle" font-family="Microsoft YaHei" font-size="13" fill="{C_PAPER}">01 追问前提</text>
  <text x="896" y="268" font-family="Microsoft YaHei" font-size="18" font-weight="700" fill="{C_INK}">该论断成立的隐含条件是什么？</text>
  <text x="896" y="304" font-family="Microsoft YaHei" font-size="15" fill="{C_MUTED}">仅适用于“思考型精读”；若用户目标仅为筛选</text>
  <text x="896" y="330" font-family="Microsoft YaHei" font-size="15" fill="{C_MUTED}">情报，结构化要点反而更符合效率预期。</text>

  <!-- 卡片 2 -->
  <rect x="872" y="394" width="448" height="186" rx="10" fill="{C_PAPER}" stroke="{C_STONE}" stroke-width="2"/>
  <rect x="896" y="416" width="112" height="28" rx="14" fill="{C_SAGE}"/>
  <text x="952" y="435" text-anchor="middle" font-family="Microsoft YaHei" font-size="13" fill="{C_PAPER}">02 联系反例</text>
  <text x="896" y="480" font-family="Microsoft YaHei" font-size="18" font-weight="700" fill="{C_INK}">什么时候用户确实需要全文总结？</text>
  <text x="896" y="516" font-family="Microsoft YaHei" font-size="15" fill="{C_MUTED}">跨语种长研报初筛与会议纪要回顾场景，可由</text>
  <text x="896" y="542" font-family="Microsoft YaHei" font-size="15" fill="{C_MUTED}">读者显式切换摘要层，而非默认覆盖原文。</text>

  <!-- 卡片 3 -->
  <rect x="872" y="606" width="448" height="186" rx="10" fill="{C_PAPER}" stroke="{C_STONE}" stroke-width="2"/>
  <rect x="896" y="628" width="112" height="28" rx="14" fill="{C_WALNUT}"/>
  <text x="952" y="647" text-anchor="middle" font-family="Microsoft YaHei" font-size="13" fill="{C_PAPER}">03 拆解论证</text>
  <text x="896" y="692" font-family="Microsoft YaHei" font-size="18" font-weight="700" fill="{C_INK}">问题 → 现象归因 → 交互设计原则</text>
  <text x="896" y="728" font-family="Microsoft YaHei" font-size="15" fill="{C_MUTED}">把“替人思考”改写为“保留原文主导权”，构</text>
  <text x="896" y="754" font-family="Microsoft YaHei" font-size="15" fill="{C_MUTED}">建低打扰、可回溯的增量理解节奏。</text>
</svg>"""
    return save_svg("lab-screen-guided-reading", svg, W, H)


def make_lab_expression_mirror():
    W, H = 760, 1400
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
  <rect width="{W}" height="{H}" fill="{C_IVORY}"/>
  <rect x="0" y="0" width="{W}" height="106" fill="{C_INK}"/>
  <text x="48" y="48" font-family="Instrument Sans" font-size="15" letter-spacing="2.6" fill="{C_BRONZE}">LAB 02 · LOCAL REALTIME MIRROR</text>
  <text x="48" y="84" font-family="Microsoft YaHei" font-size="26" font-weight="700" fill="{C_PAPER}">表达结构与节奏练习镜</text>

  <!-- 指标三联卡 -->
  <rect x="44" y="142" width="210" height="156" rx="12" fill="{C_PAPER}" stroke="{C_STONE}" stroke-width="2"/>
  <text x="68" y="182" font-family="Microsoft YaHei" font-size="15" fill="{C_MUTED}">结论前置度</text>
  <text x="68" y="246" font-family="Instrument Serif" font-size="58" fill="{C_SAGE_DEEP}">92%</text>
  <text x="68" y="278" font-family="Microsoft YaHei" font-size="14" fill="{C_SAGE}">首句清晰给结论</text>

  <rect x="275" y="142" width="210" height="156" rx="12" fill="{C_PAPER}" stroke="{C_STONE}" stroke-width="2"/>
  <text x="299" y="182" font-family="Microsoft YaHei" font-size="15" fill="{C_MUTED}">空泛词检出</text>
  <text x="299" y="246" font-family="Instrument Serif" font-size="58" fill="{C_TERRA}">2 处</text>
  <text x="299" y="278" font-family="Microsoft YaHei" font-size="14" fill="{C_TERRA}">建议改具体动作</text>

  <rect x="506" y="142" width="210" height="156" rx="12" fill="{C_PAPER}" stroke="{C_STONE}" stroke-width="2"/>
  <text x="530" y="182" font-family="Microsoft YaHei" font-size="15" fill="{C_MUTED}">平均句长节奏</text>
  <text x="530" y="246" font-family="Instrument Serif" font-size="58" fill="{C_INK}">24 字</text>
  <text x="530" y="278" font-family="Microsoft YaHei" font-size="14" fill="{C_WALNUT}">长短错落适中</text>

  <!-- 文本实时诊断卡 -->
  <rect x="44" y="330" width="672" height="516" rx="14" fill="{C_PAPER}" stroke="{C_STONE}" stroke-width="2"/>
  <text x="76" y="378" font-family="Instrument Sans" font-size="14" letter-spacing="2" fill="{C_BRONZE}">LIVE DIAGNOSTIC · 汇报草稿实时标色</text>
  <line x1="76" y1="398" x2="684" y2="398" stroke="{C_STONE}" stroke-width="1.5"/>

  <rect x="76" y="426" width="608" height="72" rx="8" fill="#EBF0E6"/>
  <text x="96" y="458" font-family="Microsoft YaHei" font-size="19" font-weight="700" fill="{C_SAGE_DEEP}">[首句结论] 本次版本收敛为线性工作流，把首次</text>
  <text x="96" y="486" font-family="Microsoft YaHei" font-size="19" font-weight="700" fill="{C_SAGE_DEEP}">跑通耗时压缩至 60 秒以内。</text>

  <text x="76" y="544" font-family="Microsoft YaHei" font-size="19" fill="{C_INK}">我们在调研中发现，团队成员并不缺提示词技巧，</text>
  <text x="76" y="582" font-family="Microsoft YaHei" font-size="19" fill="{C_INK}">而是缺乏可复核的中间状态，导致</text>
  <rect x="380" y="556" width="108" height="34" rx="6" fill="#F5DFDA"/>
  <text x="392" y="581" font-family="Microsoft YaHei" font-size="19" font-weight="700" fill="{C_TERRA}">全面赋能</text>
  <text x="498" y="582" font-family="Microsoft YaHei" font-size="19" fill="{C_INK}">变成口号。</text>

  <text x="76" y="636" font-family="Microsoft YaHei" font-size="19" fill="{C_INK}">下周通过三个真实业务样本做对照验收，用清晰</text>
  <text x="76" y="674" font-family="Microsoft YaHei" font-size="19" fill="{C_INK}">的回退边界替代</text>
  <rect x="232" y="648" width="106" height="34" rx="6" fill="#F5DFDA"/>
  <text x="244" y="673" font-family="Microsoft YaHei" font-size="19" font-weight="700" fill="{C_TERRA}">丝滑闭环</text>
  <text x="348" y="674" font-family="Microsoft YaHei" font-size="19" fill="{C_INK}">这类模糊表述。</text>

  <!-- 改写建议 -->
  <rect x="76" y="722" width="608" height="94" rx="10" fill="{C_IVORY}" stroke="{C_BRONZE}" stroke-width="1.5"/>
  <text x="100" y="756" font-family="Microsoft YaHei" font-size="16" font-weight="700" fill="{C_WALNUT_DEEP}">局部改写建议</text>
  <text x="100" y="790" font-family="Microsoft YaHei" font-size="16" fill="{C_MUTED}">“全面赋能” → 写明具体减少的返工步骤或核查动作</text>

  <!-- 句长节奏波形 -->
  <rect x="44" y="878" width="672" height="476" rx="14" fill="{C_PAPER}" stroke="{C_STONE}" stroke-width="2"/>
  <text x="76" y="926" font-family="Instrument Sans" font-size="14" letter-spacing="2" fill="{C_WALNUT}">CADENCE RHYTHM · 句长节奏柱图</text>
  <g transform="translate(88, 976)">
    <rect x="0" y="90" width="54" height="170" rx="6" fill="{C_SAGE}"/>
    <rect x="78" y="40" width="54" height="220" rx="6" fill="{C_WALNUT}"/>
    <rect x="156" y="128" width="54" height="132" rx="6" fill="{C_BRONZE}"/>
    <rect x="234" y="16" width="54" height="244" rx="6" fill="{C_TERRA}"/>
    <rect x="312" y="106" width="54" height="154" rx="6" fill="{C_SAGE}"/>
    <rect x="390" y="70" width="54" height="190" rx="6" fill="{C_WALNUT}"/>
    <rect x="468" y="138" width="54" height="122" rx="6" fill="{C_BRONZE}"/>
    <line x1="0" y1="262" x2="554" y2="262" stroke="{C_INK}" stroke-width="2"/>
    <text x="0" y="294" font-family="Instrument Sans" font-size="15" fill="{C_MUTED}">S1       S2       S3       S4       S5       S6       S7</text>
  </g>
  <text x="76" y="1316" font-family="Microsoft YaHei" font-size="16" fill="{C_MUTED}">纯本地运行 · 无云端上传 · 面向产品评审与跨部门汇报</text>
</svg>"""
    return save_svg("lab-screen-expression-mirror", svg, W, H)


def make_lab_workflow_sandbox():
    W, H = 1400, 1040
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
  <rect width="{W}" height="{H}" fill="{C_PAPER}"/>
  <rect x="28" y="28" width="{W-56}" height="{H-56}" fill="none" stroke="{C_STONE}" stroke-width="2"/>
  <text x="72" y="88" font-family="Instrument Sans" font-size="16" letter-spacing="3" fill="{C_BRONZE}">LAB 03 · INTERACTIVE ARCHITECTURE BOARD</text>
  <text x="72" y="152" font-family="Microsoft YaHei" font-size="44" font-weight="700" fill="{C_INK}">人机交接边界沙盒 · Agent Trust Matrix</text>
  <text x="72" y="196" font-family="Microsoft YaHei" font-size="21" fill="{C_MUTED}">基于“可逆性”与“影响半径”划分三层授权策略，亲身对比效率与可控感</text>
  <line x1="72" y1="226" x2="{W-72}" y2="226" stroke="{C_BRONZE}" stroke-width="2"/>

  <!-- 三列授权模式 -->
  <g transform="translate(72, 264)">
    <!-- 模式 A -->
    <rect x="0" y="0" width="388" height="340" rx="12" fill="{C_IVORY}" stroke="{C_STONE}" stroke-width="2"/>
    <text x="28" y="46" font-family="Instrument Sans" font-size="15" letter-spacing="2" fill="{C_TERRA}">TIER 01 · FULL AUTO</text>
    <text x="28" y="88" font-family="Microsoft YaHei" font-size="26" font-weight="700" fill="{C_INK}">全自动黑箱执行</text>
    <text x="28" y="130" font-family="Microsoft YaHei" font-size="18" fill="{C_MUTED}">适用：低风险、完全可逆操作</text>
    <line x1="28" y1="154" x2="360" y2="154" stroke="{C_STONE}"/>
    <text x="28" y="196" font-family="Microsoft YaHei" font-size="18" fill="{C_INK}">• 自动整理本地标签与归档</text>
    <text x="28" y="234" font-family="Microsoft YaHei" font-size="18" fill="{C_INK}">• 零打扰批处理，支持一键撤销</text>
    <rect x="28" y="272" width="166" height="38" rx="19" fill="{C_STONE}"/>
    <text x="111" y="297" text-anchor="middle" font-family="Microsoft YaHei" font-size="15" font-weight="600" fill="{C_INK}">速度优先 · 高信任区</text>

    <!-- 模式 B (推荐) -->
    <rect x="434" y="0" width="388" height="340" rx="12" fill="#F4EDE2" stroke="{C_TERRA}" stroke-width="3"/>
    <text x="462" y="46" font-family="Instrument Sans" font-size="15" letter-spacing="2" fill="{C_TERRA}">TIER 02 · CHECKPOINT ★</text>
    <text x="462" y="88" font-family="Microsoft YaHei" font-size="26" font-weight="700" fill="{C_INK}">关键节点人工确认</text>
    <text x="462" y="130" font-family="Microsoft YaHei" font-size="18" fill="{C_WALNUT_DEEP}">适用：跨系统写入与外发边界</text>
    <line x1="462" y1="154" x2="794" y2="154" stroke="{C_BRONZE}"/>
    <text x="462" y="196" font-family="Microsoft YaHei" font-size="18" fill="{C_INK}">• 自动完成检索、草拟与 Diff 对比</text>
    <text x="462" y="234" font-family="Microsoft YaHei" font-size="18" fill="{C_INK}">• 正式外发/覆盖前强制停顿确认</text>
    <rect x="462" y="272" width="186" height="38" rx="19" fill="{C_TERRA}"/>
    <text x="555" y="297" text-anchor="middle" font-family="Microsoft YaHei" font-size="15" font-weight="600" fill="{C_PAPER}">推荐主链路 · 效率×安心</text>

    <!-- 模式 C -->
    <rect x="868" y="0" width="388" height="340" rx="12" fill="{C_IVORY}" stroke="{C_STONE}" stroke-width="2"/>
    <text x="896" y="46" font-family="Instrument Sans" font-size="15" letter-spacing="2" fill="{C_SAGE_DEEP}">TIER 03 · STEP BY STEP</text>
    <text x="896" y="88" font-family="Microsoft YaHei" font-size="26" font-weight="700" fill="{C_INK}">逐步显式确认</text>
    <text x="896" y="130" font-family="Microsoft YaHei" font-size="18" fill="{C_MUTED}">适用：不可逆、大影响半径动作</text>
    <line x1="896" y1="154" x2="1228" y2="154" stroke="{C_STONE}"/>
    <text x="896" y="196" font-family="Microsoft YaHei" font-size="18" fill="{C_INK}">• 资金、权限与生产数据变更</text>
    <text x="896" y="234" font-family="Microsoft YaHei" font-size="18" fill="{C_INK}">• 每步展示输入输出与人工批准</text>
    <rect x="896" y="272" width="166" height="38" rx="19" fill="{C_SAGE_DEEP}"/>
    <text x="979" y="297" text-anchor="middle" font-family="Microsoft YaHei" font-size="15" font-weight="600" fill="{C_PAPER}">风控优先 · 零越权区</text>
  </g>

  <!-- 底部流程链图示 -->
  <rect x="72" y="644" width="{W-144}" height="292" rx="12" fill="{C_IVORY}" stroke="{C_STONE}" stroke-width="2"/>
  <text x="108" y="694" font-family="Instrument Sans, Microsoft YaHei" font-size="16" font-weight="600" letter-spacing="1.5" fill="{C_WALNUT}">EXECUTION PIPELINE · 多步执行与交接检查点</text>
  <g transform="translate(108, 738)">
    <rect x="0" y="0" width="236" height="128" rx="10" fill="{C_PAPER}" stroke="{C_STONE}" stroke-width="2"/>
    <text x="22" y="42" font-family="Instrument Sans" font-size="14" fill="{C_SAGE}">STEP 01 · AUTO</text>
    <text x="22" y="78" font-family="Microsoft YaHei" font-size="21" font-weight="700" fill="{C_INK}">读取任务上下文</text>
    <text x="22" y="108" font-family="Microsoft YaHei" font-size="15" fill="{C_MUTED}">只读检索 · 零副作用</text>
    <line x1="236" y1="64" x2="288" y2="64" stroke="{C_BRONZE}" stroke-width="3"/>

    <rect x="288" y="0" width="236" height="128" rx="10" fill="{C_PAPER}" stroke="{C_STONE}" stroke-width="2"/>
    <text x="310" y="42" font-family="Instrument Sans" font-size="14" fill="{C_SAGE}">STEP 02 · AUTO</text>
    <text x="310" y="78" font-family="Microsoft YaHei" font-size="21" font-weight="700" fill="{C_INK}">生成草稿与差异</text>
    <text x="310" y="108" font-family="Microsoft YaHei" font-size="15" fill="{C_MUTED}">输出结构化对照预览</text>
    <line x1="524" y1="64" x2="576" y2="64" stroke="{C_TERRA}" stroke-width="3" stroke-dasharray="7 5"/>

    <rect x="576" y="0" width="268" height="128" rx="10" fill="{C_INK}"/>
    <text x="600" y="42" font-family="Instrument Sans" font-size="14" fill="{C_BRONZE}">CHECKPOINT · HUMAN GATE</text>
    <text x="600" y="78" font-family="Microsoft YaHei" font-size="21" font-weight="700" fill="{C_PAPER}">人工审核与边界放行</text>
    <text x="600" y="108" font-family="Microsoft YaHei" font-size="15" fill="{C_STONE}">批准 / 修订 / 一键急停</text>
    <line x1="844" y1="64" x2="896" y2="64" stroke="{C_BRONZE}" stroke-width="3"/>

    <rect x="896" y="0" width="248" height="128" rx="10" fill="{C_PAPER}" stroke="{C_BRONZE}" stroke-width="2"/>
    <text x="918" y="42" font-family="Instrument Sans" font-size="14" fill="{C_WALNUT}">STEP 04 · COMMIT</text>
    <text x="918" y="78" font-family="Microsoft YaHei" font-size="21" font-weight="700" fill="{C_INK}">可回滚交付落盘</text>
    <text x="918" y="108" font-family="Microsoft YaHei" font-size="15" fill="{C_MUTED}">记录审计日志与快照</text>
  </g>
</svg>"""
    return save_svg("lab-board-workflow-sandbox", svg, W, H)


def make_lab_process_notes():
    W, H = 900, 1120
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
  <rect width="{W}" height="{H}" fill="{C_IVORY}"/>
  <rect x="28" y="28" width="{W-56}" height="{H-56}" fill="{C_PAPER}" stroke="{C_STONE}" stroke-width="2"/>
  <text x="68" y="96" font-family="Instrument Sans" font-size="15" letter-spacing="3" fill="{C_WALNUT}">ATELIER FIELD NOTES · 实验工坊法则</text>
  <text x="68" y="170" font-family="Instrument Serif" font-size="64" fill="{C_INK}">Build to Think.</text>
  <text x="68" y="220" font-family="Microsoft YaHei" font-size="24" font-weight="600" fill="{C_TERRA}">先用最小可运行原型验证判断</text>
  <line x1="68" y1="254" x2="{W-68}" y2="254" stroke="{C_BRONZE}" stroke-width="2"/>

  <g transform="translate(68, 304)">
    <text x="0" y="0" font-family="Instrument Serif" font-size="38" fill="{C_BRONZE}">01</text>
    <text x="66" y="0" font-family="Microsoft YaHei" font-size="24" font-weight="700" fill="{C_INK}">把抽象假设做成可点交互</text>
    <text x="66" y="38" font-family="Microsoft YaHei" font-size="18" fill="{C_MUTED}">静态文档很难暴露节奏与等待焦虑，亲手操作 30 秒往往</text>
    <text x="66" y="68" font-family="Microsoft YaHei" font-size="18" fill="{C_MUTED}">比十页评审 PPT 更快发现真问题。</text>

    <text x="0" y="156" font-family="Instrument Serif" font-size="38" fill="{C_BRONZE}">02</text>
    <text x="66" y="156" font-family="Microsoft YaHei" font-size="24" font-weight="700" fill="{C_INK}">区分确定性工程与概率模型</text>
    <text x="66" y="194" font-family="Microsoft YaHei" font-size="18" fill="{C_MUTED}">规则、权限、撤销与状态机必须确定可靠，把 AI 留给</text>
    <text x="66" y="224" font-family="Microsoft YaHei" font-size="18" fill="{C_MUTED}">真正需要语义理解与创造性生成的环节。</text>

    <text x="0" y="312" font-family="Instrument Serif" font-size="38" fill="{C_BRONZE}">03</text>
    <text x="66" y="312" font-family="Microsoft YaHei" font-size="24" font-weight="700" fill="{C_INK}">克制做减法，不堆砌功能</text>
    <text x="66" y="350" font-family="Microsoft YaHei" font-size="18" fill="{C_MUTED}">所有实验都以“是否降低认知负担”作为唯一筛选尺，</text>
    <text x="66" y="380" font-family="Microsoft YaHei" font-size="18" fill="{C_MUTED}">保留安静、可回溯的使用体验。</text>
  </g>

  <!-- 底部建筑几何图式 -->
  <g transform="translate(68, 760)">
    <rect x="0" y="0" width="764" height="236" rx="10" fill="{C_IVORY}" stroke="{C_STONE}" stroke-width="1.5"/>
    <circle cx="150" cy="118" r="68" fill="none" stroke="{C_WALNUT}" stroke-width="2"/>
    <circle cx="230" cy="118" r="68" fill="none" stroke="{C_TERRA}" stroke-width="2"/>
    <rect x="360" y="54" width="356" height="128" fill="none" stroke="{C_BRONZE}" stroke-width="2"/>
    <line x1="360" y1="118" x2="716" y2="118" stroke="{C_STONE}" stroke-width="1.5"/>
    <text x="384" y="96" font-family="Instrument Sans" font-size="15" fill="{C_INK}">HYPOTHESIS → PROTOTYPE → REAL FEEL</text>
    <text x="384" y="156" font-family="Microsoft YaHei" font-size="17" fill="{C_MUTED}">Rizet Ngan · Lab 01 / 02 / 03 持续实验</text>
  </g>
</svg>"""
    return save_svg("lab-board-process-notes", svg, W, H)


# ==================== 2. R3 NOTES（6 本封面朝外独立杂志） ====================

def make_magazine_cover(cid: str, issue_code: str, category: str, title: str, subtitle: str,
                        bg_hex: str, fg_hex: str, sub_hex: str, accent_hex: str, motif_svg: str, date_str: str):
    W, H = 900, 1240
    title_lines = title.split("\n") if "\n" in title else wrap_lines(title, 11.5)
    sub_lines = wrap_lines(subtitle, 19.5)
    t_size = 54 if len(title_lines) <= 3 else 46
    t_dy = int(t_size * 1.32)
    title_block = tspans(title_lines, 76, 290, t_dy,
                         f'font-family="Microsoft YaHei, Instrument Sans" font-size="{t_size}" font-weight="700" fill="{fg_hex}"')
    sub_y0 = 290 + len(title_lines) * t_dy + 26
    sub_block = tspans(sub_lines[:3], 76, sub_y0, 36,
                       f'font-family="Microsoft YaHei" font-size="22" fill="{sub_hex}"')

    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
  <rect width="{W}" height="{H}" fill="{bg_hex}"/>
  <!-- 书脊阴影线 -->
  <rect x="0" y="0" width="22" height="{H}" fill="rgba(0,0,0,0.12)"/>
  <line x1="24" y1="0" x2="24" y2="{H}" stroke="rgba(255,255,255,0.18)" stroke-width="1.5"/>
  <!-- 出版物精致框线 -->
  <rect x="48" y="44" width="{W-92}" height="{H-88}" fill="none" stroke="{accent_hex}" stroke-opacity="0.45" stroke-width="2"/>

  <!-- 刊头 -->
  <text x="76" y="108" font-family="Instrument Sans" font-size="18" font-weight="600" letter-spacing="3.5" fill="{accent_hex}">{html.escape(issue_code)}</text>
  <text x="{W-76}" y="108" text-anchor="end" font-family="Instrument Sans" font-size="16" letter-spacing="2" fill="{sub_hex}">{html.escape(date_str)}</text>
  <line x1="76" y1="132" x2="{W-76}" y2="132" stroke="{accent_hex}" stroke-opacity="0.6" stroke-width="1.8"/>
  <text x="76" y="182" font-family="Instrument Serif" font-size="30" font-style="italic" fill="{sub_hex}">{html.escape(category)}</text>

  <!-- 主标题与导语 -->
  {title_block}
  {sub_block}

  <!-- 下半部专属抽象出版物几何构成（绝不廉价） -->
  <g transform="translate(76, 650)">
    <rect x="0" y="0" width="748" height="430" fill="none" stroke="{accent_hex}" stroke-opacity="0.32" stroke-width="1.5"/>
    {motif_svg}
  </g>

  <!-- 刊尾 -->
  <line x1="76" y1="1126" x2="{W-76}" y2="1126" stroke="{accent_hex}" stroke-opacity="0.45" stroke-width="1.5"/>
  <text x="76" y="1166" font-family="Instrument Serif" font-size="28" fill="{fg_hex}">Rizet Ngan · Notes</text>
  <text x="{W-76}" y="1164" text-anchor="end" font-family="Instrument Sans" font-size="14" letter-spacing="2.4" fill="{sub_hex}">INDEPENDENT ISSUE</text>
</svg>"""
    return save_svg(f"mag-{cid}", svg, W, H)


def build_all_magazines():
    specs = [
        (
            "essay-chat-to-workbench", "ISSUE 01 / ESSAY", "AI Interface Paradigm",
            "从“对话框”\n到“工作台”",
            "AI 产品为什么正在离开单一聊天窗口，回到对象本身与局部协作。",
            C_PAPER, C_INK, C_MUTED, C_TERRA,
            f"""<rect x="64" y="64" width="220" height="300" rx="10" fill="{C_IVORY}" stroke="{C_MUTED}" stroke-width="2" stroke-dasharray="8 6"/>
                <rect x="96" y="110" width="156" height="28" rx="14" fill="{C_STONE}"/>
                <rect x="96" y="160" width="124" height="28" rx="14" fill="{C_STONE}"/>
                <path d="M 314 214 L 386 214" stroke="{C_TERRA}" stroke-width="3.5"/>
                <polygon points="386,204 406,214 386,224" fill="{C_TERRA}"/>
                <rect x="434" y="54" width="250" height="320" rx="10" fill="{C_IVORY}" stroke="{C_INK}" stroke-width="2.5"/>
                <rect x="458" y="82" width="202" height="118" rx="6" fill="{C_TERRA}" fill-opacity="0.16" stroke="{C_TERRA}" stroke-width="2"/>
                <rect x="458" y="220" width="92" height="126" rx="6" fill="{C_SAGE}" fill-opacity="0.28"/>
                <rect x="568" y="220" width="92" height="126" rx="6" fill="{C_BRONZE}" fill-opacity="0.32"/>""",
            "2026-11",
        ),
        (
            "essay-agent-trust", "ISSUE 02 / ESSAY", "Agent Architecture & Control",
            "Agent 产品的信任边界",
            "基于可逆性与影响半径，界定何时自动执行、何时停下来问人。",
            C_STONE, C_INK, C_WALNUT_DEEP, C_BRONZE,
            f"""<circle cx="374" cy="215" r="168" fill="none" stroke="{C_WALNUT}" stroke-width="2" stroke-dasharray="10 8"/>
                <circle cx="374" cy="215" r="114" fill="{C_PAPER}" fill-opacity="0.65" stroke="{C_BRONZE}" stroke-width="3"/>
                <circle cx="374" cy="215" r="56" fill="{C_TERRA}" fill-opacity="0.88"/>
                <line x1="140" y1="215" x2="608" y2="215" stroke="{C_INK}" stroke-opacity="0.35" stroke-width="1.5"/>
                <line x1="374" y1="32" x2="374" y2="398" stroke="{C_INK}" stroke-opacity="0.35" stroke-width="1.5"/>
                <text x="374" y="222" text-anchor="middle" font-family="Instrument Sans" font-size="16" font-weight="700" fill="{C_PAPER}">GATE</text>""",
            "2026-10",
        ),
        (
            "note-readwise-breakdown", "NOTE 03 / BREAKDOWN", "Product Teardown",
            "Readwise Reader × AI 阅读流产品拆解",
            "统一收件箱与克制 AI 能力如何平衡信息摄入与深度知识消化。",
            C_SAGE_DEEP, C_PAPER, "#D5DDD0", C_BRONZE,
            f"""<path d="M 110 72 L 638 72 L 456 218 L 456 364 L 292 364 L 292 218 Z" fill="rgba(248,246,241,0.12)" stroke="{C_PAPER}" stroke-width="2.5"/>
                <line x1="170" y1="120" x2="578" y2="120" stroke="{C_BRONZE}" stroke-width="2"/>
                <line x1="230" y1="168" x2="518" y2="168" stroke="{C_BRONZE}" stroke-width="2"/>
                <rect x="318" y="246" width="112" height="84" rx="6" fill="{C_BRONZE}"/>""",
            "2026-10",
        ),
        (
            "note-granola-review", "NOTE 04 / REVIEW", "Restrained AI Review",
            "Granola：不入侵会议室的无感 AI 笔记",
            "尊重人类亲手记下的关键词，比派机器人进会议室更有产品温度。",
            C_IVORY, C_INK, C_MUTED, C_WALNUT,
            f"""<rect x="114" y="54" width="520" height="322" rx="10" fill="{C_PAPER}" stroke="{C_WALNUT}" stroke-width="2"/>
                <line x1="164" y1="126" x2="430" y2="126" stroke="{C_INK}" stroke-width="6" stroke-linecap="round"/>
                <line x1="164" y1="176" x2="584" y2="176" stroke="{C_BRONZE}" stroke-width="3" stroke-dasharray="10 8"/>
                <line x1="164" y1="226" x2="360" y2="226" stroke="{C_INK}" stroke-width="6" stroke-linecap="round"/>
                <line x1="164" y1="276" x2="564" y2="276" stroke="{C_BRONZE}" stroke-width="3" stroke-dasharray="10 8"/>
                <line x1="164" y1="326" x2="498" y2="326" stroke="{C_SAGE}" stroke-width="3" stroke-dasharray="10 8"/>""",
            "2026-09",
        ),
        (
            "note-cursor-workflow", "NOTE 05 / BREAKDOWN", "AI IDE Interaction",
            "AI 编程工作台交互拆解",
            "Tab 预测、局部 Diff 与多步 Agent 如何按意图颗粒度清晰分工。",
            C_INK, C_PAPER, "#BEB9AF", C_BRONZE,
            f"""<rect x="64" y="64" width="186" height="302" rx="8" fill="#2C302D" stroke="{C_BRONZE}" stroke-width="2"/>
                <text x="157" y="130" text-anchor="middle" font-family="Instrument Serif" font-size="40" fill="{C_BRONZE}">Tab</text>
                <text x="157" y="182" text-anchor="middle" font-family="Microsoft YaHei" font-size="18" fill="#D4CFC5">毫秒补全</text>
                <rect x="281" y="64" width="186" height="302" rx="8" fill="#2C302D" stroke="{C_SAGE}" stroke-width="2"/>
                <text x="374" y="130" text-anchor="middle" font-family="Instrument Serif" font-size="40" fill="{C_SAGE}">Diff</text>
                <text x="374" y="182" text-anchor="middle" font-family="Microsoft YaHei" font-size="18" fill="#D4CFC5">局部精准改</text>
                <rect x="498" y="64" width="186" height="302" rx="8" fill="#3A2823" stroke="{C_TERRA}" stroke-width="2"/>
                <text x="591" y="130" text-anchor="middle" font-family="Instrument Serif" font-size="40" fill="{C_TERRA}">Agent</text>
                <text x="591" y="182" text-anchor="middle" font-family="Microsoft YaHei" font-size="18" fill="#D4CFC5">跨文件编排</text>""",
            "2026-09",
        ),
        (
            "research-vibe-coding", "NOTE 06 / RESEARCH", "PM Workflow Research",
            "Vibe Coding 重塑产品验证闭环",
            "当原型验证成本大幅下降，产品经理的核心价值如何上移。",
            C_WALNUT_DEEP, C_PAPER, "#DFD4C8", C_BRONZE,
            f"""<circle cx="218" cy="148" r="64" fill="rgba(248,246,241,0.12)" stroke="{C_PAPER}" stroke-width="2.5"/>
                <text x="218" y="156" text-anchor="middle" font-family="Microsoft YaHei" font-size="22" font-weight="700" fill="{C_PAPER}">判断</text>
                <circle cx="530" cy="148" r="64" fill="rgba(172,139,92,0.28)" stroke="{C_BRONZE}" stroke-width="2.5"/>
                <text x="530" y="156" text-anchor="middle" font-family="Microsoft YaHei" font-size="22" font-weight="700" fill="{C_PAPER}">原型</text>
                <circle cx="530" cy="308" r="64" fill="rgba(160,77,62,0.45)" stroke="{C_PAPER}" stroke-width="2.5"/>
                <text x="530" y="316" text-anchor="middle" font-family="Microsoft YaHei" font-size="22" font-weight="700" fill="{C_PAPER}">体验</text>
                <circle cx="218" cy="308" r="64" fill="rgba(132,145,118,0.35)" stroke="{C_PAPER}" stroke-width="2.5"/>
                <text x="218" y="316" text-anchor="middle" font-family="Microsoft YaHei" font-size="22" font-weight="700" fill="{C_PAPER}">迭代</text>
                <line x1="286" y1="148" x2="462" y2="148" stroke="{C_BRONZE}" stroke-width="3"/>
                <line x1="530" y1="216" x2="530" y2="240" stroke="{C_BRONZE}" stroke-width="3"/>
                <line x1="462" y1="308" x2="286" y2="308" stroke="{C_BRONZE}" stroke-width="3"/>
                <line x1="218" y1="240" x2="218" y2="216" stroke="{C_BRONZE}" stroke-width="3"/>""",
            "2026-09",
        ),
    ]
    return [make_magazine_cover(*s) for s in specs]


# ==================== 3. A3 ABOUT（人文个人品牌展室 4 张，严禁编造履历与数据） ====================

def make_about_brand_plate():
    W, H = 1080, 1420
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
  <rect width="{W}" height="{H}" fill="{C_PAPER}"/>
  <rect x="40" y="40" width="{W-80}" height="{H-80}" fill="none" stroke="{C_BRONZE}" stroke-width="2.2"/>
  <rect x="52" y="52" width="{W-104}" height="{H-104}" fill="none" stroke="{C_STONE}" stroke-width="1.5"/>

  <text x="96" y="132" font-family="Instrument Sans" font-size="18" font-weight="600" letter-spacing="4" fill="{C_TERRA}">05 / ABOUT · PERSONAL ARCHIVE</text>
  <text x="96" y="294" font-family="Instrument Serif" font-size="144" fill="{C_INK}">Rizet</text>
  <text x="96" y="418" font-family="Instrument Serif" font-size="144" fill="{C_INK}">Ngan<tspan fill="{C_TERRA}">.</tspan></text>

  <text x="96" y="492" font-family="Instrument Sans" font-size="24" font-weight="600" letter-spacing="3" fill="{C_WALNUT}">AI PRODUCT MANAGER · AI 产品经理</text>
  <line x1="96" y1="534" x2="{W-96}" y2="534" stroke="{C_BRONZE}" stroke-width="2"/>

  <text x="96" y="622" font-family="Microsoft YaHei" font-size="46" font-weight="700" fill="{C_INK}">把想法，做成产品。</text>
  <text x="96" y="684" font-family="Microsoft YaHei" font-size="24" fill="{C_MUTED}">在真实商业现场与独立动手制造之间保持双线并行——</text>
  <text x="96" y="726" font-family="Microsoft YaHei" font-size="24" fill="{C_MUTED}">用清晰的产品判断定义值得做的事，再亲手做成可体验的产品。</text>

  <!-- 建筑拱廊线性纹样 -->
  <g transform="translate(96, 804)">
    <rect x="0" y="0" width="888" height="390" fill="{C_IVORY}" stroke="{C_STONE}" stroke-width="1.8"/>
    <path d="M 110 340 L 110 170 A 110 110 0 0 1 330 170 L 330 340" fill="none" stroke="{C_WALNUT}" stroke-width="2.5"/>
    <path d="M 334 340 L 334 170 A 110 110 0 0 1 554 170 L 554 340" fill="{C_TERRA}" fill-opacity="0.12" stroke="{C_TERRA}" stroke-width="2.5"/>
    <path d="M 558 340 L 558 170 A 110 110 0 0 1 778 170 L 778 340" fill="none" stroke="{C_SAGE}" stroke-width="2.5"/>
    <line x1="60" y1="340" x2="828" y2="340" stroke="{C_BRONZE}" stroke-width="2"/>
  </g>

  <!-- 七色建筑令牌 -->
  <g transform="translate(96, 1244)">
    <rect x="0" y="0" width="54" height="32" fill="{C_IVORY}" stroke="{C_STONE}"/>
    <rect x="64" y="0" width="54" height="32" fill="{C_STONE}"/>
    <rect x="128" y="0" width="54" height="32" fill="{C_WALNUT}"/>
    <rect x="192" y="0" width="54" height="32" fill="{C_SAGE}"/>
    <rect x="256" y="0" width="54" height="32" fill="{C_INK}"/>
    <rect x="320" y="0" width="54" height="32" fill="{C_TERRA}"/>
    <rect x="384" y="0" width="54" height="32" fill="{C_BRONZE}"/>
    <text x="888" y="23" text-anchor="end" font-family="Instrument Sans" font-size="16" letter-spacing="2" fill="{C_MUTED}">THE ILLUSTRATED DESIGN HOUSE</text>
  </g>
</svg>"""
    return save_svg("about-brand-plate", svg, W, H)


def make_about_timeline_plate():
    W, H = 1080, 1360
    # 100% 源自 content.js 真实经历，绝不虚构具体年份或指标！
    stages = [
        ("STAGE 01", "真实商业内容与综合业务现场", "在省广集团、广东新华集团、希扬集团等机构积累一线商业内容与综合业务实践，对组织沟通成本与业务闭环保持敬畏。"),
        ("STAGE 02", "跨部门产品推进与团队交付管理", "深入业务、设计、研发四方协作边界，以里程碑门禁、取舍记录与风控清单保障真实团队交付节奏。"),
        ("STAGE 03", "AI 应用产品范式持续研究", "系统拆解 Readwise Reader、Granola、AI IDE 等标杆产品，沉淀面向工作台范式与 Agent 信任边界的深度笔记。"),
        ("STAGE 04", "独立制造与原型验证双线并行", "亲手打磨 Actape、Snug for Windows 与 Lab 三个可交互 AI 原型，贯通“判断 → 原型 → 真实体验 → 迭代”闭环。"),
    ]
    blocks = []
    y = 264
    for idx, (tag, head, desc) in enumerate(stages):
        dlines = wrap_lines(desc, 27)
        d_svg = tspans(dlines, 168, y + 72, 34, f'font-family="Microsoft YaHei" font-size="21" fill="{C_MUTED}"')
        blocks.append(f"""
        <circle cx="118" cy="{y+16}" r="12" fill="{C_TERRA if idx == 3 else C_BRONZE}"/>
        <text x="168" y="{y+2}" font-family="Instrument Sans" font-size="15" font-weight="600" letter-spacing="2.4" fill="{C_TERRA}">{tag}</text>
        <text x="168" y="{y+38}" font-family="Microsoft YaHei" font-size="28" font-weight="700" fill="{C_INK}">{html.escape(head)}</text>
        {d_svg}
        """)
        y += 248

    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
  <rect width="{W}" height="{H}" fill="{C_PAPER}"/>
  <rect x="38" y="38" width="{W-76}" height="{H-76}" fill="none" stroke="{C_STONE}" stroke-width="2"/>
  <text x="86" y="106" font-family="Instrument Sans" font-size="16" letter-spacing="3" fill="{C_BRONZE}">EXPERIENCE &amp; PRACTICE · 实践脉络</text>
  <text x="86" y="176" font-family="Microsoft YaHei" font-size="44" font-weight="700" fill="{C_INK}">职业经历与成长节点</text>
  <line x1="86" y1="210" x2="{W-86}" y2="210" stroke="{C_BRONZE}" stroke-width="2"/>
  <line x1="118" y1="280" x2="118" y2="1040" stroke="{C_STONE}" stroke-width="3"/>
  {''.join(blocks)}
  <line x1="86" y1="1238" x2="{W-86}" y2="1238" stroke="{C_STONE}" stroke-width="1.5"/>
  <text x="86" y="1280" font-family="Microsoft YaHei" font-size="18" fill="{C_WALNUT}">所有经历与项目均来自真实业务现场与开源代码库</text>
</svg>"""
    return save_svg("about-timeline-plate", svg, W, H)


def make_about_craft_plate():
    W, H = 1080, 1360
    dims = [
        ("01", "产品判断与场景拆解", "从综合交付成本与真实痛点识别值得做的 AI 机会，果断做减法。"),
        ("02", "技术路线与交互设计", "平衡确定性工程与生成式模型分工，设计对象优先的工作台体验。"),
        ("03", "动手原型验证", "结合 Vibe Coding 亲手用可运行原型验证交互节奏与核心假设。"),
        ("04", "跨团队协作与交付管理", "拉齐业务、设计、研发四方边界，建立里程碑门禁与风控清单。"),
    ]
    cards = []
    for i, (num, title, body) in enumerate(dims):
        y = 260 + i * 238
        blines = wrap_lines(body, 25)
        b_svg = tspans(blines, 198, y + 92, 34, f'font-family="Microsoft YaHei" font-size="21" fill="{C_MUTED}"')
        cards.append(f"""
        <rect x="86" y="{y}" width="{W-172}" height="202" rx="10" fill="{C_IVORY}" stroke="{C_STONE}" stroke-width="2"/>
        <text x="122" y="{y+78}" font-family="Instrument Serif" font-size="56" fill="{C_BRONZE}">{num}</text>
        <text x="198" y="{y+52}" font-family="Microsoft YaHei" font-size="28" font-weight="700" fill="{C_INK}">{html.escape(title)}</text>
        {b_svg}
        """)

    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
  <rect width="{W}" height="{H}" fill="{C_PAPER}"/>
  <rect x="38" y="38" width="{W-76}" height="{H-76}" fill="none" stroke="{C_STONE}" stroke-width="2"/>
  <text x="86" y="106" font-family="Instrument Sans" font-size="16" letter-spacing="3" fill="{C_TERRA}">CRAFT &amp; JUDGMENT · 核心能力</text>
  <text x="86" y="176" font-family="Microsoft YaHei" font-size="44" font-weight="700" fill="{C_INK}">四维专业判断与工作方式</text>
  <line x1="86" y1="210" x2="{W-86}" y2="210" stroke="{C_BRONZE}" stroke-width="2"/>
  {''.join(cards)}
  <text x="86" y="1282" font-family="Instrument Serif" font-size="26" font-style="italic" fill="{C_WALNUT}">Restraint, Clarity, and Verifiable Execution.</text>
</svg>"""
    return save_svg("about-craft-plate", svg, W, H)


def make_about_contact_letter():
    W, H = 1100, 820
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
  <rect width="{W}" height="{H}" fill="{C_PAPER}"/>
  <rect x="34" y="34" width="{W-68}" height="{H-68}" fill="none" stroke="{C_BRONZE}" stroke-width="2.5"/>
  <text x="84" y="116" font-family="Instrument Sans" font-size="18" font-weight="600" letter-spacing="3.5" fill="{C_BRONZE}">CORRESPONDENCE · 联系信纸</text>
  <text x="84" y="198" font-family="Instrument Serif" font-size="72" fill="{C_INK}">Write to Rizet Ngan</text>
  <line x1="84" y1="234" x2="{W-84}" y2="234" stroke="{C_BRONZE}" stroke-width="2"/>

  <text x="84" y="308" font-family="Microsoft YaHei" font-size="25" fill="{C_MUTED}">欢迎就 AI 产品实践、工作流设计、独立工具共创或合作机会来信交流。</text>

  <rect x="84" y="366" width="932" height="116" rx="10" fill="{C_IVORY}" stroke="{C_BRONZE}" stroke-width="2"/>
  <text x="122" y="410" font-family="Instrument Sans" font-size="15" letter-spacing="2.4" fill="{C_TERRA}">DIRECT EMAIL · 点击展品可一键复制</text>
  <text x="122" y="458" font-family="Instrument Serif" font-size="44" fill="{C_INK}">hello@rizetngan.com</text>

  <rect x="84" y="514" width="448" height="118" rx="10" fill="{C_IVORY}" stroke="{C_STONE}" stroke-width="2"/>
  <text x="116" y="556" font-family="Instrument Sans" font-size="14" letter-spacing="2" fill="{C_WALNUT}">GITHUB PROFILE</text>
  <text x="116" y="602" font-family="Instrument Sans" font-size="26" font-weight="600" fill="{C_INK}">github.com/rizetngan</text>

  <rect x="568" y="514" width="448" height="118" rx="10" fill="{C_IVORY}" stroke="{C_STONE}" stroke-width="2"/>
  <text x="600" y="556" font-family="Instrument Sans" font-size="14" letter-spacing="2" fill="{C_WALNUT}">PUBLIC REPOSITORIES</text>
  <text x="600" y="602" font-family="Instrument Sans" font-size="24" font-weight="600" fill="{C_INK}">Actape · Snug for Windows</text>

  <text x="84" y="728" font-family="Instrument Serif" font-size="28" font-style="italic" fill="{C_WALNUT}">Rizet Ngan — AI Product Manager</text>
</svg>"""
    return save_svg("about-contact-letter", svg, W, H)


# ==================== 4. WORK 方案 A（产品制作过程与项目档案室 3 块过程展板） ====================

def make_work_archive_plate(name: str, num: str, title: str, subtitle: str, judgment: str,
                            cuts: list, screenshot_path: Path | None, accent_hex: str):
    W, H = 1120, 1440
    j_lines = wrap_lines(judgment, 28)
    j_svg = tspans(j_lines, 108, 412, 34, f'font-family="Microsoft YaHei" font-size="22" font-weight="600" fill="{C_INK}"')

    if screenshot_path and screenshot_path.exists():
        uri = img_data_uri(screenshot_path)
        media_svg = f"""
        <rect x="84" y="540" width="952" height="444" rx="12" fill="{C_IVORY}" stroke="{C_STONE}" stroke-width="2"/>
        <image href="{uri}" x="108" y="562" width="904" height="400" preserveAspectRatio="xMidYMid meet"/>
        """
    else:
        media_svg = f"""
        <rect x="84" y="540" width="952" height="444" rx="12" fill="{C_IVORY}" stroke="{C_STONE}" stroke-width="2"/>
        <text x="122" y="600" font-family="Instrument Sans" font-size="15" letter-spacing="2.4" fill="{accent_hex}">DELIVERY ARCHITECTURE · 真实商业交付四段机制</text>
        <rect x="122" y="634" width="420" height="140" rx="8" fill="{C_PAPER}" stroke="{C_STONE}" stroke-width="1.8"/>
        <text x="148" y="680" font-family="Microsoft YaHei" font-size="22" font-weight="700" fill="{C_INK}">01 场景准入与成本评估</text>
        <text x="148" y="724" font-family="Microsoft YaHei" font-size="17" fill="{C_MUTED}">用综合交付成本过滤伪需求与演示型场景</text>

        <rect x="578" y="634" width="420" height="140" rx="8" fill="{C_PAPER}" stroke="{C_STONE}" stroke-width="1.8"/>
        <text x="604" y="680" font-family="Microsoft YaHei" font-size="22" font-weight="700" fill="{C_INK}">02 确定性骨架 × 模型能力</text>
        <text x="604" y="724" font-family="Microsoft YaHei" font-size="17" fill="{C_MUTED}">输入校验、状态流转与回退保持工程确定性</text>

        <rect x="122" y="804" width="420" height="140" rx="8" fill="{C_PAPER}" stroke="{C_STONE}" stroke-width="1.8"/>
        <text x="148" y="850" font-family="Microsoft YaHei" font-size="22" font-weight="700" fill="{C_INK}">03 跨部门协同与验收门禁</text>
        <text x="148" y="894" font-family="Microsoft YaHei" font-size="17" fill="{C_MUTED}">沉淀团队共享评测集与可复核交付物标准</text>

        <rect x="578" y="804" width="420" height="140" rx="8" fill="{C_PAPER}" stroke="{accent_hex}" stroke-width="2"/>
        <text x="604" y="850" font-family="Microsoft YaHei" font-size="22" font-weight="700" fill="{C_INK}">04 风险边界与人工兜底</text>
        <text x="604" y="894" font-family="Microsoft YaHei" font-size="17" fill="{C_MUTED}">针对省广 / 广东新华 / 希扬真实业务实践</text>
        """

    cut_blocks = []
    for idx, (k_txt, v_txt) in enumerate(cuts):
        cy = 1044 + idx * 102
        cut_blocks.append(f"""
        <rect x="84" y="{cy}" width="952" height="84" rx="8" fill="{C_IVORY}" stroke="{C_STONE}" stroke-width="1.5"/>
        <rect x="84" y="{cy}" width="8" height="84" rx="4" fill="{accent_hex}"/>
        <text x="116" y="{cy+36}" font-family="Microsoft YaHei" font-size="19" font-weight="700" fill="{C_INK}">{html.escape(k_txt)}</text>
        <text x="116" y="{cy+66}" font-family="Microsoft YaHei" font-size="17" fill="{C_MUTED}">{html.escape(v_txt)}</text>
        """)

    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
  <rect width="{W}" height="{H}" fill="{C_PAPER}"/>
  <rect x="36" y="36" width="{W-72}" height="{H-72}" fill="none" stroke="{C_STONE}" stroke-width="2"/>
  <text x="84" y="102" font-family="Instrument Sans" font-size="16" font-weight="600" letter-spacing="3" fill="{accent_hex}">WORK ARCHIVE {num} · PROCESS &amp; SUBTRACTION</text>
  <text x="84" y="192" font-family="Instrument Serif, Microsoft YaHei" font-size="76" font-weight="700" fill="{C_INK}">{html.escape(title)}</text>
  <text x="84" y="248" font-family="Microsoft YaHei" font-size="24" fill="{C_MUTED}">{html.escape(subtitle)}</text>
  <line x1="84" y1="286" x2="{W-84}" y2="286" stroke="{C_BRONZE}" stroke-width="2"/>

  <rect x="84" y="324" width="952" height="184" rx="10" fill="#F4EDE2" stroke="{C_BRONZE}" stroke-width="1.8"/>
  <text x="108" y="364" font-family="Instrument Sans" font-size="14" font-weight="600" letter-spacing="2.2" fill="{C_TERRA}">KEY JUDGMENT · 关键交互减法判断</text>
  {j_svg}

  {media_svg}

  <text x="84" y="1024" font-family="Instrument Sans" font-size="15" font-weight="600" letter-spacing="2.4" fill="{C_WALNUT}">DECISION LOG · 制作过程与舍弃记录</text>
  {''.join(cut_blocks)}

  <text x="84" y="1386" font-family="Instrument Sans" font-size="15" letter-spacing="2" fill="{C_MUTED}">RIZET NGAN · WORK PROCESS ARCHIVE (CANONICAL SHARED WITH GARDEN)</text>
</svg>"""
    return save_svg(name, svg, W, H)


def main():
    jobs = [
        # S3 Lab
        make_lab_guided_reading(),
        make_lab_expression_mirror(),
        make_lab_workflow_sandbox(),
        make_lab_process_notes(),
        # R3 Notes (6 本独立杂志)
        *build_all_magazines(),
        # A3 About (4 张)
        make_about_brand_plate(),
        make_about_timeline_plate(),
        make_about_craft_plate(),
        make_about_contact_letter(),
        # Work 方案 A (3 张过程档案)
        make_work_archive_plate(
            "work-archive-actape", "01 / 03", "Actape",
            "桌面自动化工作流 · 交互减法与架构演进档案",
            "放弃复杂节点连线画布与云端强绑账号，收敛为“线性步骤列表 + 单步可控抽屉 + F6/F7 全局急停”，优先保证 60 秒跑通首个宏。",
            [
                ("舍弃节点画布 → 线性步骤列表", "降低非研发用户首次理解门槛，动作顺序与等待耗时一目了然。"),
                ("安全边界前置 → F6/F7 全局热键急停", "解决旧式按键录制器执行黑箱、不敢交托真实工作的核心焦虑。"),
                ("本地静默常驻 → 四层清晰客户端架构", "托盘轻量运行、本地持久化配置，不打扰主桌面专注节奏。"),
            ],
            ROOT / "assets" / "actape-windows-preview.png", C_TERRA,
        ),
        make_work_archive_plate(
            "work-archive-snug", "02 / 03", "Snug for Windows",
            "个人应用运行态收纳伴侣 · 界面克制与秩序演进档案",
            "不做重型任务管理器或花哨桌面悬浮球，聚焦高频多任务下的安静窗口感知与极简运行态列表秩序。",
            [
                ("舍弃性能监控仪表盘 → 安静运行态列表", "把 CPU/内存曲线噪点移出主视野，仅呈现真正需要切换的应用态。"),
                ("视觉克制 → 低噪暖色与清晰留白", "作为长期停留在桌面的伴侣工具，必须像桌面静物一样不抢注意力。"),
                ("原生顺手 → 面向 Windows 高频切换打磨", "围绕多窗口唤起、折叠与收纳路径做毫秒级减法。"),
            ],
            ROOT / "assets" / "snug-phone-running.png", C_SAGE_DEEP,
        ),
        make_work_archive_plate(
            "work-archive-workflow", "03 / 03", "AI 工作流交付方法论",
            "多行业商业实践 · 从场景评估到跨部门风控交付档案",
            "面向真实业务而非演示概念：先算综合交付成本与返工代价，再用确定性流程承接模型能力与团队共享验收标准。",
            [
                ("反演示主义 → 综合交付成本过滤", "单点生成变快若带来更高核查与返工成本，即判定为伪提效。"),
                ("个人技巧 → 团队可评审的共享产线", "沉淀模板契约、评测样例与回退规则，打破单人效率孤岛。"),
                ("真实商业沉淀 → 多机构跨部门实践", "整合省广集团、广东新华集团、希扬集团一线协作与风控经验。"),
            ],
            None, C_BRONZE,
        ),
    ]

    with ThreadPoolExecutor(max_workers=4) as ex:
        futs = [ex.submit(render_svg_to_png, sp, pp, w, h) for (_, sp, pp, w, h) in jobs]
        for (name, _, pp, _, _), fut in zip(jobs, futs):
            fut.result()
            print(f"GRAPHIC_OK: {name}.png ({pp.stat().st_size // 1024}KB)", flush=True)
    print(f"ALL_V24_ROOM_GRAPHICS_DONE: {len(jobs)} assets", flush=True)


if __name__ == "__main__":
    main()
