# 数码宝贝卡册 · Digimon Holo Booster Pack

<p align="left">
  <a href="https://parzival-hh.github.io/digimon-card-album/"><img src="https://img.shields.io/badge/Live%20Demo-%E5%9C%A8%E7%BA%BF%E6%8B%86%E5%8C%85%E4%BD%93%E9%AA%8C-f97316?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Live Demo" /></a>
  <img src="https://img.shields.io/badge/WebGL1%20HDR-2.5D%20Parallax%20%2B%20Bloom-38bdf8?style=for-the-badge&logo=webgl&logoColor=white" alt="WebGL1 HDR" />
  <img src="https://img.shields.io/badge/Bundle-5.28%20MB%20WebP%20(13.2x)-22c55e?style=for-the-badge" alt="5.28 MB WebP" />
  <a href="skills/holo-booster-pack/SKILL.md"><img src="https://img.shields.io/badge/Agent%20Skill-holo--booster--pack-a855f7?style=for-the-badge" alt="Agent Skill" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-eab308?style=for-the-badge" alt="MIT License" /></a>
</p>

> ✨ **一键在线体验**：👉 **[https://parzival-hh.github.io/digimon-card-album/](https://parzival-hh.github.io/digimon-card-album/)**（无需安装，打开浏览器即可撕开金属箔补充包）

> 把一包实体数码宝贝补充包搬进浏览器：**32 齿锯齿金属箔撕包**、**宽屏三栏零遮挡画廊**、**2.5D 裸眼破框立体视差**、**3 层五彩棱镜星芒闪烁**、**8 种稀有度工艺实时切换**、**纯 Web Audio 7 类实体音效合成**，全包 6 张 2K 五层闪卡经 WebP 极速压缩仅 **5.28 MB**，零构建工具、开箱即跑。

An interactive **Digimon Card Game** 2.5D holographic booster pack web experience — featuring a realistic 32-tooth metallic foil pack tear, a zero-obstruction widescreen 3-column gallery, glasses-free 2.5D pop-out parallax, 3-layer prismatic star sparkle, 8 live rarity finishes, procedural Web Audio physical SFX, and ultra-light **5.28 MB** WebP assets on a single shared WebGL1 HDR engine. The entire pipeline is packaged as a reusable **Agent Skill** so you can forge booster packs for any trading card IP.

![数码宝贝 2.5D 镭射卡册实机主视觉](docs/hero.jpg)

<sub>卡面图像与角色版权归 © Akiyoshi Hongo / Toei Animation / Bandai 所有，仅作个人学习与 WebGL 实时图形技术展示，非商用。</sub>

---

## 实机效果预览

| 实体铝箔卡包（32 齿热压封边 + 拖拽撕包） | 8 种稀有度工艺实拍对比（任意卡实时切换） |
| :---: | :---: |
| ![实体铝箔卡包实拍](docs/pack-preview.jpg) | ![8 种稀有度工艺实拍](docs/finishes.jpg) |

---

## 核心特性

- **真实 32 齿金属箔撕包**：上下 64 顶点 `clip-path` 精准切割 32 齿锯齿热压封边 + 两侧 V 形易撕缺口；叠加枕形鼓胀光影、随指针游走的拉丝铝箔扫光、帧率无关阻尼手感与银色内袋探卡效果，支持按住金色虚线向右拖撕或一键拆包。
- **宽屏三栏零遮挡画廊 & 正面 3D 层叠卡组**：拆包后 6 张初代伙伴异画卡以真实正面 3D 竖立层叠展开，宽屏下采用三栏零遮挡布局，兼顾选卡、大图鉴赏与工艺调参；悬停抽起、点击以 60fps FLIP 弧线飞入主舞台，触地瞬间（80% 进度）零延迟迸发 2.5D 冲击波。
- **2.5D 裸眼破框（1.6× Overscan + 二阶弹簧）**：每张卡由 5 层像素对齐的 2K 资产组成（背景 / 透明主体 / 原版卡框文字 / 左下角独立进化源小头像 / 轮廓浮雕蒙版）。静止时主体安放于圆角卡框内，指针滑过时非对称二阶弹簧驱动 `uSurge` 动态破框冲出，联动 9-tap 柔边投影与 UI 浮空阴影。
- **3 层五彩棱镜星芒（`js/star-sparkle.js`）**：独立 GLSL ES 1.00 着色器模块，以 2:3 纵横比校正叠加英雄 8 芒星、中景视差 4 芒星与微距菱形星尘，呈现流光金 / 翡翠绿 / 霓虹青 / 梦幻紫 / 樱花洋红棱镜色散；内置主体清晰度保护与 `0.85` 软膝盖高光滚降，背景璀璨而角色面部始终锐利不发白。
- **8 种稀有度工艺 + 4 维实时滑块**：一键切换 **经典 HDR 镭射（holo-card）**、**金字 UR**、**秘闪 Secret**、**浮雕 Ultimate**、**全金 Gold**、**星光 Starlight**、**幽灵 Ghost**、**25周年碎钻**，并实时调节裸眼景深、轮廓泛光、镭射强度与星芒闪烁。
- **纯 Web Audio API 7 类实体音效（零外部音频）**：`js/card-sfx.js` 基于 `AudioContext` 过程化实时合成铝箔拖拽咯吱声、撕包气压爆发 + `Cmaj9` 水晶琶音、卡组悬停轻拨、抽卡破风、落台闷响 + 和弦、归位滑入与翻背弹响，内建防削波压缩器与 `localStorage` 静音记忆。
- **5.28 MB 极速 WebP & 60fps 显存瘦身**：原始 2K PNG/JPG 母带经 WebP 批量瘦身 **13.2×** 压缩至 **5.28 MB**；运行时通过 `js/tex-optimizer.js` 将纹理离屏等比缩至最大边 `1280px`（30 张纹理显存从 ~500 MB 降至 ~130 MB），配合 `rAF` 错峰上传与飞行期 WebGL 休眠，核显亦能稳定 60fps。

---

## 收录卡表：6 张初代伙伴异画卡

| # | 数码宝贝 | 编号与稀有度 | 主题色 | 专属动态背景与视觉亮点 |
| :-: | --- | --- | :-: | --- |
| 1 | **亚古兽 · Agumon** | `BT14-007 ★ SR` | `#f97316` 勇气橙 | 滚球兽漂浮呼吸微动 + 暖橙火焰星尘 |
| 2 | **哥玛兽 · Gomamon** | `BT14-020 ★ SR` | `#38bdf8` 诚实蓝 | 海洋波纹折射 + 游动鱼群波动视差 |
| 3 | **加布兽 · Gabumon** | `BT2-069 ★ SR` | `#a855f7` 友情紫 | 苍紫星辉氛围流光 + 柔边破框投影 |
| 4 | **巴达兽 · Patamon** | `BT1-048 ★ R` | `#facc15` 希望金 | 圣光金粉漂浮 + 双翼轻盈纵深浮突 |
| 5 | **比丘兽 · Biyomon** | `BT11-007 ★ U` | `#fb7185` 爱心粉 | 绯红烈焰粒子 + 羽翼冲框立体透视 |
| 6 | **迪路兽 · Gatomon** | `BT15-034 ★ R` | `#e879f9` 光明紫 | 幻彩秘境光雾 + 左下角进化源小头像独立前突 |

---

## 怎么做的

本项目致敬 [@LerSentAI](https://x.com/LerSentAI/status/2130690912007418137) 开源的 [holo-card](https://github.com/LerSent001/holo-card)（MIT）与 [holo-card-forge](https://github.com/nemoaigc/holo-card-forge) 带来的 2.5D 闪卡管线启发，并面向**完整补充包拆包体验**重构了端到端资产管线与单上下文 WebGL1 渲染器：

```mermaid
flowchart LR
  A["官方高清卡图<br/>(6 张 2:3 异画卡)"] --> B["3 次 NB3 2K 拆层<br/>monster / background / ui"]
  B --> C["0-API 本地 Pillow<br/>structure 轮廓 + avatar 独立小头像"]
  C --> D["1280px 显存瘦身<br/>+ WebP 13.2x 压缩 (5.28 MB)"]
  D --> E["单共享 WebGL1 HDR 引擎<br/>2-Pass Bloom + 8 种工艺"]
  E --> F["3 层五彩棱镜星芒<br/>+ Web Audio 7 类实体音效"]
```

1. **严格控本的 2K 五层拆分**：每张卡仅调用 **3 次** `gemini-nano-banana-3`（透明主体 `monster`、无缝补全 `background`、透明画窗 `ui`）；轮廓浮雕蒙版 `structure` 与左下角独立进化源 `avatar`（同步挖空 `ui` 对应槽位防重影）全部由本地纯 Python + Pillow **0 API** 生成。
2. **单共享 WebGL1 Context + O(1) 切卡**：全页严格只维护 **1 个 WebGL1 上下文**，预缓存全部 6 张卡的 5 层纹理（30 张），切卡时仅切换纹理绑定指针，彻底规避多 Canvas 上下文丢失与重建卡顿。
3. **13.2× WebP 压缩与 1280px 显存优化**：发布包全部转为高画质透明/有损 WebP（整站资源仅 **5.28 MB**），上传 GPU 前由单一复用离屏 Canvas 缩至最大边 `1280px` 并按帧错峰上传，兼顾首屏秒开与 60fps 流畅抽卡。
4. **模块化零构建架构**：主渲染、金属箔卡包质感（`css/pack-realism.css`）、五彩星芒着色器（`js/star-sparkle.js`）、Web Audio 音效（`js/card-sfx.js`）与显存优化器（`js/tex-optimizer.js`）全部原生解耦，无需 Node 构建或打包器。

---

## 快速开始

仓库本身即纯静态 WebGL 应用，无需安装任何前端依赖，克隆后在仓库目录内启动本地 HTTP 服务即可预览：

```sh
git clone https://github.com/parzival-hh/digimon-card-album.git
cd digimon-card-album
python3 -m http.server 8797 --bind 127.0.0.1
```

随后在浏览器打开 `http://127.0.0.1:8797/` 即可体验（由于 WebGL 纹理受浏览器同源策略限制，请勿直接双击 `index.html` 以 `file://` 协议打开）。

> ⚠️ **安全提示**：不要在包含 `.env` 或 API 密钥的父目录直接运行 `python3 -m http.server`，否则会将敏感文件暴露在静态文件服务中。请仅在纯静态查看器目录内启动，或使用 `--bind 127.0.0.1 --directory <目录>` 严格限定可访问范围。

### 快捷键与交互指南

| 按键 / 手势 | 功能说明 |
| --- | --- |
| 拖拽顶部金色虚线 | 实时撕开 32 齿金属箔封口，也可点击「一键撕开卡包」 |
| `1` ~ `6` | 快速切换至第 1 ~ 6 张数码宝贝闪卡 |
| `←` / `→` | 切换上一张 / 下一张闪卡 |
| 鼠标在卡面滑动 | 触发 2.5D 裸眼破框视差、五彩星芒迎光闪烁与动态扫光 |
| 单击主舞台卡面 | 居中放大聚焦端详细节 |
| 双击主舞台卡面 | 3D 翻转查看数码宝贝专属卡背（亦可点击顶部「翻看卡背」） |
| `H` | 开启 / 退出**纯享模式**（隐藏顶栏与底坞；指针移至顶边可唤出卡组） |
| `Esc` | 退出纯享模式或取消卡面放大聚焦 |

---

## 做其他主题：Agent Skill

整套端到端生产工作流（2K 五层拆分规范、单共享 WebGL1 HDR 引擎、五彩星芒、32 齿金属箔拆包、60fps 显存优化、纯 Web Audio 音效与 WebP 发布）已经完整沉淀在 [`skills/holo-booster-pack/`](skills/holo-booster-pack/SKILL.md)（含架构验收清单与 10 大避坑指南 [`references/architecture-checklist.md`](skills/holo-booster-pack/references/architecture-checklist.md)）。

你可以一键复制到主流 AI Coding Agent 中复用：

```sh
cp -R skills/holo-booster-pack ~/.agents/skills/    # Antigravity
cp -R skills/holo-booster-pack ~/.claude/skills/    # Claude Code
cp -R skills/holo-booster-pack ~/.codex/skills/     # Codex
```

安装后直接对你的 Agent 说：

> “使用 `holo-booster-pack` 技能，帮我把这 6 张宝可梦 / 游戏王 / 海贼王异画卡制作成一个 2.5D 镭射拆包卡册网页。”

---

## 仓库目录结构

```text
digimon-card-album/
├── index.html                      # 主页面（32 齿金属箔卡包 + 单共享 WebGL1 HDR 引擎 + 交互编排）
├── css/
│   └── pack-realism.css            # 实体金属箔卡包 3D 质感与正面竖立层叠卡组样式
├── js/
│   ├── star-sparkle.js             # 3 层五彩棱镜星芒 GLSL ES 1.00 独立着色器模块
│   ├── card-sfx.js                 # 纯 Web Audio API 7 类实体音效实时合成器
│   └── tex-optimizer.js            # 1280px 离屏显存缩放 + rAF 错峰纹理上传调度器
├── assets/
│   ├── pack-cover.webp             # BT-14 补充包金属箔封绘（WebP）
│   └── taichi-avatar.png           # 顶栏徽章图标
├── cards/
│   ├── agumon/                     # 亚古兽 5 层 WebP 资产 (background / monster / ui / avatar / structure)
│   ├── gomamon/                    # 哥玛兽 5 层 WebP 资产
│   ├── gabumon/                    # 加布兽 5 层 WebP 资产
│   ├── patamon/                    # 巴达兽 5 层 WebP 资产
│   ├── biyomon/                    # 比丘兽 5 层 WebP 资产
│   └── gatomon/                    # 迪路兽 5 层 WebP 资产
├── docs/
│   ├── hero.jpg                    # 宽屏实机主视觉截图
│   ├── pack-preview.jpg            # 实体金属箔卡包展示图
│   └── finishes.jpg                # 8 种稀有度工艺实拍对比图
├── skills/
│   └── holo-booster-pack/          # 可复用的跨 IP 2.5D 镭射拆包 Agent Skill
├── .nojekyll                       # GitHub Pages 静态部署标识
├── LICENSE                         # MIT 开源协议
└── README.md                       # 项目说明文档
```

---

## 开源协议与版权声明

- 本项目源代码与 Agent Skill 基于 **[MIT License](LICENSE)** 开源（Copyright © 2026 parzival-hh）。
- 数码宝贝（Digimon / Digimon Card Game）相关角色、卡面设计、商标与知识产权均归 **© Akiyoshi Hongo / Toei Animation / Bandai** 所有。
- 本项目仅用于个人学习、开源交流与 WebGL 实时图形技术展示，**严禁用于任何商业用途或侵权再分发**；本项目与 Bandai、Toei Animation、Google 或原卡面创作者无任何官方关联。
