# 铝膜气球字 · `<ane-foil-balloons>`

<img src="../../../site/public/media/foil-balloons.gif" width="480" alt="铝膜气球字预览">

把数字和单词做成系着缎带的铝膜气球，就是跨年和生日派对上那种金色数字气球。每个字都从轮廓「充气」而成：热封的扁边、聚拢的褶皱、几道长折痕，铝膜反射着随指针转动的摄影棚灯光。气球轻轻漂浮，会一个接一个鼓起来，也能放掉气变成皱巴巴的空袋；可以拂过它们、戳出一个凹坑，或把某一个拖开再松手弹回去。

**[打开交互调参页 →](https://anticipate218.github.io/ai-native-effects/effects/foil-balloons.html)** · [English](../../effects/foil-balloons.md)（主文档）

## 适用场景

- 新年、生日、周年庆首屏：金色的年份、年龄或名字。
- 里程碑与发布：全息或品牌色的 `★100K★`、`1ST`、`WE'RE OPEN`。
- 倒计时的收尾：先保持空瘪（`inflate="0"`），零点时调用 `inflate()`。

## 使用

```html
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/foil-balloons.js"></script>

<ane-foil-balloons text="2027"></ane-foil-balloons>
```

```ts
import 'ai-native-effects/foil-balloons';

const party = document.querySelector('ane-foil-balloons')!;
party.deflate();                                  // 一个接一个瘪下去
setTimeout(() => party.inflate(), 1500);          // 再充满
party.poke(0);                                    // 戳第一个气球
party.setAttribute('text', '2028');               // 只有变化的那个重新充气
```

元素是 `display: block`，宽 `--ane-size`（默认 100%），高宽比 16 / 9（可用 CSS 设 `height`）。背景透明：放在自己的底色上，并把 `ambient` 设成同一颜色，反射才像在同一个房间里。

## 主要参数

| 属性 | 默认值 | 说明 |
| --- | --- | --- |
| `text` | `2027` | 最多 16 个字符。A–Z、0–9、`! ? & + - ♥ ★` 是专门造型的气球，其他字符（如「福」）用系统最粗字体；<code>&#124;</code> 或换行分行 |
| `color` | `gold` | `gold` `silver` `rose` `champagne` `sapphire` `ruby` `emerald` `pink` `onyx` `holo` 或任意 CSS 颜色；逗号分隔时逐字循环 |
| `ribbon` | `match` | 缎带颜色；`none` 去掉缎带，气球更大 |
| `ambient` | `#2b1d45` | 铝膜反射的房间颜色，与背景一致最自然 |
| `inflate` | 自动 | `0` 空瘪 – `1` 充满；不设置时首次出现自动鼓起 |
| `intro` | 开 | `false` 跳过首次鼓起 |
| `float` / `crinkle` | `1` / `1` | 漂浮与转动幅度；褶皱、折痕和瘪态切面的强度（`0`–`2`） |
| `shadow` / `gap` | `0.3` / `5` | 投影强度；字间距（字高 127 单位） |
| `interactive` | 开 | `false` 时忽略指针 |
| `label` | 文字内容 | 无障碍名称 |
| `seed` / `size` / `speed` / `motion` | `3` / `100%` / `1` / `auto` | 倾角与褶皱种子、宽度、时间倍率、减少动态效果 |

## JavaScript 接口与事件

- `inflate()`、`deflate()`、`toggle()`：依次充气或放气（等同设置 `inflate`）。
- `poke(index?, u?, v?, strength?)`：在纹理坐标 `(u, v)` 处戳凹第 `index` 个气球（默认随机）并把它弹开。
- `state`（`inflated` / `deflated` / `inflating` / `deflating`）、`inflation`（平均充气量）、`balloons`（每个气球的字符与元素内位置、尺寸，可用来贴标注）、`webgl`、`frames`。
- 事件 `ane-foil-balloons-change`（`detail: { state }`）与 `ane-foil-balloons-poke`（`detail: { index, char }`）。

## 实现要点

- **字形**：自制单线「气球字体」用粗圆头笔画绘制（爱心和星星是实心形状），各平台一致。
- **充气**：字形覆盖图经精确距离变换留出扁平的热封边，边内由粗到细求解 `∇²u = −2`，高度取 `√u`，直笔画的截面正好是半圆；爱心这类大形状做柔和限高。褶皱从封边向内聚拢，几道长折痕横过表面，瘪态是 Worley 折痕构成的切面。法线斜率预先算好存入浮点纹理。
- **铝膜**：着色器让斜率随气球滚转、偏航、俯仰，把视线反射进程序化摄影棚（柔光箱、亮顶棚、地面映房间色），以金属色做菲涅尔反射；反射方向变化快的地方加宽柔光箱边缘（热封压痕不会闪成白点），再做色调映射。模糊后的轮廓投下柔和阴影。
- **运动**：漂浮以 10 秒为周期；拂动、拖拽、戳击作用在轻阻尼弹簧上，放气时阻尼增大；相邻气球互相推开。元素的边框是一面墙：拖动或回弹的气球停在边缘，不会被切掉。缎带是从绳结向下逐段约束的 Verlet 链（长度精确，按 Müller 等人 2012 做速度修正），并记得自己的卷曲。

## 无障碍与低动效

- 整组气球是以文字（或 `label`）命名的图片，画布对辅助技术隐藏；戳、拖只是装饰性互动。
- 减少动态效果时：直接充满、不漂浮、忽略拂动和拖拽，充放气瞬间切换；没有变化时不再重绘。

## 性能

- 一张 WebGL2 画布、每个气球一个纹理四边形，每帧主线程约 0.1–0.25 ms（调参页实测，含软件渲染）。
- 气球表面每个字形只生成一次（首屏尺寸每个几十毫秒）并缓存。
- 分辨率上限 1.5 倍设备像素，软件渲染起步更低、帧率不足时再降；离屏暂停，静止后不重绘。没有 WebGL2 时用 2D 画出带金属渐变的平面字。

## 致谢

灵感来自跨年、生日派对上的金色铝膜数字气球，以及当下设计画廊里的「铬面 / 气球字」风格。实现完全原创，详见 [CREDITS](../../CREDITS.md)。
