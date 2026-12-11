---
name: holo-booster-pack
description: 制作任意 IP（宝可梦、游戏王、数码宝贝、海贼王、动漫角色或原创 TCG）的交互式「2.5D 镭射拆包卡册」网页：包含 2K 五层拆分（每卡仅 3 次 gemini-nano-banana-3 + 本地 0 API 轮廓/头像后处理）、单共享 WebGL1 HDR 2.5D 破框与五彩星芒引擎、真实金属箔 32 齿锯齿撕包与正面 3D 竖立层叠卡组、60fps 显存瘦身与 Web Audio 纯合成实体音效、WebP 极速压缩与 GitHub Pages 一键发布。当用户要求制作「2.5D 镭射拆包卡册」「交互式抽卡/撕包网页」「多卡补充包闪卡展示页」「全息闪卡 WebGL 专题页」或将新 IP 迁移到本套拆包架构时触发。
---

# 2.5D 镭射拆包卡册标准工作流（Holo Booster Pack）

本 Skill 沉淀自 `v1.0.0` ~ `v5.3.3` 的全链路实战架构，是一套**零前端构建工具、零外部音频资源、适用于任意卡牌 / 动漫 IP** 的交互式 2.5D 镭射拆包网页端到端生产规范。

> 实施前与交付前，请务必对照 [architecture-checklist.md](references/architecture-checklist.md) 逐项核验架构红线、10 大避坑清单与 Gemini API 成本账单。

---

## 0. 核心守则与目标目录结构

### 核心守则
1. **严格控本**：单张卡最多调用 **3 次** `gemini-nano-banana-3`（`monster.png`、`background.jpg`、`ui.png`）；轮廓浮雕层 `structure.png` 与独立小头像 `avatar.png` 全部通过本地纯 Python + Pillow **0 API** 产出。
2. **单引擎架构**：全页严格仅创建 **1 个 WebGL1 Context**，通过多卡纹理缓存（`texCache`）实现 O(1) 切卡，杜绝多 Canvas 上下文耗尽与显存爆炸。
3. **母带与发布分离**：开发目录保留无损 2K PNG/JPG 母带；外网发布目录 `dist/<repo-name>/` 统一批量转为高画质 WebP（体积缩减 ~88%+），互不污染。
4. **本地联调安全红线**：WebGL 纹理受同源策略限制，禁止双击 `index.html` 直接打开；**⚠️ 严禁在仓库根目录直接运行 `python3 -m http.server`**（那会把 `.env`、密钥或本地配置脚本直接暴露出去！）。必须仅开放独立查看器与卡牌产物目录（使用专用白名单 `serve.py` 或严格限定 `--bind 127.0.0.1 --directory <pack-dir>`）：
   ```bash
   python3 -m http.server 8797 --bind 127.0.0.1 --directory <pack-dir>
   ```
5. **公开推送安全红线**：推送至 GitHub / 静态托管前，必须以独立发布目录（`dist/<repo-name>/`）全新初始化提交，并强制执行敏感信息扫描（`AIza|API_KEY|gho_|ghp_|sk-|secret|password|keychain|\.env` 与本机绝对路径），确认 **0 泄露**后方可推送。

### 标准目录结构（跨 IP 通用模板）

```text
<pack-dir>/
├── index.html                  # 主页面（卡包 DOM + 单共享 WebGL1 2.5D 渲染引擎 + 交互编排）
├── README.md                   # 项目说明、快捷键与资产清单
├── css/
│   └── pack-realism.css        # 真实金属箔卡包 3D 质感 + 顶部 3D 竖立层叠卡组布局
├── js/
│   ├── star-sparkle.js         # 独立 3 层五彩棱镜星芒 GLSL ES 1.00 模块
│   ├── card-sfx.js             # 纯 Web Audio API 7 类实体音效合成器
│   └── tex-optimizer.js        # 1280px 离屏显存缩放 + rAF 错峰纹理上传调度器
├── assets/
│   ├── pack-cover.jpg          # 卡包封面（1664×2496, 2:3）
│   └── brand-avatar.png        # 顶栏品牌图标与 Favicon（可选）
└── cards/
    └── <card-id>/              # 每卡一套像素对齐的 5 层 2K 资产（1664×2496）
        ├── source.png          # 原始参考卡图（仅归档/缩略兜底，不参与 WebGL 主渲染）
        ├── background.jpg      # Layer 1: 补全后的纯净背景（RGB）
        ├── monster.png         # Layer 2: 透明底角色主体（RGBA）
        ├── ui.png              # Layer 3: 透明画窗的卡框/文字/徽章层（RGBA）
        ├── avatar.png          # Layer 4: 左下角（或角落）独立小头像层（RGBA，按 IP 可选）
        └── structure.png       # Layer 5: 轮廓与浮雕蒙版（RGBA, R==G==B==A）
```

