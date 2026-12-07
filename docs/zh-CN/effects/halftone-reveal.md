# 半调网点揭示 · `<ane-halftone-reveal>`

<img src="../../../site/public/media/halftone-reveal.gif" width="480" alt="半调网点揭示 预览">

给生成中或加载中的图片一个印刷式的揭示：画面先以半调网屏出现，网点逐渐膨胀，融合成由画面自身颜色组成的马赛克，最后还原为完整图像。它让「图片正在到来」成为一个有仪式感的步骤，而不是空白框突然跳成成品。

**[打开交互调参页 →](https://anticipate218.github.io/ai-native-effects/effects/halftone-reveal.html)** · [English](../../effects/halftone-reveal.md)（主文档）

## 适用场景

- 图像生成结果落地的那一刻。
- 用 `progress` 跟随真实进度（上传、扩散步数、流式解码）推进揭示。
- 需要一点出场感的头图或画廊图片；开启 `hover` 可以让用户透过网屏「偷看」。
- 不适合很小的缩略图：横向少于约 10 个网格时，网屏看起来只是噪点。

## 使用

```html
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/halftone-reveal.js"></script>
<ane-halftone-reveal src="/result.jpg" alt="黄昏时的灯塔"></ane-halftone-reveal>
```

```ts
import 'ai-native-effects/halftone-reveal';
```

不设置 `src` 时显示一张程序生成的航拍场景（用 `seed` 切换），适合做占位图和演示。

由应用自己驱动进度：

```ts
const el = document.querySelector('ane-halftone-reveal')!;
el.progress = 0;                     // 从此由应用驱动
onStep((done, total) => (el.progress = done / total));
el.addEventListener('ane-halftone-complete', () => console.log('已揭示'));
el.progress = null;                  // 回到自动播放（会重新开始）
```

## 主要参数

| 属性 | 默认值 | 说明 |
| --- | --- | --- |
| `src` | 程序生成场景 | 要揭示的图片。WebGL 路径要求同源或带 CORS。 |
| `alt` | `Halftone image` | 图片的无障碍描述，缺省时回退到 `label`。 |
| `progress` | （不设置） | `0`–`1`。设置后由应用驱动（平滑趋近该值）；不设置则自动播放。 |
| `duration` | `2600` | 自动播放揭示时长（毫秒）。 |
| `delay` | `400` | 自动播放前在网屏状态停留的时间（毫秒）。 |
| `loop` | 关 | 循环自动播放，每轮在完整图像上停留 1.8 秒。 |
| `cell` | `10` | 网格间距，CSS 像素，`3`–`80`。 |
| `angle` | `45`（`cmyk` 为 `0`） | 网屏角度（度）。 |
| `shape` | `dot` | 网点形状：`dot` / `line` / `square`。 |
| `ink` | `mono` | `mono` 单色油墨；`duotone` 以 `color` 为墨、`accent` 为纸；`color` 用画面自身颜色、深色纸；`cmyk` 四色印刷网屏。 |
| `softness` | `0.15` | 网点边缘柔和度，`0`–`1`。 |
| `background` | `#f4f1ea`（`color` 为 `#0e0f13`，`duotone` 为 `accent`） | 纸张颜色。 |
| `color` | `#16161a` | `mono` / `duotone` 的油墨颜色。 |
| `accent` | `#ff4f7b` | `duotone` 的第二种墨（即纸色）。 |
| `hover` | 关 | 在指针下方揭示一个柔和的圆形区域。 |
| `radius` | `120` | 悬停区域半径，CSS 像素，`10`–`2000`。 |
| `ratio` | 图片自身比例，否则 `16/9` | 宽高比，支持 `16/9`、`4:3`、`1.5`，限制在 `0.25`–`6`。 |
| `seed` | `7` | 程序生成场景的种子（仅在没有 `src` 时生效）。 |
| `size` | `100%` | 宽度；高度由宽高比决定。 |
| `speed` | `1` | 时间倍率 `0`–`5`，同时缩放 `duration` 和 `delay`。 |
| `motion` | `auto` | `auto` / `reduce` / `full`；`auto` 跟随系统「减少动态效果」设置。 |

属性与方法：`progress`（设为 `null` 会移除属性并重新自动播放）、只读 `value`（当前显示的揭示程度）、只读 `webgl`（是否走 WebGL 路径）、`replay()`（重新开始自动播放并重新触发完成事件）。

事件：`ane-halftone-complete`，detail 为 `{ ink }`，在显示的揭示程度到达 `1` 时触发，可冒泡并穿透 Shadow DOM。

CSS 变量：`--ane-size`（宽度，默认 `100%`）、`--ane-halftone-radius`（圆角，默认 `14px`）。

## 无障碍

- 画布为 `role="img"`，无障碍名称取 `alt`（否则 `label`，再否则 "Halftone image"）。
- 一个视觉隐藏的 `role="progressbar"`（标签 "Image reveal"）以 `0`–`100` 报告揭示进度。
- 减少动态效果时：自动播放直接显示完整图像，`progress` 无缓动直接跳变，悬停区域直接出现或消失；`ane-halftone-complete` 仍会触发。

## 性能

- WebGL2，每帧一个全屏三角形、一次绘制调用；只有揭示值、悬停区域或属性变化时才重绘；揭示完成且空闲时不再重绘（元素在屏幕内时每帧的检查仍在运行）。
- 图片只上传一次，生成 mipmap 纹理。程序场景按显示宽度烘焙一次（按 512 像素向上取整，512–4096，并受 `MAX_TEXTURE_SIZE` 限制），只有元素变大超过烘焙尺寸时才重新烘焙。
- 绘制缓冲跟随元素尺寸，最高 2 倍设备像素比。
- 不支持 WebGL2 时回退到 2D 画布：用约 160 像素宽的图片采样绘制不旋转的圆点网屏，再淡入原图，此时忽略 `shape`、`angle`、`softness` 和 `cmyk`；没有 `src` 时淡入的是一张纯渐变，而不是程序生成场景。未开启 CORS 的跨域图片也走这条路径，只做淡入。
