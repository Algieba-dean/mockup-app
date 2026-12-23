---
name: MockupApp (极简造物)
description: 纯前端应用商店截图、图标与合规文档生成器，采用「极简中性 + 克莱因蓝单一强调色」设计系统。
---

# Design System: MockupApp (极简造物)

## 1. Overview

**Creative North Star: "Calm Precision Studio" (克制、清新的创作工作台)**

MockupApp 的设计核心是**让工具退居幕后，让用户的截图、图标与内容成为唯一主角**。界面摒弃了传统设计工具的密集线框与五颜六色，转而使用大面积的极简中性色阶、克制的圆角与**单一克莱因蓝（International Klein Blue）强调色**来建立清晰的视觉焦点与主次层级。

**Key Characteristics:**
- **极简中性 + 克莱因蓝**：90% 以上为纯净的灰阶中性表面，仅主按钮、激活态、焦点环与保存状态点使用克莱因蓝。
- **渐进披露与上下文感知**：首屏只暴露高频核心操作；低频精调默认折叠；右侧属性栏与画布选中对象联动（选中设备 → 设备 Tab，选中文字 → 文字 Tab，空白处 → 画布 Tab）。
- **去线框化与柔和层次**：用细微表面色差和柔和圆角取代直角 1px 线框矩阵，次要操作采用 Hover 显露，大幅降低视觉噪音。
- **即时轻量反馈**：160ms 快速过渡曲线（`cubic-bezier(0.16, 1, 0.3, 1)`），完整支持 `prefers-reduced-motion`。

## 2. Colors

色彩策略为 **Restrained（克制型）**：中性色阶 + 单一克莱因蓝强调色。

### Primary Brand Accent (克莱因蓝 / International Klein Blue)
| Token | Light Mode | Dark Mode | 用途 |
|---|---|---|---|
| `--accent-solid` | `#002fa7` | `#002fa7` | 实心主操作按钮（如「导出压缩包」「下一步」「打包下载」） |
| `--accent-solid-hover` | `#002485` | `#002485` | 实心主按钮悬停态 |
| `--accent` | `#002fa7` | `#5c85ff` | 激活态文字/图标、开关开启态、选中框描边（暗色提亮以保证 ≥4.5:1 对比度） |
| `--accent-hover` | `#002485` | `#4774f5` | 强调色悬停态 |
| `--accent-ink` | `#ffffff` | `#ffffff` | 主按钮文字（与 `#002fa7` 对比度约 11.1:1） |
| `--accent-soft` | `rgba(0, 47, 167, 0.08)` | `rgba(92, 133, 255, 0.16)` | 选中态柔和底色、焦点光晕、智能配色入口 |

### Neutral Surfaces & Ink
| Token | Light Mode | Dark Mode | 用途 |
|---|---|---|---|
| `--bg-canvas` | `#eef0f4` | `#0c0d10` | 中央画布工作区衬底 |
| `--bg-primary` | `#f5f6f8` | `#111214` | 应用底色、输入框底色、次级卡片 |
| `--bg-secondary` | `#ffffff` | `#17181c` | 顶栏、左右侧栏、弹窗、表单卡片 |
| `--bg-tertiary` | `#eceef2` | `#22242a` | 分段控件底槽、悬停填充 |
| `--ink-primary` | `#111827` | `#f3f4f6` | 主文字、标题 |
| `--ink-secondary` | `#5b6472` | `#9ca3af` | 次要说明、标签 |
| `--ink-tertiary` | `#8792a2` | `#6b7280` | 辅助提示、时间戳 |
| `--border-primary` | `#e4e7ec` | `#272a31` | 面板分割线、基础描边 |
| `--border-secondary` | `#d0d5dd` | `#353942` | 悬停描边、虚线占位框 |
| `--danger` | `#dc2626` | `#f87171` | 仅用于删除等破坏性操作悬停提示 |

### Named Rules
- **The Single Accent Rule (单一强调色守则)**：界面中除语义危险色（删除 Hover）外，只允许使用克莱因蓝作为彩色强调。一个视图通常只出现 1 个实心 `.ds-btn-primary` 主按钮。
- **The Dark-Mode Legibility Rule (暗色对比度守则)**：实心按钮保留纯正克莱因蓝 `#002fa7`（配白字）；暗色背景上的强调色文字/描边使用提亮后的 `#5c85ff`，避免纯深蓝在黑底上发暗难读。

## 3. Typography

- **UI Font (`--font-sans`)**: `'Geist', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`
- **Canvas Display Font (`--font-serif`)**: `'Playfair Display', Georgia, serif`（仅用于商店截图画布中的杂志感海报标题）
- **Scale**:
  - 顶栏品牌名：`0.9375rem (15px)`, weight `600`, tracking `-0.02em`
  - 模块标题 / 卡片标题：`0.875rem (14px)`, weight `600`
  - 正文 / 输入框 / 按钮：`0.8125rem (13px)`, weight `400–500`
  - 标签 / 分段选项 / 辅助文案：`0.75rem (12px)`, weight `500`
  - 数值读数（滑块、缩放百分比）：统一使用 `font-variant-numeric: tabular-nums`
- **Rule**: 中文标签禁止使用 `text-transform: uppercase`。

## 4. Shape, Elevation & Layout