---

## Stage 1：素材准备与 2K 五层拆分（每卡仅 3 次 NB3）

### 1.1 原图采集与规格归一化
- 优先获取官方高清卡图或高分辨率无强炫光扫描图（避免自带厚重反光/碎钻的实拍照片，否则高光会被烤死在漫反射层）。
- 统一规划每卡 ID（英文小写短横线 slug）、显示名称、稀有度编号与主题强调色（`accentHex` / `accentRgb`）。
- 全部渲染图层统一为 **2:3 竖版 `1664 × 2496`**，保证 5 层像素严格 1:1 对齐。

### 1.2 3 次 `gemini-nano-banana-3` 2K 分层生成
每张卡牌严格只消耗 **3 次** `gemini-nano-banana-3`（2K 分辨率）：

| 序号 | 输出文件 | 色彩通道 | 生成目标与 Prompt 红线 |
| --- | --- | --- | --- |
| 1 | `monster.png` | PNG / RGBA | 开启原生透明背景（`TRANSPARENT`），完整抠出角色/怪兽主体与前景特效；**必须显式指令去除外围白框与 `SAMPLE` / 版权水印**，清理肢体与武器间的背景残留。 |
| 2 | `background.jpg` | JPEG / RGB | 彻底移除主体角色与卡框文字，无缝补全被遮挡的背景场景与环境光；严禁残留主体轮廓“鬼影”或边缘白边。 |
| 3 | `ui.png` | PNG / RGBA | 仅保留卡牌边框、名称字样、数值徽章、技能框与角标，画窗与外围完全透明；**去除外白边与 `SAMPLE` 水印**，保持原有排版和文字锐度。 |

> 卡包封面 `assets/pack-cover.jpg` 可直接使用官方高清封绘（0 API），或最多额外调用 1 次 NB3 生成统一风格 2:3 封面。

### 1.3 本地纯 Python + Pillow 0 API 后处理（禁止依赖 `numpy`）
为了保证跨机器零依赖可直接运行，以下两层全部用标准库 + `Pillow` 生成（**Gemini API 消耗 = 0 次**）：

1. **`structure.png`（轮廓浮雕蒙版）**：
   - 基于 `monster.png`（及需要浮雕感的 `ui.png` 局部）做边缘提取（如 `ImageFilter.FIND_EDGES` + 适度 `GaussianBlur` + 对比度拉伸与噪声截断）。
   - **通道契约**：最终输出 `1664 × 2496` RGBA，严格确保每像素满足 `R == G == B == A`（灰度强度同时写入 RGB 与 Alpha 通道），供 Shader 统一读取驱动 HDR 边缘泛光与浮雕法线。
2. **`avatar.png`（独立小头像，按 IP 启用）**：
   - 若该 IP 卡牌在左下角（或固定角位）包含独立小头像/训练家/进化源槽位：用本地 Pillow 按精确像素区域（可配合圆形/圆角抗锯齿蒙版）从 `ui.png` 或高清原图中切出，贴入 `1664 × 2496` 透明画布的原始坐标位置保存为 `avatar.png`。
   - **同步挖空**：在同一脚本中把 `ui.png` 对应槽位的 Alpha 置为 `0`（可保留外圈描边），彻底避免小头像 2.5D 前突时与下方 `ui.png` 产生双层重影。
   - 若目标 IP 无独立小头像，可生成一个全透明占位 PNG 或直接让加载器保持 `1×1` 透明占位纹理。

