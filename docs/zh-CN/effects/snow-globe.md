# 雪花玻璃球（`<ane-snow-globe>`）

木质底座上的玻璃雪花球，里面是一个小小的冬天。拿起来摇一摇，屋顶和雪地上的雪扬满整个球体，打着旋，几秒后慢慢落回，积在小屋、松树、金色数字或你自己的图片上。

![雪花玻璃球预览](../../../site/public/media/snow-globe.gif)

- **在线演示**：https://anticipate218.github.io/ai-native-effects/effects/snow-globe.html
- **系列**：UI FX
- **起始版本**：v0.31.0
- [English](../../effects/snow-globe.md)（主文档）

## 适用场景

- 节日与冬季首屏、礼品店页面：让人忍不住想动手的纪念品。
- 年度总结、周年纪念卡片：把年份做成金色数字（`figure="2027"`），或放进产品图（`src`）。
- 404、空状态页面里的季节彩蛋。

## 使用

```html
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/snow-globe.js"></script>

<ane-snow-globe plate="2026 冬" scene="cabin"></ane-snow-globe>
```

```ts
import 'ai-native-effects/snow-globe';

const globe = document.querySelector('ane-snow-globe')!;
globe.shake();                          // shake(0.4) 只轻轻晃一下
globe.addEventListener('ane-snow-globe-settle', () => console.log('雪落定了'));
globe.setAttribute('figure', '2027');   // 换成金色数字
globe.calm();                           // 雪立即归位
```

元素是块级的，宽 `--ane-size`（默认 360px），宽高比 5 : 6，球上方的空间就是可以提起的高度；背景透明，可以放在任意“桌面”上。

## 主要参数

| 属性 | 默认值 | 说明 |
| --- | --- | --- |
| `scene` | `cabin` | `cabin`（亮灯小屋、雪人、路灯）· `tree`（装饰圣诞树与礼物）· `pines`（松林）· `none` |
| `figure` | – | 最多 8 个大号金色字符，代替中景 |
| `src` | – | 放入自己的图片（同源或开启 CORS），透明 PNG / SVG 效果最好 |
| `plate` | `Let it snow` | 铜牌刻字（支持中文），空字符串则不显示铜牌 |
| `base` | `walnut` | 底座：`walnut` · `oak` · `ivory` · `onyx` |
| `flakes` / `glitter` | `900` / `0.07` | 雪片数量；金色亮片比例 |
| `ambient` | `0.6` | 静置后仍在飘落的雪，`0` 则完全静止 |
| `settle` | `7` | 猛摇一次后沉降所需秒数（2–30） |
| `snow` / `sky` / `glow` | `#ffffff` / `#23447a` / `#ffb252` | 雪色、球内夜空、窗灯颜色（亦可用 `--ane-snow` 等变量） |
| `intro` / `interactive` | 开 | `false` 关闭首次入场的小旋涡 / 关闭交互 |
| `label` / `seed` / `size` / `speed` / `motion` | | 无障碍名称、随机种子、宽度、速度倍率、减少动效 |

JavaScript：`shake()`、`calm()`、`energy`、`airborne`、`settled`、`globe`、`offset`；事件 `ane-snow-globe-shake`、`ane-snow-globe-settle`。手摇时，猛一甩或轻摇到约八分之一的雪扬起都会触发一次 `shake`，雪全部落定后触发 `settle`；同一手势在任何帧率下效果一致。

## 实现

- 天空、远山、雪地、树木和中景用 Canvas 2D 分层绘制一次；读回物体层的上沿轮廓作为落雪点，所以任何图片都能积雪。
- 每片雪有自己的归宿点；摇动时被抛向球内的随机位置，在整体旋转（按真实旋转平流，不会甩到玻璃壁上聚团）、涡流、扰动和重力下运动，水静下来后飘回原位，因此画面能完全复原，录制也能无缝循环。
- 拖拽用弹簧跟手，球的加速度传给雪：轻挪几乎不起雪，快速来回摇就是一场暴风雪；松手后落回桌面轻弹一下。
- WebGL2 先合成图层和雪片，再用球面通道画出玻璃：中心放大、边缘收缩偏冷并带轻微色散、菲涅尔反射、窗形高光和底部聚光。无 WebGL2 时退回 2D 绘制。

## 无障碍与性能

球体是带名称的按钮（Enter / 空格摇动，方向键推一下）；减少动效时不飘雪、不拖动，摇动只切换静态画面。实测（桌面 Edge）900 片雪摇动时每帧主线程约 0.2 ms（CPU 降速 4 倍约 0.7 ms），重绘场景 4–10 ms；分辨率上限 1.5 倍设备像素并按帧率自适应，离屏暂停。