- **Radii**:
  - `--radius-sm`: `6px`（缩略图、色块、小按钮）
  - `--radius-md`: `8px`（常规按钮、输入框、卡片、分段控件）
  - `--radius-lg`: `12px`（弹窗、表单卡片、空状态上传区）
  - `--radius-full`: `999px`（开关、缩放悬浮栏、角标）
- **Layout Shell**:
  - 顶栏高度 `--header-height: 52px`
  - 侧栏宽度 `--sidebar-width: 288px`（平板 `260px`，移动端抽屉式叠加）
- **Elevation**:
  - 工作区面板以平面 1px 分割线与表面色差隔离。
  - 仅画布预览、悬浮缩放栏、弹窗与抽屉使用 `--shadow-lg`。

## 5. Components & Interaction Vocabulary

| 组件/类名 | 用途与规范 |
|---|---|
| `.ds-btn-primary` | 实心克莱因蓝主按钮（每屏聚焦 1 个核心 CTA，如「导出压缩包」「下一步」「打包下载 ZIP」） |
| `.ds-btn` | 柔和次级按钮（带轻量边框与圆角，悬停填充 `--bg-tertiary`） |
| `.ds-btn-ghost` | 无框图标/次级操作按钮（顶栏折叠、撤销/重做、帮助、主题切换） |
| `.ds-btn-danger-ghost` | 破坏性次要按钮（平时中性低噪，悬停时呈现 `--danger` 柔和提示） |
| `.ds-btn-active` | 选中态按钮（强调色描边 + `--accent-soft` 柔底） |
| `.ds-segmented` / `.ds-segmented-item` | 分段控制器（用于顶栏导航、左右侧栏 Tab、布局/对齐/填充/平台/遮罩切换，取代散装边框按钮） |
| `.ds-switch` / `.ds-switch-row` | 布尔开关（用于「文字置顶」「毛玻璃」「玻璃反光」「状态栏」等选项） |
| `.asset-card-wrapper` / `.asset-card-action` | 缩略图与预设卡片上的快速操作（复制、删除）仅在 `:hover` 或 `:focus-within` 显露 |
| `SliderField` | 单一干净滑块 + 右侧等宽数值读数，支持双击滑块归零（不并排堆砌数字输入框） |
| `CollapsibleSection` / `CollapsibleFormCard` | 低频参数与扩展分组默认折叠，保持首屏清爽 |

## 6. Workspace Information Architecture

1. **顶栏 (`AppHeader`)**
   - 左侧：折叠左边栏 + Logo + 自动保存状态点（克莱因蓝小圆点 + 相对时间）
   - 中间：分段导航（`商店截图` / `图标生成` / `隐私与条款`）
   - 右侧：精简 Ghost 工具按钮（撤销/重做、历史方案、帮助、主题切换）+ 实心克莱因蓝「导出压缩包」+ 折叠右边栏

2. **商店截图**
   - 左侧栏：黏性三栏 Tab（`画幅` / `素材` / `预设`），单次只展示一类内容；画幅列表仅保留一个添加入口，卡片操作 Hover 显露。
   - 右侧栏：与 Fabric 画布双向联动的**上下文属性面板**（`画布` / `设备` / `文字`），点击设备自动切到「设备」，点击标题/副标题自动切到「文字」，点击空白回到「画布」。低频项（`外观特效`、`精细变换`、`字体设置`）默认折叠。

3. **图标生成**
   - 中央视口：平台切换（`苹果平台` / `安卓平台`）与安卓遮罩形状（圆/方圆/水滴/圆角矩形）统一使用 `.ds-segmented` 分段控件；空状态为圆角虚线卡片 + 主按钮上传。
   - 右侧栏：简洁的内边距滑块、填充模式切换与克莱因蓝智能渐变配色入口。
   - 历史抽屉 (`IconHistoryDrawer`)：圆角卡片 + 柔和强调色「当前」胶囊徽章 + Ghost 删除按钮。

4. **隐私与条款（合规工具箱）**
   - 顶部黏性三步分段导航：**选择文档 → 填写信息 → 预览导出**。
   - 第 1 步：双列圆角勾选卡片（选中高亮克莱因蓝）。
   - 第 2 步：基础信息采用 2 列网格；「数据收集类型」「第三方服务与开发工具包」「服务与账号」「隐私与地区合规选项」默认折叠。
   - 第 3 步：多选 ≥2 项时，顶部常驻实心克莱因蓝「打包下载压缩包」卡片。

## 7. Do's and Don'ts

### Do:
- **Do** 将克莱因蓝作为唯一的品牌强调色，集中在主按钮、选中态、焦点环与开关开启态。
- **Do** 优先使用 `.ds-segmented` 替代多个并排的独立线框按钮。
- **Do** 将复制、删除等卡片次要操作放在 Hover 显露层（同时支持 `:focus-within` 键盘访问）。
- **Do** 对低频精调参数使用默认折叠，保持首屏呼吸感。

### Don't:
- **Don't** 在同一区域同时铺开 10+ 个线框按钮或并排堆砌「滑块 + 数字框」矩阵。
- **Don't** 引入第二种竞争性品牌强调色（除破坏性删除提示色 `--danger`）。
- **Don't** 在暗色背景文字上直接使用低对比度的纯 `#002fa7`（应使用 `--accent` 变量自动适配 `#5c85ff`）。
- **Don't** 对中文标签使用 `text-transform: uppercase`。