### 1.4 分层视觉核验
- 将 `monster.png`、`ui.png` 分别合成在纯黑背景与纯白背景上抽查，确认无白边毛刺、无棋盘格残影、无 `SAMPLE` 水印。
- 将 `background.jpg` + `monster.png` + `ui.png` + `avatar.png` 叠加与 `source.png` 对比，确认 5 层坐标零偏移。

---

## Stage 2：单共享 WebGL1 HDR 2.5D 渲染引擎

### 2.1 单共享 Context 与多卡纹理缓存
- 全页仅维护 **1 个 WebGL1 `<canvas>`**（例如 `#gl-hero`），初始化时为包内全部卡牌预建 `texCache`（`Map<cardId, { artTex, bgTex, uiTex, strTex, avatarTex, bgMode, status }>`）。
- 每张纹理先以 `1×1` 全透明像素占位，图片加载完成后通过 `tex-optimizer.js` 错峰上传；切卡时调用 `sharedGl.setActiveCard(cardId)` 仅替换纹理绑定指针，实现零重建 O(1) 切换。

### 2.2 1.6× Overscan 裸眼破框与 2-Pass HDR Bloom
- 画布容器设置为卡面可视尺寸的 **1.6× overscan**（中心对齐外扩），使角色在破框弹出时能够自然越过圆角卡框边界而不被裁切。
- 采用 **2-Scale 离屏 FBO 泛光管线**（共 5 个 FBO，随画布尺寸统一管理）：
  - 近景辉光（`0.5×` 分辨率）：`emFbo` → 水平/垂直可分离高斯模糊（`tmpFbo` → `nearFbo`）；
  - 宽域泛光（`0.25×` 分辨率）：下采样并二次模糊（`wideTmp` → `wideFbo`）；
  - 主 Pass 合成时将 `uBloomNear`（纹理单元 3）与 `uBloomWide`（纹理单元 4）按 `uGlow` 权重叠加，产生电影级 HDR 边缘流光。

### 2.3 二阶弹簧 `uSurge` 动态冲击弹出
- 静止状态（`uSurge = 0`）：主体与特效严格限制在圆角卡框内，保持精致实体卡片感。
- 指针在卡面滑动或卡牌刚落地揭示时，综合三路激励计算目标冲击值 `targetSurge`：
  - 指针移动速度项 `velTerm`；
  - 视角倾角与保持衰减项 `tiltTerm * activeHold`；
  - 落位揭示脉冲 `revealTerm`。
- 通过**非对称二阶弹簧**驱动 `hero.surge`（`[0, 1.10]`）：
  - **冲出阶段**（`targetSurge > surge`）：高刚度快响应（`stiffness = 170.0, damping = 16.0`），带来轻微弹性过冲的“破框一击”；
  - **回位阶段**（`targetSurge <= surge`）：柔和阻尼收拢（`stiffness = 48.0, damping = 14.0`），松手后丝滑归位。
- Shader 依据 `uSurge` 同步放大主体位移/缩放、解开圆角边界裁剪、增强 9-tap 柔边投影与 UI 浮空阴影，并带动 `avatar.png` 同步前突。

### 2.4 8 种稀有度工艺与主体清晰度保护
底部控制坞提供 8 种实时切换工艺（Uniform `uFinish = 0.0 ~ 7.0`）及 4 个参数滑块（`uDepth`、`uGlow`、`uFoil`、`uSparkle`）：

| `uFinish` | 工艺名称 | 典型视觉特征 |
| --- | --- | --- |
| `0` | 经典 HDR 镭射（holo-card） | 均衡斜向彩虹扫光 + 清透景深 + 柔和轮廓光 |
| `1` | 金字 UR | 暖金色高光扫射 + 细微虹彩点缀 |
| `2` | 秘闪 Secret | 斜向交叉微栅格高密闪烁 + 锐利虹彩反射 |
| `3` | 浮雕 Ultimate | 依托 `structure.png` 梯度法线生成深压纹浮雕质感 |
| `4` | 全金 Gold | 金属拉丝全金着色 + 金色轮廓自发光 |
| `5` | 星光 Starlight | 高亮横向/斜向星光拉丝扫纹 + 强虹彩爆发 |
| `6` | 幽灵 Ghost | 银白全息去饱和幻影质感 + 冷色金属光泽 |
| `7` | 25周年碎钻 | 高频碎钻微晶闪点 + 强烈视角衍射光斑 |

