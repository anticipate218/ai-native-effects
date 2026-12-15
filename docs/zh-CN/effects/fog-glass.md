# 雾面玻璃 · `<ane-fog-glass>`

<img src="../../../site/public/media/fog-glass.gif" width="640" alt="雾面玻璃：夜里隔着起雾的窗户看到的冬季酒店首屏；光标擦开一条横带露出清晰的街灯，雾上写出 hello，字母下方有水滴流下，点击按钮后整块玻璃从下往上除雾，随后又重新起雾">

**透过起雾的窗户看到的首屏背景。** 用指针或手指擦玻璃，外面的景色就**清晰**地透进来；雾气会慢慢**重新凝结**，而且是斑驳、不均匀地回来。雾里有细小的**凝结水珠**，擦痕边缘有一圈会折光的**水痕**，擦痕下沿积起的**水滴**会走走停停地往下流，留下清晰的细痕。还可以用指尖在雾上**写字**，或像汽车前挡除雾一样从下往上**清空整块玻璃**。背景可以用你自己的图片，也可以用内置的夜景街道；你的内容始终在玻璃之上。

**[打开交互调参页 →](https://anticipate218.github.io/ai-native-effects/effects/fog-glass.html)** · [English](../../effects/fog-glass.md)（主文档）

## 安装与使用

```html
<!-- CDN，无需构建 -->
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/fog-glass.js"></script>

<ane-fog-glass style="min-height: 560px">
  <h1>Cold outside. Warm in here.</h1>
  <button id="book">Book a window seat</button>
</ane-fog-glass>

<!-- 自己的照片（需要 CORS）、更淡的雾、擦开后不再回雾 -->
<ane-fog-glass src="/img/harbour.jpg" alt="夜晚的港口" fog="0.75" regrow="0"></ane-fog-glass>
```

```ts
import 'ai-native-effects/fog-glass';

const glass = document.querySelector('ane-fog-glass')!;
await glass.write('hello');                               // 指尖在雾上写字
await glass.write('see you\nsoon', { y: 160, size: 64 }); // 两行，指定位置和字号
document.querySelector('#book')!.addEventListener('click', () => glass.defog()); // 除雾
glass.addEventListener('ane-fog-reveal', (e) => console.log(`已擦开 ${Math.round(e.detail.cleared * 100)}%`));
```

元素是占满宽度的块级元素，需要给它高度（`min-height`、`size` 或布局决定）。放进去的内容叠在玻璃上面，指针在内容上移动时同样会擦雾。

## 主要参数

| 属性 | 取值 | 默认 | 说明 |
| --- | --- | --- | --- |
| `src`、`alt` | URL、文字 | 程序化夜景 | 玻璃后面的画面（按 cover 铺满）。跨域图片需要 CORS。给了 `alt` 时画布作为图片朗读，否则是装饰。 |
| `fog` | `0`–`1` | `0.92` | 雾的浓度（`0` = 透明玻璃）。 |
| `tint` | 颜色 | `#cfd9e6` | 雾的颜色。 |
| `blur` | `2`–`60`（CSS px） | `18` | 磨砂模糊程度。 |
| `brush` | `8`–`160`（CSS px） | `34` | 擦拭半径。 |
| `wipe` | `hover` `drag` | `hover` | 鼠标是悬停就擦，还是按住才擦。触屏和手写笔始终是接触时擦。 |
| `regrow` | `0`–`120`（秒） | `7` | 擦开处重新起雾所需时间；`0` 表示保持清晰。 |
| `drips`、`beads` | `0`–`1` | `0.5`、`0.6` | 擦痕处流下水滴的频率；雾里凝结水珠的多少。 |
| `color`、`accent` | 颜色 | `#ffb347`、`#4fd1ff` | 程序化场景里的暖光和冷光。 |
| `threshold` | `0.05`–`1` | `0.5` | 擦开比例达到多少时触发 `ane-fog-reveal`。 |
| `quality` | `0.3`–`1` | `1` | 渲染分辨率（慢设备上会自动降低）。 |
| `speed` | `0`–`5` | `1` | 回雾与水滴的时间倍率（`0` 冻结它们，仍可擦拭）。 |
| `seed`、`motion`、`size` | | `5`、`auto`、`320px` | 场景种子、低动效、最小高度。 |

| 成员 | 说明 |
| --- | --- |
| `write(text, options?)` | 像指尖一样从左到右在雾上写字（`\n` 换行）。选项：`x`、`y`（CSS px，默认居中）、`size`（字号）、`font`（字体族，默认手写体）、`align`、`duration`（毫秒）。写完后 resolve。 |
| `defog(ms = 1600)` | 波浪形的边缘从下往上推进，清空整块玻璃。 |
| `fogUp(ms = 1200)` | 让整块玻璃重新起雾。 |
| `wipeAt(x, y, radius?)`、`wipePath(points, radius?)` | 用你自己的事件擦拭（元素内的 CSS px，`points` 为 `[x, y]` 数组）。 |
| `cleared` | 当前已擦开的比例，0–1。 |
| `dripCount`、`webgl` | 正在流动的水滴数；WebGL2 是否在运行。 |
| `ane-fog-reveal` | 擦开比例首次达到 `threshold` 时触发（回落到一半以下后重新生效），`detail.cleared` 为比例。 |

## 原理

- **GPU 上的雾密度场**：玻璃是一张低分辨率的密度纹理（每纹素 2 × 2 CSS px），每帧 ping-pong 更新。擦拭是两次指针采样之间的胶囊形笔刷，边缘略不规则；回雾速度受静态噪声调制，所以雾是一点点斑驳地回来的。每帧的增量远小于 8 位精度的一个台阶，因此用随机舍入（抖动）保证平均值正确。
- **磨砂与雾层**：场景是带 mipmap 的纹理。雾下只透过散射光：粗 mip 层上的抖动环形采样（磨砂）、让亮光变成柔光的大范围光晕，以及被场景照亮的 `tint` 色乳白雾层。擦开的地方显示清晰原图。
- **水**：雾密度的梯度标出擦痕边缘，那里视线被折偏几个像素，并在左上方来光处出现高光。水珠是两层哈希单元格，每颗水珠只待在自己的单元格里，所以每个像素每层只查一个单元。水珠和水滴都是小透镜：显示倒置放大的景象，边缘偏暗，带一点高光。
- **水滴**：水沿每道擦痕的下沿（以及写出的字母下方）聚集。每滴先停一会儿，再以「黏滞—滑动」的方式往下流：犹豫、突然滑一段、左右微摆、边走边损失体积，并擦出一条会重新起雾的细痕。
- **写字与除雾**：`write()` 用圆头粗笔画把文字渲染成遮罩，雾的更新阶段从左到右扫入；`defog()` 在从下往上推进的波浪前沿后面清空玻璃。CPU 端有一份粗网格镜像，执行同样的擦拭、回雾和扫入，`cleared` 与 `ane-fog-reveal` 读的就是它，不需要从 GPU 回读。
- **默认场景**用 Canvas 2D 绘制一次：带亮灯窗户的楼群和飘雪（清晰，擦开才看得到）、街道光晕与车灯光轨，以及前景失焦的街灯光斑。

## 无障碍与性能

- 不给 `alt` 时玻璃是装饰性的。你的内容仍是正常、可选中、可访问的 DOM，雾只是视觉效果，不依赖擦拭才能使用。
- 触屏：元素设置了 `touch-action: pan-y`，横向拖动擦雾，纵向滑动仍然滚动页面。想要任意方向都能擦，可以给它设置 `touch-action: none`（代价是在它上面无法滚动页面）。
- 低动效：没有水滴，`write()`、`defog()`、`fogUp()` 立即完成；擦拭（直接操作）和缓慢的回雾（淡入，不是位移）保留。
- 每帧两个小的更新阶段加一次全屏合成。渲染分辨率有上限（DPR ≤ 1.5，约 1.4 MP），软件渲染器上从一半分辨率起步，帧时间过长时逐级降低。雾完全稳定后停止渲染，直到有新的变化；离开视口时暂停。
- 不支持 WebGL2 时，显示带雾色的模糊场景，不能擦拭。
