# Rizet Ngan · Spatial Experience 3.3.3 体验封版精修与防回归锁规范

- **项目路径**：`E:\个人网站\rizet-house-v26`
- **工作分支**：`feat/spatial-experience-3.3`（起点 `498f544`；本轮继续在 3.3 分支完成本地提交，**绝不 push、绝不合并 `master`**）
- **本轮已预置并目视验收的新资产（请直接调用，不要覆盖）**：
  - `assets/avatar-v33/host-v33-blink.png`（已用用户新闭眼原图亚像素精抠对齐，透明区 RGB=0，5.7 KB）
  - `assets/rooms-v33/about-portrait-v33.png`（已由用户本人最贴近的个人肖像精裁去旧字，供个人档案阅读器与封面统一使用）

---

## 一、硬性保护红线与文件修改白名单（防回归铁律！）

### 文件修改白名单（严禁顺手重构无关文件！）
- **允许修改**：`app.js`、`content.js`、`hero-collage.js`、`style.css`、`index.html`、`sound-foley.js`（新建轻音效模块）、`scripts/qa_v33_full.py`、`scripts/qa_regression_lock.py`（新建核心回归锁套件）、`docs/design-v33/QA-REPORT-3.3.md`、`docs/design-v33/RELEASE-NOTES-3.3.md`（以及若需微调 About 3 块 3D 展板棉纸底色：`assets/rooms-v28/about-*.png` 不可改，必须另存 `assets/rooms-v33/` 并更新 `scenes/about/about-v33.glb`）。
- **严禁触碰**：
  - 所有 **2.4–3.2** 历史 `.blend` / `.glb` / 参考资产；
  - 已验收通过的 `overview-stage-v33.glb`、`entrance_doors_v33.glb`、`loop_door_v33.glb`、`courtyard-v33.glb`、`floor-v33.glb`、`explore.js` 跳窗碰撞逻辑、`leaveRoom` 单段平滑曲线、四室命名体系；
  - 首屏冷启动传输继续守住 **`≤ 45 MB`**，四视口稳定接近 **60 FPS**、`0 Console Error / 0 Runtime Exception / 0 404`。

---

## 二、7 项核心精修规范

### F1 · 【P0 致命 Bug 根治】Explore 自由探索模式点击展品 / 按钮 / 抽屉打不开阅读器
- **实锤根因**：
  1. `app.js` `syncExploreUI()` 在 Explore 走进命名房间时写入了缺少 `position` 和 `target` 的对象：`room = { station: st, z: nearestWorldZ(...) }`（且走出房间回长廊时未重置 `room = null`）；
  2. 随后点击任意 3D 展品、悬停卡按钮、或本室抽屉菜单项调用 `openReader()` → `captureSpaceSnapshot()` 时，`room.position.clone()` 抛出 `TypeError: Cannot read properties of undefined (reading 'clone')`，导致全部阅读器入口无反应。
- **根治要求**：
  1. 修复 `captureSpaceSnapshot()` 与 `restoreSpaceSnapshot()`：对 `room.position` / `room.target` 全部做安全判空兜底（缺失时回退 `pos.clone()` / `look.clone()`）；
  2. 修复 `syncExploreUI()`：Explore 进房时构造完整的 `room` 对象（含安全 `position` / `target` / `fov`），走出房间回到长廊时置回 `room = null`；
  3. 确保无论在 **Guided 导览模式** 还是 **Explore 自由探索模式**（含锁定准星点击、解锁鼠标点击、悬停卡点击、本室抽屉菜单点击），所有 4 个房间的全部展品与个人档案均 100% 可正常打开阅读器、加载正文无报错、关闭后精准恢复原位。

---

### F2 · 长廊半开门在「身位与门平行时」利落合拢（参考 ITom）
- **改动文件**：`app.js`（`updateDoors`）
- **具体要求**：
  - 将长廊房门外展闭合前沿从 `smoothstep(-0.20, 1.05, ahead)` 提前至 **`smoothstep(0.45, 1.85, ahead)`**（在距门中心 `1.85m` 开始随前进温柔回关，至 `0.45m` 即身位快与门平行时目标角归零），关门阻尼略加快至 `dampSpeed = 9.0`；
  - 保证人走到与门平行时门已稳稳合严，眼角余光利落无残留；Explore 模式下仅在主动朝门洞靠近入室时推开，路过擦身同样在平行前合拢。