**主体清晰度保护（关键画质守则）**：
- 所有工艺叠加、镜面眩光与星芒层均通过主体 Alpha（`ch.a`）与小头像蒙版做衰减（例如 `holoW = mix(0.80, 0.22, ch.a)`、`sparkW = mix(0.84, 0.18, ch.a)`），让背景与边框极尽璀璨、而角色面部与关键细节始终锐利不发白。
- 主 Pass 输出前施加 `0.85` 软膝盖高光滚降（Soft Highlight Roll-off）：
  ```glsl
  vec3 knee = max(base - vec3(0.85), vec3(0.0));
  base = min(base, vec3(0.85)) + knee / (vec3(1.0) + knee * 1.35);
  ```

### 2.5 独立五彩棱镜星芒模块（`js/star-sparkle.js`）
- 将星芒逻辑独立为 `js/star-sparkle.js`（挂载 `window.<PREFIX>_STAR_SPARKLE = { version, defaultIntensity, glslHelpers }`），在编译 Fragment Shader 前将 `glslHelpers` 注入 `void main()` 之前，避免主 HTML 膨胀且可无损复用。
- 严格遵循 **GLSL ES 1.00** 语法，对外提供统一入口：
  `vec3 calcStarSparkle(vec2 uv, vec2 viewDir, float time, float subjectMask, float cardMask, float intensity)`
- **3 层星芒架构**（均做 `2:3` 纵横比校正与差异化视差）：
  1. **Layer 1 英雄 8 芒星**（网格 `~10.5`，3×3 邻域防截断）：宝石着色星核（`0.45 白 + 0.55 主色` 防死白）+ 十字主芒色散 + 45° 副芒 + 棱镜光环；
  2. **Layer 2 中景 4 芒星**（网格 `~22.0`，视差 `viewDir * 0.06`）：双轴互补色散十字星；
  3. **Layer 3 微距菱形星尘**（网格 `~50.0`，视差 `viewDir * 0.095`）：高频倾斜闪耀钻石微粒。
- **五彩棱镜色轮（`spRainbow`）**：流光金 `#FFD63D` → 翡翠绿 `#47FF94` → 霓虹青 `#2EF5FF` → 梦幻紫 `#AD61FF` → 樱花洋红 `#FF47C7`，同样内置 `mix(1.0, 0.20, smoothstep(0.05, 0.90, subj))` 主体清晰度保护。

---

## Stage 3：真实厚重金属箔卡包 + 正面 3D 竖立层叠卡组

### 3.1 物理金属箔卡包质感（`css/pack-realism.css`）
将卡包拆分为多层 DOM 与 CSS 3D 视觉件，还原实体补充包的手感：
- **上下 32 齿锯齿热压封边**：使用 64 顶点 `clip-path: polygon(...)`（步进 `1.5625%`）在顶部撕裂条（`.pack-top-flap`）与底部封口切割出精准 32 齿锯齿，并在顶部两侧留出 V 形易撕缺口；
- **3D 厚度与枕形鼓胀光影**：`.pack-edge-depth` 置于 `translateZ(-7px)` 配合左右金属倒角条营造包身厚度；正面叠加多段线性/径向光影梯度表现中间鼓胀、边缘热压扁平的枕形体积感；
- **拉丝铝箔动态扫光**：指针移动时实时更新 CSS 自定义属性 `--mx`、`--my`、`--pack-deg`，驱动金属高光带与内袋反光同步游走；
- **厚重物理晃动阻尼**：卡包 3D 倾斜跟踪使用帧率无关阻尼：
  ```js
  const damp = 1 - Math.pow(1 - 0.09, dt * 60);
  ```
  让卡包既有铝箔分量感又丝滑顺手；
