# 光束边框 Beam Border `<ane-beam-border>`

<img src="../../../site/public/media/beam-border.gif" width="480" alt="光束边框预览：定价区块里，光束环绕 Pro 方案卡片，跟随光标绕过转角，点击后一分为二">

一束带彗尾的光沿任意卡片或按钮的圆角边框环绕。它沿按弧长参数化的轮廓移动，转角处也保持相同的屏幕速度。指针（或键盘焦点）靠近时，光束会弹性地移到边框上离指针最近的点，汇聚成一团光，跟着指针滑过转角，并照亮下方的卡片；点击后一分为二，沿两侧赛跑，在对侧汇合时把整圈边框点亮一次，随后重新聚成一束继续环绕。它标出屏幕上那个「推荐的、正在运行的或值得操作」的元素，不改变布局。

**[打开交互调参页 →](https://anticipate218.github.io/ai-native-effects/effects/beam-border.html)** · [English](../../effects/beam-border.md)（主文档）

## 适用场景

- 定价表里的推荐方案：光束被光标吸引，点击「选择方案」时用分束闪光确认。
- 首屏或空状态里的主行动按钮（包住按钮即可；`radius="999"` 得到胶囊形）。
- 正在运行或忙碌的卡片：智能体步骤、执行中的任务、仍在流式输出的回复。
- 不适合密集的列表或表格：多束光同时运动会争抢注意力，每个视图用一个即可。

## 使用

```html
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/beam-border.js"></script>
<ane-beam-border radius="18" glow="0.8">
  <article class="plan">…</article>
</ane-beam-border>
```

```ts
import 'ai-native-effects/beam-border';
```

元素为 `inline-block`，尺寸跟随内容。给插槽内容设置 `border-radius: inherit`，使其圆角与光束一致。

```ts
const el = document.querySelector('ane-beam-border')!;
el.burst(0.25);                        // 从边框四分之一处分束
el.addEventListener('ane-beam-burst', (e) => console.log(e.detail.at));
console.log(el.position);              // 领头光束的位置，0..1
```

## 主要参数

| 属性 | 默认值 | 说明 |
| --- | --- | --- |
| `color` | `--ane-primary`，否则 `#7c5cff` | 光束头部颜色；紧跟头部的一段核心接近白热。 |
| `accent` | `--ane-accent`，否则 `#5ef2ff` | 尾部颜色；尾巴从 `color` 渐变到 `accent`。 |
| `track` | `rgba(255,255,255,0.08)` | 光束下方的静态边框颜色，`none` 隐藏。 |
| `radius` | 宿主的 `border-radius`，否则 `16` | 圆角，CSS 像素，`0`–`999`，不超过短边的一半（`999` 即胶囊形）。 |
| `thickness` | `2` | 线宽，CSS 像素，`0.5`–`8`；光束外的光晕最宽约为线宽的 10 倍。 |
| `length` | `0.28` | 尾巴长度占周长的比例，`0.05`–`0.9`；停住时头部两侧各保留其中的 22%。 |
| `beams` | `1` | 环绕的光束数量 `1`–`4`，均匀分布；分束时固定为两束。 |
| `glow` | `0.6` | 光晕以及头部投在卡片上的光的强度，`0`–`1`；`0` 只保留线条和一层淡光。 |
| `attract` | `120` | 指针吸引半径（从边框算起），CSS 像素，`0`–`2000`；指针在元素内部时始终吸引；`0` 关闭跟随（指针和焦点）。 |
| `burst` | `on` | `on` / `off`，点击时是否分束。 |
| `speed` | `1` | 时间倍率 `0`–`5`；为 `1` 时每 4 秒绕边框一圈，`0` 时静止。 |
| `motion` | `auto` | `auto` / `reduce` / `full`；`auto` 跟随系统「减少动态效果」设置。 |

`radius`、`thickness`、`attract` 可以写纯数字，也可以带 `px` 单位（`radius="18"` 与 `radius="18px"` 等价）。

属性与方法：`burst(at?)` 从弧长比例 `at`（`0`–`1`，从上边起点顺时针计）分束，省略时从领头光束的位置分束，减少动态效果或尚未布局时不做任何事；只读 `bursting`，分束进行中为 `true`（`speed=1` 时约 1.2 秒）；只读 `position`，领头光束头部在周长上的位置（`0`–`1`，从上边起点顺时针计）。

事件：`ane-beam-burst`，detail 为 `{ at }`，在点击或调用 `burst()` 分束时触发，`at` 为起点的 `0`–`1` 比例，可冒泡并穿透 Shadow DOM。

CSS 变量：`--ane-beam-radius`（未设置 `radius` 时的宿主圆角，默认 `16px`；`radius` 会写入此变量）。Part：`content`（插槽内容的外层容器）。

## 动效行为

- **环绕**：一束（最多四束）光沿边框顺时针匀速环绕；被指针放开的光束沿最后的运动方向继续走。
- **吸引**：指针进入边框 `attract` 像素范围（或在元素内部）时，领头光束沿较短的方向弹性移到离指针最近的边框点。尾巴长度随速度变化，停住时汇聚成对称的一团光，随指针沿边滑动、绕过转角；被吸引期间头部和它投下的光略微变亮。
- **分束**：点击时从离点击处最近的边框点分成两束，沿两侧赛跑（0.65 秒），在对侧汇合并把整圈边框点亮一次（0.56 秒），随后在汇合处重新聚成一束，顺时针继续环绕。

## 无障碍

- 元素本身不添加角色或标签，插槽内容保留自己的语义；画布为 `aria-hidden` 且不接收指针事件，点击会落到内容上。
- 元素内的键盘焦点会把光束吸引到获得焦点的控件，焦点与悬停一样醒目。这只是装饰，不是焦点环，请保留自己的 `:focus-visible` 样式。
- 减少动态效果时：显示一圈从 `color` 渐变到 `accent` 再回来的静态边框，并在离指针或焦点控件最近的位置直接显示一个柔和高光（没有移动过程）；点击不分束，`burst()` 不做任何事，`ane-beam-burst` 不会触发。

## 性能

- Canvas 2D，尺寸为元素加光晕边距（足够容纳头部投下的光，`26 + 10 × thickness` 像素），最高 2 倍设备像素比；只有元素尺寸变化（`ResizeObserver`）或 `radius` / `thickness` / `glow` 改变时才重建轮廓。
- 动画时每帧重绘底边框，以及每束光三遍的尾巴（雾光与光晕各 24 段、核心 48 段）和两个径向渐变（头部与投光），每束约 100 次短描边。
- 光晕会画到元素外面，但属于墨迹溢出（ink overflow）：内部画布层使用布局隔离（`contain: layout`），即使元素紧贴视口边缘，也不会给页面增加可滚动的溢出。
- 减少动态效果时只在有变化时绘制（指针目标、焦点或属性）。
- 每个元素在 window 上注册一个被动的 `pointermove` 监听，元素移除时注销。