---

### F3 · 长廊房门卡片显影节奏：「快靠近近侧门框时独立 0.50s 水彩显影」（双模式一致）
- **改动文件**：`app.js`（`DOOR_CARD_*` 与 `updateDoors`）
- **具体要求**：
  - **Guided 导览模式**：将触发点收束到 **`ahead = 4.8m`**（人刚走到近侧门框前约 3.8m、门扇刚开始外展、整扇门正好占据最佳黄金视野时）；**一经触发立即启动独立 `0.50s` 时间动画一气呵成演完手工棉纸水彩笔触显影**（不再死绑距离导致卡在半显状态，也不在远处 9m 悄悄跑完），显完后立即进入暖金铜边慢呼吸；走到 `ahead <= 0.45m` 随门合拢同步柔和淡隐（`0.28s`）；
  - **Explore 自由探索模式**：取消单向 `ahead` 限制，改用**真实 3D 距离 `distToDoor <= 5.2m` + 镜头视线朝向该门（`dot(camForward, toDoorDir) > 0.35`）**触发相同的 `0.50s` 独立水彩显影与慢呼吸，走远至 `> 6.2m` 或转身离开即柔和收起；
  - 保持门卡在中上部平视留白区（`y ≈ 1.49m`）、室内 0 卡片、停驻原地无缝交接决策卡。

---

### F4 · 迎宾人物自然眨眼升级（接入已精抠 `host-v33-blink.png`）
- **改动文件**：`hero-collage.js`
- **具体要求**：
  - 现有 `assets/avatar-v33/host-v33-blink.png` 已替换为全新亚像素精抠的自然闭眼图层；
  - 将 `hero-collage.js` 中生硬的 `eye = t >= this.nextBlink ? 1 : 0` 升级为平滑自然眨眼包络（总时长约 `160ms`：前 `65ms` 快速平滑合眼、中段 `30ms` 轻停、后 `65ms` 柔和睁眼），彻底消除假贴片跳变感。

---

### F5 · `关于我` 头像统一为本人贴近肖像 + About 抽屉与展板全面对齐手工棉纸质感
- **改动文件**：`app.js`、`content.js`、`style.css`（及可选新建 `scenes/about/about-v33.glb`）
- **具体要求**：
  1. **个人档案头像统一（彻底消除三代旧头像打架/残留）**：
     - 将 `app.js`（`about` 阅读器正文封面，原 `assets/rooms-v28/about-portrait-hero.png`）与 `content.js`（`about-me` 的 `cover`，原 `assets/rooms-v29/about-3d-portrait-hero.png`）**全部统一指向已预置裁切干净的 `assets/rooms-v33/about-portrait-v33.png`**；
     - 核查阅读器 DOM 与 About 房间 3D 挂画，确保无任何重叠旧图层，且 `naturalWidth > 0`。
  2. **About 抽屉与悬停贴纸全面对齐阅读器手工棉纸质感**：
     - 在 `style.css` 中将 About 抽屉内的 `.rd-about-hero` 与 `.rd-about-sec`（01–04 卡片）以及物件悬停贴纸卡 `.object-preview` 去掉纯白硬圆角 SaaS 卡片底，统一改为与季刊阅读器/其他抽屉完全一致的**暖手工棉纸底纹 / 透明纸底 + 暖棕细分割线 + 柔和浅米茶色悬停底衬**；
     - 同步检查 About 房间内 3 块 3D 展板（职业经历、核心能力、桌面联系卡）材质：若为偏冷硬白底，为其应用柔和暖象牙手工棉纸底色基调（如另建 `about-v33.glb` 不改 `about-v30.glb`），与阅读器质感 100% 统一。

---