- **`--tear`（`0 → 1`）实时铝箔撕裂**：拖动顶部撕裂把手时连续更新 `--tear`，同步驱动 `.pack-top-flap` 掀翻卷起、银色拉丝铝箔内袋（`.pack-inner-pouch`）显现、以及袋内 6 张卡顶边（`.pack-cards-peek`）逐渐探头；拖动超过阈值（如 `76%`）或点击「一键撕开」触发撕包完成动画与粒子绽放。

### 3.2 正面 3D 竖立层叠卡组与全套交互
- **顶部多卡正面 3D 竖立层叠排布**：拆包后全部卡牌以真实正面立姿（含微妙透视角度与层叠阴影）整齐排布于顶部卡槽，悬停时目标卡流畅向上抽起并联动相邻卡微避让。
- **自动抽出首张卡 + 自由抽放**：拆包完成后延迟自动抽出第 1 张卡飞入主舞台；点击顶部任意立卡触发 FLIP 抽取飞入，再次点击当前卡或点击「收起」执行优雅归位滑回。
- **完整快捷键与状态机**：
  - `1`~`6` / `←` / `→`：快速切卡；
  - 单击主舞台卡：居中放大聚焦（`focused`）；
  - 双击主舞台卡 / 点击「翻背」：3D 翻转查看定制卡背；
  - `H` / `Esc`：切换/退出**纯享模式（Immersive Mode）**，隐藏顶栏与底坞；纯享模式下鼠标移至屏幕顶部 `72px` 内自动唤出顶部卡组（`strip-peek`），离开后自动隐去。

---

## Stage 4：60fps 零卡顿性能与 Web Audio 实体音效

### 4.1 显存瘦身与错峰上传（`js/tex-optimizer.js`）
6 张卡 × 5 层原始 2K（`1664 × 2496`）RGBA 纹理直接上传 GPU 会占用 **~500MB 未压缩显存**，且 30 张图并发 `onload` 会瞬间卡死核显主线程。必须接入独立优化器 `js/tex-optimizer.js`：
1. **最大边 1280px 离屏缩放（`prepareUploadSource(img, 1280)`）**：
   - 全局仅复用 **1 个离屏 `<canvas>`**（每次 `clearRect` 防透明残影 + `imageSmoothingQuality = 'high'`），将 `1664 × 2496` 等比缩至 `853 × 1280`，30 张纹理显存从 **~500MB 骤降至 ~130MB**，在常规屏幕下肉眼无清晰度损失。
2. **rAF 错峰上传调度器（`createUploadScheduler(() => isFlightActive)`）**：
   - 每帧 `requestAnimationFrame` 最多执行 **1 次** `texImage2D` 上传；
   - 当前展示卡（`activeSet.id === cardId`）走队头优先通道（`priority = true`）；
   - 当 `isFlightActive === true`（卡牌飞行期间）自动跳过本帧让路，动画结束后立即续传。

### 4.2 切卡飞行 60fps 五项铁律
1. **起飞前静默预热首帧**：调用 `applyCardMetadata()` 完成 O(1) 纹理指针切换后，在隐藏状态的主舞台 Canvas 上执行一次 `syncSize()` 与 1 帧静默 `sharedGl.render(...)`，把新卡像素提前画进帧缓冲。
2. **飞行期 WebGL 休眠**：FLIP 飞行代理卡启动后置 `isFlightActive = true`，主循环中跳过 `sharedGl.render(...)` 与卡面 3D DOM 写入，同时暂停后台纹理上传，把 100% 合成帧预算留给 Web Animations API。
3. **两帧分离起飞**：布局测量（`getBoundingClientRect`）与 `flightEl.animate(...)` 之间隔 1 个 `rAF`，隔离强制同步布局与动画首帧。
4. **80% 触地瞬间零延迟迸发**：380ms 飞行在第 **~305ms（~80%）** 提前触发落位（`completeDrawLanding`），同时释放 2.5D 冲击波（`hero.surge = 0.35, hero.surgeVel = 7.4`）、落地光环、星尘爆发与触地音效，消除“飞完停顿半拍才弹出”的割裂感。
5. **落位严禁重建 FBO + DPR 1.5 封顶**：
   - 落位时仅撤掉飞行代理并直接显现已预热的 `#gl-hero`，**绝不调用 `syncSize()`**；
   - Canvas 分辨率严格按 `Math.min(window.devicePixelRatio || 1, 1.5)` 封顶并 16px 对齐，变化量小于 `32px × 48px` 时忽略防抖，避免频繁重分配 5 个 FBO。

