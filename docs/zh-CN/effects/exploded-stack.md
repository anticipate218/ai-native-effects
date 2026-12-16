# 图层爆炸视图 · `<ane-exploded-stack>`

<img src="../../../site/public/media/exploded-stack.gif" width="640" alt="图层爆炸视图：SaaS 落地页上的数据看板在悬停时拆开；应用外壳、图表、指标卡和带通知的浮层在轴测视角中带着玻璃片和引线标注依次分开，从标注上分别检视图表层和浮层，随后看板严丝合缝地合回原样">

**把一个界面拆成多层来展示。** 每个子元素是真实、可交互界面中的一层：应用外壳、图表、指标卡、浮层，叠在一起就是一张完整的平面界面。**悬停**、**滚动**到时或调用接口时，整组转到**轴测视角**，各层沿法线**依次分开**（从顶层开始剥离），每层衬着一片淡淡的**玻璃片**并扫过一道**光**，下面有一块点阵地面。每一层都有**带引线的标注**。悬停或聚焦标注即可**检视**这一层（抬起、描边发光，其余层变淡）；移动指针可以**转动视角**看各层；移开后，各层自下而上落回，**严丝合缝**地合成原来的界面。

**[打开交互调参页 →](https://anticipate218.github.io/ai-native-effects/effects/exploded-stack.html)** · [English](../../effects/exploded-stack.md)（主文档）

## 适用场景

- 产品落地页的「我们是怎么搭出来的」/「解剖图」区块：展示看板由哪些组件组成。
- 设计系统与组件文档：把卡片、弹窗、导航栏拆成各个表层。
- 案例与作品集：展示分层构图（背景、插画、文字、界面框架）及其组成部分。

## 安装与使用

```html
<!-- CDN，无需构建 -->
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/exploded-stack.js"></script>

<!-- 每个子元素是一层，从下往上；每层铺满图层框，内容在层内自行定位 -->
<ane-exploded-stack layer-width="420" layer-height="272" style="height: 460px" label="看板分层结构">
  <div class="shell" data-label="App shell" data-note="Frame · sidebar · grid">…</div>
  <div data-label="Data" data-note="Live area chart" data-anchor="0.97 0.93"><div class="chart">…</div></div>
  <div data-label="Metrics" data-note="Counters · deltas" data-anchor="0.97 0.24"><div class="tiles">…</div></div>
  <div data-label="Overlay" data-note="Toasts · presence"><div class="toast">…</div></div>
</ane-exploded-stack>

<!-- 滚动到视口中部时炸开，标注放左边，不要地面 -->
<ane-exploded-stack trigger="scroll" callouts="left" floor="none">…</ane-exploded-stack>
```

```ts
import 'ai-native-effects/exploded-stack';

const stack = document.querySelector('ane-exploded-stack')!;
await stack.explode();   // 还有 collapse()、toggle()；或 stack.progress = 0.5 自己驱动
stack.inspect(1);        // 抬起并描边第 2 层，其余变淡；inspect() 取消
stack.addEventListener('ane-stack-change', (e) => console.log(e.detail.exploded ? '分开' : '合上'));
```

元素是占满宽度的块级元素，需要给它高度（`size`、CSS 或布局决定）。不设 `layer-width` / `layer-height` 时图层与元素同样大；图层比元素大时会等比缩小放进去。上层通常除了自己的部件外是透明的：如果平铺状态下下层还要能点击，给上层的空白区域设 `pointer-events: none`（其中的内容设 `pointer-events: auto`）。

## 主要参数

| 属性 | 取值 | 默认 | 说明 |
| --- | --- | --- | --- |
| `trigger` | `hover` `scroll` `manual` | `hover` | `hover`：鼠标悬停或焦点在内部时炸开，触屏 / 手写笔轻点切换；`scroll`：元素中心从视口 92% 高度移到 50% 的过程中随滚动逐渐炸开；`manual`：只由 `exploded`、`progress` 和方法控制。 |
| `exploded` | 布尔 | | 炸开（任何触发方式下都有效）。 |
| `progress` | `0`–`1` | | 自己驱动进度（优先于触发方式），例如接入你自己的滚动时间线。 |
| `gap` | `0`–`400`（px） | `80` | 分开时的层间距。 |
| `tilt`、`twist` | `0`–`80`、`-90`–`90`（度） | `52`、`-30` | 爆炸视图的相机：向后倾斜的角度，以及在图层平面内的旋转。 |
| `perspective` | `300`–`8000`（px） | `1800` | 透视距离（消失点在中心）。 |
| `parallax` | `0`–`20`（度） | `6` | 指针转动视角的幅度。 |
| `stagger` | `0`–`0.2` | `0.1` | 层与层之间的延迟（占整个过渡的比例）。 |
| `layer-width`、`layer-height` | px | 元素尺寸 | 图层尺寸。 |
| `callouts` | `right` `left` `none` | `right` | 来自每层 `data-label`、`data-note` 的引线标注；宽度小于 480 px 时只显示标题。 |
| `sheets` | `0`–`1` | `1` | 分开时每层背后玻璃片的不透明度。 |
| `floor` | `grid` `shadow` `none` | `grid` | 整组下方的地面。 |
| `accent` | 颜色 | `#8b7bff` | 标注编号、锚点和被检视层的描边颜色。 |
| `label` | 文字 | `Exploded view` | 整组的无障碍名称。 |
| `size`、`speed`、`motion` | CSS 长度、`0`–`5`、`auto` `reduce` `full` | `440px`、`1`、`auto` | 高度；时间倍率（`0` 为瞬时切换）；低动效。 |

| 图层属性 | 说明 |
| --- | --- |
| `data-label`、`data-note` | 标注标题和第二行（默认「Layer n」）。 |
| `data-anchor` | `"x y"`，图层框内的比例坐标：引线的起点。默认是离标注最近的图层角。建议指向这一层新增的部件（且在标注那一侧）。 |

| 成员 | 说明 |
| --- | --- |
| `explode()`、`collapse()`、`toggle()` | 设置或清除 `exploded`（collapse 也会取消轻点固定）；返回的 Promise 在停稳后 resolve。 |
| `inspect(index?)`、`inspected` | 抬起并描边某一层、其余变淡；`-1` 或不传参数为取消。悬停或聚焦标注同样会检视，点击标注则固定检视。 |
| `progress`、`exploded`、`moving`、`layers` | 动画进度（0–1）、目标状态、是否仍在运动、图层元素。 |
| `ane-stack-change` | 开始炸开或合上时触发；`detail.exploded`。 |
| `ane-stack-inspect` | 被检视的层变化时触发；`detail.index`（`-1` 表示没有）。 |

样式钩子：`::part(stage)`、`::part(sheet)`、`::part(floor)`、`::part(callouts)`、`::part(callout)`；CSS 变量 `--ane-stack-accent`、`--ane-stack-ink`、`--ane-stack-muted`、`--ane-stack-line`、`--ane-stack-sheet`、`--ane-stack-radius`。

## 实现要点

- **每层一个矩阵。** 组件自己计算每层的 `matrix3d()`：以中心为消失点的透视 → 相机的位置、缩放、倾斜与旋转 → 这一层沿法线抬起的高度。各层是平行平面，按 DOM 顺序绘制，不依赖 `preserve-3d` 的深度排序。同一套矩阵把每层的锚点投影到屏幕上，所以引线在运动中始终钉在层上。
- **自动适配。** 爆炸姿态按整组的投影角点（覆盖全部视差角度和检视时的额外抬起）缩放并居中，放进标注栏旁边的空间。平铺时各层用普通的 2D 变换，像素对齐、文字清晰。
- **运动。** 一个带轻微过冲的弹簧驱动整个过渡：前 72% 里相机转到轴测角度；各层从顶层开始依次缓入、同时到位，所以是从上往下剥离、自下而上落回。每层到位时扫过一道光，合上锁定时顶层再扫一道。分开时各层轻轻浮动，指针可以转动视角。
- **标注。** 标签是影子 DOM 里的按钮，只改 `transform`；引线和锚点圆环画在一张画布上。标签位置按「去掉视差、浮动和抬起」的姿态计算，所以指针悬停的标签不会从指针下滑走。

## 无障碍与性能

- 整组是 `role="group"`、`aria-roledescription="exploded view"`，并有无障碍名称（`label`）。各层仍是普通 DOM：文字可选、链接和按钮照常可用、可朗读。
- `trigger="hover"` 时元素可聚焦：键盘聚焦即炸开，再按 Tab 进入标注按钮（聚焦即检视，Enter 固定，Escape 取消）；在整组上按 Enter / 空格可固定为展开。礼貌型 live region 会播报「Exploded view, n layers」和「Collapsed」。
- 低动效：炸开、合上与检视都瞬时完成；没有弹簧、错层、扫光、浮动和视差；`scroll` 模式在一半处直接切换，而不是随滚动逐渐变化。
- 每帧只改 `transform` 和 `opacity`，另加一张画引线的小画布。平铺并停稳后不再绘制；离屏时暂停，离屏期间的状态变化会立即生效。