### F6 · ITom 式克制纸张与空间微音效系统（原生 Web Audio API，零额外音频包体）
- **改动文件**：新建 `sound-foley.js`、`index.html`、`style.css`、`app.js`
- **具体要求**：
  1. 使用浏览器原生 **Web Audio API 程序化合成**（零 MP3/WAV 外链、0 MB 体积增长、首次用户点击/滚轮/按键交互后静默解锁 `AudioContext`，绝不触发浏览器自动播放警告）；
  2. 在右上顶栏新增一枚极克制的**声音开关小按钮**（暖象牙微胶囊样式与现有顶栏完全融合，支持一键静音/开启并持久化至 `localStorage`，`prefers-reduced-motion` 不影响主动开关）；
  3. 仅在以下 **6 个核心触点** 触发极温柔低音量音效（约 `-16dB ~ -14dB`，带防抖冷却，绝不吵闹连响）：
     - 预加载撕纸展开 & Spaces 撕纸地图打开：清脆温柔的**手工棉纸轻撕声**；
     - 长廊房门卡片开始水彩显影：极轻柔的**纸面刷开沙沙声**（每扇门独立冷却）；
     - 推开南大门 / 房门推开进室 / 穿过 `∞` 循环门：低沉温润的**胡桃木门轻启声**；
     - 鼠标悬浮房间内可阅读展品（画框、桌面手稿、斜阅读台卡片）：~40ms 极轻的**指尖轻拂纸卡声**；
     - 打开季刊阅读器 / 打开本室手账抽屉 / 阅读器上下翻篇：自然的**棉纸翻页声**；
     - Overview 点击 01–04 建筑档案标签：轻脆的**索引卡轻点声**。

---

### F7 · 固化只增不减的《全站核心功能回归锁套件》（`scripts/qa_regression_lock.py`）
- **核心目标**：从本轮起用工程门禁彻底锁死“改新坏旧”问题。
- **必须覆盖且强制全绿的 8 组不变量断言**：
  1. **零错误底线**：全程 `Console Error === 0`、`Uncaught PageError === 0`、`HTTP 404 === 0`；
  2. **首屏与性能底线**：冷启动传输 `≤ 45 MB`，Chrome 1440×900 关键场景 `~60 FPS`；
  3. **Overview + 命名统一**：01–04 标签文字为 `LAB & WORKS / THINKING / RESEARCH / ABOUT`，无旧名 `Writing / Notes` 残留；
  4. **南大门 + 玄关迎宾**：推门入廊流畅，人物画布无白框，双图层围巾裤线 0 畸变，眨眼包络正常；
  5. **长廊门与卡片节奏**：`ahead = 4.8m` 触发显影且 0.55s 内显全；`ahead = 0`（身位平行）时门角已闭合 `< 3°`；房间内侧门 0 卡片；`∞` 循环门自动开启与穿越；
  6. **Guided 模式 4 室全链路**：依次进入 Lab / Thinking / Research / About → 点击展品打开阅读器 → 验证 `#readerOverlay` 可见 + 封面图 `naturalWidth > 0`（About 必须加载 `about-portrait-v33.png`）→ 关闭恢复原位 → 末站防误触生效；
  7. **Explore 模式 4 室跨模式全链路（本次 P0 回归核心！）**：在 Explore 模式下走入（或跳窗跃入）全部 4 个房间 → **实测直接点击 3D 展品、点击悬停卡按钮、点击右上角「本室全部内容」抽屉内条目 → 全部强制断言 `#readerOverlay` 成功打开、无 `TypeError`、关闭后精确返回原位不卡死**；
  8. **音效与静音开关**：顶栏声音开关可切换静音/开启状态，Web Audio 解锁无任何控制台报错。

---

## 三、交付与验收标准

1. 将 `index.html` 静态资源版本号统一刷新至 `?v=333`（新增 `sound-foley.js?v=333`）；
2. 运行 **`scripts/qa_regression_lock.py`** 全部 8 组回归锁绿灯通过，并运行 `scripts/qa_v33_full.py` 完成四视口回归（Chrome `1920/1440/1280` + Edge `1440`）；
3. 核验 `git diff --name-status 303c389..HEAD`：确认 2.4–3.2 历史 `.blend`/`.glb` 修改数为 **0**，且变更严格落在白名单内；
4. 逐张审看关键实拍（About 抽屉去白框棉纸化、About 阅读器新个人头像 `about-portrait-v33.png`、Explore 进房打开阅读器实拍、长廊 `4.8m` 显影与平行关门、玄关自然闭眼、顶栏声音按钮）；
5. 更新 `docs/design-v33/QA-REPORT-3.3.md` 与 `docs/design-v33/RELEASE-NOTES-3.3.md`，在 `feat/spatial-experience-3.3` 完成单次干净本地提交并汇报（绝不 push、绝不合并 `master`）。
