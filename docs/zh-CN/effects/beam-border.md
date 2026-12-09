# 光束边框 · `<ane-beam-border>`

<img src="../../../site/public/media/beam-border.gif" width="480" alt="光束边框 预览">

一束带彗尾的光沿任意卡片或按钮的圆角边框环绕。它沿按弧长参数化的轮廓移动，转角处也保持相同的屏幕速度。指针（或键盘焦点）靠近时，光束会弹性地吸附到边框上最近的点并跟随；点击后一分为二，沿两侧赛跑，在对侧汇合处闪光。它标出屏幕上那个「正在运行、正在忙或值得操作」的元素，不需要额外的加载图标，也不改变布局。

**[打开交互调参页 →](https://anticipate218.github.io/ai-native-effects/effects/beam-border.html)** · [English](../../effects/beam-border.md)（主文档）

## 适用场景

- 正在「思考」的卡片：智能体步骤、执行中的工具调用、仍在流式输出的回复。
- 定价表或空状态里的主行动按钮，指针吸引让悬停有回馈。
- 用分束闪光确认对卡片的点击（监听 `ane-beam-burst`）。
- 不适合密集的列表或表格：多束光同时运动会争抢注意力，每个视图用一个即可。

## 使用

```html
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/beam-border.js"></script>
<ane-beam-border radius="12">
  <button class="cta">Get started</button>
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
```

## 主要参数

| 属性 | 默认值 | 说明 |
| --- | --- | --- |
| `color` | `--ane-primary`，否则 `#7c5cff` | 光束头部颜色。 |
| `accent` | `--ane-accent`，否则 `#5ef2ff` | 尾部颜色；尾巴从 `color` 渐变到 `accent`。 |
| `track` | `rgba(255,255,255,0.08)` | 光束下方的静态边框颜色，`none` 隐藏。 |
| `radius` | 宿主的 `border-radius`，否则 `16` | 圆角，CSS 像素，`0`–`999`，不超过短边的一半。 |
| `thickness` | `2` | 线宽，CSS 像素，`0.5`–`8`；头部光晕最宽约为线宽的 4.5 倍。 |
| `length` | `0.28` | 尾巴长度占周长的比例，`0.05`–`0.9`。 |
| `beams` | `1` | 环绕的光束数量 `1`–`4`，均匀分布；分束时固定为两束。 |
| `attract` | `120` | 指针吸引半径（从边框算起），CSS 像素，`0`–`2000`；指针在元素内部时始终吸引；`0` 关闭跟随（指针和焦点）。 |
| `burst` | `on` | `on` / `off`，点击时是否分束。 |
| `speed` | `1` | 时间倍率；为 `1` 时每 4 秒绕边框一圈。 |
| `motion` | `auto` | `auto` / `reduce` / `full`；`auto` 跟随系统「减少动态效果」设置。 |

属性与方法：`burst(at?)` 从弧长比例 `at`（`0`–`1`，从上边起点顺时针计）分束，省略时从领头光束的位置分束，减少动态效果或尚未布局时不做任何事；只读 `bursting`，分束进行中为 `true`（`speed=1` 时约 0.9 秒）。

事件：`ane-beam-burst`，detail 为 `{ at }`，在点击或调用 `burst()` 分束时触发，`at` 为起点的 `0`–`1` 比例，可冒泡并穿透 Shadow DOM。

CSS 变量：`--ane-beam-radius`（未设置 `radius` 时的宿主圆角，默认 `16px`；`radius` 会写入此变量）。Part：`content`（插槽内容的外层容器）。

## 无障碍

- 元素本身不添加角色或标签，插槽内容保留自己的语义；画布为 `aria-hidden` 且不接收指针事件，点击会落到内容上。
- 元素内的键盘焦点会把光束吸引到获得焦点的控件，焦点与悬停一样醒目。这只是装饰，不是焦点环，请保留自己的 `:focus-visible` 样式。
- 减少动态效果时：显示一圈从 `color` 渐变到 `accent` 再回来的静态边框，并在离指针或焦点控件最近的位置直接显示一个柔和高光（没有移动过程）；点击不分束，`burst()` 不做任何事，`ane-beam-burst` 不会触发。

## 性能

- Canvas 2D，尺寸为元素加光晕边距，最高 2 倍设备像素比；只有元素尺寸变化（`ResizeObserver`）或 `radius` / `thickness` 改变时才重建轮廓。
- 动画时每帧重绘底边框，以及每束光两遍（光晕 + 核心）共 48 段短描边的尾巴和一个径向渐变头部；四束光约为每帧 400 次描边。
- 减少动态效果时只在有变化时绘制（指针目标、焦点或属性）。
- 每个元素在 window 上注册一个被动的 `pointermove` 监听，元素移除时注销。