### 4.3 纯 Web Audio 实体音效（`js/card-sfx.js`）
零外部 MP3/WAV 请求，纯 `AudioContext` 过程化实时合成：
- **底层管线**：一次性预生成 `whiteNoiseBuffer`（1.8s 白噪）与 `foilCrackleBuffer`（1.5s 差分高通 + 稀疏微裂脉冲金属箔噪）→ 节点经防咔嗒指数包络 → `masterGain` → `DynamicsCompressor`（`-14dB / 4:1` 防多音叠削波）→ 扬声器；所有节点播放结束经 `onended` 自动 `disconnect()` 防内存泄漏。
- **7 类实体音效矩阵**：
  1. `playTearDrag(ratio)`：撕包拖拽实时铝箔咯吱颗粒（内建 `45ms` 节流，随进度 `ratio` 升高滤波频段）；
  2. `playPackOpen()`：撕开爆发 = 金属箔撕裂 + 气压冲出扫频 + 梦幻 `Cmaj9` 水晶琶音；
  3. `playDeckHover()`：悬停卡组轻拨纸边声（内建 `55ms` 防抖 + 随机微音高变化）；
  4. `playCardDraw()`：抽卡摩擦滑出 + 上扬破风声；
  5. `playCardLand()`：卡片落台低频沉稳闷响（`90Hz → 42Hz`）+ 桌垫触碰 + `C6-E6-G6-B6-D7` 晶莹和弦；
  6. `playCardReturn()`：卡片轻滑归位入叠声；
  7. `playCardFlip()`：翻看卡背空气拨片 + 纸板轻弹声。
- **状态与持久化**：提供 `unlock()`（绑定首次 `pointerdown`/`keydown` 解锁浏览器自动播放限制）、`isMuted()`、`setMuted()`、`toggleMute()`，静音状态持久化至 `localStorage`。

---

## Stage 5：外网 WebP 极速瘦身与 GitHub Pages 一键发布

### 5.1 母带保留与 `dist/<repo-name>/` WebP 瘦身
- 切勿在开发目录直接覆写 2K PNG 母带。编写一次性轻量 Python + Pillow 打包脚本，将页面代码与转换后的 WebP 资产输出到 `dist/<repo-name>/`：
  - `background.jpg` / `pack-cover.jpg` → `background.webp` / `pack-cover.webp`（`quality=85, method=6`）；
  - `monster.png` / `ui.png` / `avatar.png` / `structure.png` → 对应透明 `.webp`（`quality=86, alpha_quality=92, method=6`，确保 Alpha 边缘无脏边）；
  - 可将 2K PNG 母带（通常 ~90–120 MB）压缩至 **~10–15 MB（缩减 ~88%+）**，大幅提升外网首屏秒开体验；
  - 同步将发布版 `index.html` 内的图片后缀（`.png` / `.jpg`）替换为 `.webp`，保留查询参数版本号破缓存。

### 5.2 上线配套文件（`.nojekyll` + OG 分享卡）
- 在发布根目录放入空文件 `.nojekyll`，防止 GitHub Pages 的 Jekyll 构建误忽略特殊目录或拖慢部署。
- 生成一张 `1200 × 630` 的 OG 社交分享预览图（如 `assets/og-cover.jpg`），在 `<head>` 中补齐：
  ```html
  <meta property="og:type" content="website" />
  <meta property="og:title" content="<IP 名称> · 2.5D 镭射拆包卡册" />
  <meta property="og:description" content="交互式金属箔撕包 + WebGL1 2.5D 裸眼破框 + 五彩棱镜星芒闪卡" />
  <meta property="og:image" content="https://<user>.github.io/<repo-name>/assets/og-cover.jpg" />
  <meta name="twitter:card" content="summary_large_image" />
  ```

### 5.3 GitHub Pages 一键发布命令参考
```bash
# 在 dist/<repo-name>/ 内初始化独立发布仓库并推送
cd dist/<repo-name>
git init -b main
git add .
git commit -m "feat: publish <ip-name> 2.5D holo booster pack (WebP optimized)"
gh repo create <repo-name> --public --source=. --remote=origin --push

# 开启 GitHub Pages（main 分支根目录）
gh api -X POST repos/<owner>/<repo-name>/pages \
  -f source[branch]=main -f source[path]=/
```
发布完成后等待构建生效，实测线上 URL 的首屏加载、撕包、切卡与音效，并确认无 404 资源。

---

## Stage 6：多 Worker 协作与 API 透明核算规范

### 6.1 分支策略
- **日常微调、渲染参数调优、样式与性能优化**：统一在主开发分支（如 `main` / 主工作分支）上迭代，避免碎分支合并冲突。
- **大型独立特性、跨 IP 新卡包初始化、配套宣传视频制作（16:9 / 9:16）**：切独立功能分支开发，验收通过后再由总控统一合入或独立归档。

### 6.2 多 Worker 文件边界零冲突拆分
并行派发多个 Worker 时，严格遵循**文件所有权互斥原则**：
- 模块化文件（`css/pack-realism.css`、`js/star-sparkle.js`、`js/card-sfx.js`、`js/tex-optimizer.js`、`skills/...`、`dist/...`）各自归属单一 Worker；
- **`index.html` 同一时刻最多只能由 1 个 Worker 写入**；其他 Worker 通过独立 JS/CSS 暴露清晰全局契约（如 `window.<PREFIX>_SFX`、`window.<PREFIX>_STAR_SPARKLE`、`window.<PREFIX>_TEX_OPT`），由主线 Worker 统一接线集成；
- Worker 完成任务后不擅自 `git commit` / `git push`（除非 spec 显式授权），交由总控统一验收提交。

### 6.3 API 成本透明核算规范
每次涉及素材生成的任务交付，必须在最终汇报中附带**精确 Gemini API 消耗账单**（模板见 `references/architecture-checklist.md`），明确列清：
- 模型名称（如 `gemini-nano-banana-3`）、分辨率（2K）；
- 每张卡的成功调用次数与重试次数；
- 本次总计调用次数与 0 API 本地完成项（`structure.png`、`avatar.png`、WebP 转换、Web Audio 音效等）；
- 纯代码/文档/压缩/视频任务必须显式注明 **`Gemini API 消耗：0 次`**。

---

## 附录：跨 IP 快速迁移对照表

将本架构复用到新 IP 时，仅需替换以下配置项，核心渲染与交互管线 100% 复用：

| 适配维度 | 数码宝贝（参考实现） | 宝可梦（Pokémon） | 游戏王（Yu-Gi-Oh!） | 海贼王 / 动漫角色卡 |
| --- | --- | --- | --- | --- |
| 卡牌比例 | `2:3`（`1664×2496`） | `2:3` 或 `63:88` | `2:3` 或 `59:86` | `2:3`（推荐统一） |
| `avatar.png` 独立小头像 | 启用（左下角进化源） | 可选（左上角前置进化阶段） | 禁用（透明占位） | 按卡面角标决定 |
| `PACK_CARDS` 主题色 | 按属性色（橙/蓝/紫/黄/红/粉） | 按能量属性色（火/水/电/超等） | 按怪兽属性/卡框色 | 按角色代表色 |
| 8 种稀有度标签 | SR / UR / Secret / 25周年 | SAR / AR / UR / 金闪 / 碎钻 | UR / SER / UTR / 25th QCR | SEC / SP / 漫画背景闪 |
| 音效品牌前缀 | `DIGIMON_SFX` | `POKE_SFX` 或通用 `PACK_SFX` | `YGO_SFX` 或通用 `PACK_SFX` | 统一建议抽象为 `PACK_SFX` |
| 卡背与顶栏 Logo | 数码纹章 + 太一头像 | 精灵球卡背 + 徽章 | 经典漩涡卡背 + 千年积木 | IP 专属徽章与定制卡背 |
