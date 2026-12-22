# 串灯 · `<ane-string-lights>`

<img src="../../../site/public/media/string-lights.gif" width="480" alt="串灯预览">

挂在夜景首屏上方的节日串灯。灯泡挂在真实的绳索物理模拟上，随微风摆动；几串灯分布在不同深度，像透过镜头看到的一样，远处的灯串虚化成光斑，`focus` 可以像摄影机「拉焦」一样在远近之间平滑切换。用指针拂过灯串、把电线拉下来再松手，或者轻点灯泡「拨」一下（附近的灯泡会像接触不良一样闪几下）。打开电源时电流沿每串灯依次跑过，每根灯丝从暗红慢慢升到暖白；关掉时灯丝反过来冷却熄灭。你自己的内容叠在最上层。

**[打开交互调参页 →](https://anticipate218.github.io/ai-native-effects/effects/string-lights.html)** · [English](../../effects/string-lights.md)（主文档）

## 适用场景

- 夜景 / 节日首屏：冬季夜市、屋顶酒吧、露天影院、婚礼和花园派对。灯是氛围，标题放在灯下。
- 季节性落地页和倒计时页；`curtain`（灯帘）布局适合做安静的整页背景。
- 让开关有意义：把 `power` 绑到「开灯」开关、营业状态，或倒计时结束的那一刻。

## 使用

```html
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/string-lights.js"></script>

<ane-string-lights style="min-height: 560px">
  <h1>Meet me under the lights.</h1>
  <a href="/visit">Plan your evening</a>
</ane-string-lights>
```

```ts
import 'ai-native-effects/string-lights';

const lights = document.querySelector('ane-string-lights')!;
lights.switchOff();                          // 灯丝变红后熄灭
setTimeout(() => lights.switchOn(), 1200);   // 电流沿灯串依次点亮
lights.setAttribute('focus', '1');           // 拉焦到远处的灯串
lights.pluck(320, 90, 1.5);                  // 拨动离 (320, 90) 最近的灯串
```

元素是 `display: block`、宽 100%、最小高度 `--ane-size`（360 px）。默认背景是深色夜空渐变，在元素上设置 `background` 即可换成自己的背景（灯画在透明画布上）。里面的内容叠在灯的上层，链接、按钮照常可用：从链接、按钮或表单控件上开始的按压不会抓住电线。

## 主要参数

| 属性 | 默认值 | 说明 |
| --- | --- | --- |
| `layout` | `canopy` | `canopy`：横跨顶部的悬垂灯串（最近的一串垂得最深，后面的交叉或高挂）；`curtain`：从顶边垂下的灯帘（中间短、两边长，给标题留出位置） |
| `bulb` | canopy 为 `globe`，curtain 为 `fairy` | `globe` 透明球泡（螺旋灯丝）、`edison` 琥珀色爱迪生灯泡（鼠笼灯丝）、`fairy` 铜线上的小 LED |
| `color` | `#ffb35c` | 灯光颜色；写多个颜色（逗号分隔）就是沿灯串交替的彩灯 |
| `wire` | 黑色（fairy 为铜色） | 电线颜色 |
| `strings` | canopy `4`，curtain 按宽度 | 灯串（灯帘为条数）数量，第一串最近，其余依次更远 |
| `bulb-size` / `spacing` | 按宽度 | 最近一串灯泡的直径和间距（px），远处的按距离缩小 |
| `sag` | `1` | 下垂程度（灯帘：长度），`0`–`2` |
| `focus` | `0` | 对焦深度：`0` 最近的一串，`1` 最远的一串；修改时平滑拉焦（临界阻尼，约一秒） |
| `blur` | `1` | 光圈：失焦的灯扩散成光斑的程度，`0` 全部清晰 |
| `glow` / `sway` | `1` / `1` | 灯泡光晕与空气中的暖色光雾；环境微风（`0` 静止，但仍响应指针） |
| `pattern` | `steady` | `steady` 稳定发光（极轻微的闪动）、`twinkle` 随机闪烁、`chase` 跑马灯（每三个一组）、`wave` 沿灯串滚动的亮度波 |
| `power` | `on` | 打开时电流沿灯串依次点亮（个别灯泡会先闪一两下），灯丝从红升到暖白；`off` 时冷却熄灭。LED 几乎瞬间开关 |
| `interactive` | 开 | 设为 `false` 时不响应指针 |
| `label` | 无 | 给辅助技术的描述（`role="img"`）；不设置时画布是装饰性的 |
| `seed` / `size` / `speed` / `motion` | `7` / `360px` / `1` / `auto` | 布局种子、最小高度、微风和灯光图案的时间倍率（你的触碰、开关和拉焦按真实时间进行）、减少动态效果 |

## JavaScript 接口与事件

- `switchOn()`、`switchOff()`、`toggle()`：开关电源（等同于设置 `power`）。
- `pluck(x?, y?, strength?)`：拨动离 `(x, y)`（元素内 CSS 像素，默认最近一串的中点）最近的灯串，`strength` 0–3。
- `power`、`lit`（全部灯泡的平均亮度 0–1）、`swinging`（被触碰的灯串是否还在摆动）、`focusDepth`（当前对焦深度）、`bulbCount`、`stringCount`、`bulbs`（每个灯泡的位置 `x`、`y`、所在灯串的深度 `z` 和亮度 `light`）。
- 事件 `ane-string-lights-change`：每次开关电源时触发，`detail: { power }`。

## 实现要点

- **绳索**：每串灯是 Verlet 绳（两端固定；灯帘只固定顶端），球泡作为摆锤挂在电线上，并把电线往下坠一点，所以灯泡摆动有跟随感。长链在少量迭代下会被自重拉长，因此每个质点还拴在固定端上（长程约束，Kim 等人 2012）。初始化时绳子先静置到精确的平衡姿态，触碰后摆动、衰减，再精确归位并停止模拟。
- **微风**：环境摆动不进入物理模拟，而是叠加在绳子上的驻波模态和沿灯串传播的灯泡摆动；所有环境运动和灯光图案每 12 秒严格重复一次，录制可以无缝循环。
- **镜头**：灯串分布在 1–3 倍距离上，屏幕尺寸按 1/距离缩放，弥散圆按薄透镜 `|1/d − 1/d_focus|` 计算；清晰的灯泡用精灵图绘制（灯座、带反光的透明玻璃、发光的玻璃和白热灯丝），失焦后变成边缘略亮的光斑圆盘，越大越暗、越暗越偏橙。
- **灯丝**：亮度随温度变化（`heat^2.2`），温度按指数曲线跟随电流（升温 85 ms，降温 110 ms），低温时叠加暗红的余辉层。
- **Canvas 2D**：所有图形都由按尺寸和颜色预先画好的精灵图叠加而成；画布分辨率上限 1.5 倍设备像素，帧率不足时自动降低分辨率。

## 无障碍与低动效

- 画布默认对辅助技术隐藏；设置 `label` 后作为带名称的图片。内部内容照常可访问。
- 减少动态效果时：没有微风和灯光图案（稳定发光），开关和拉焦直接切换，指针不会带动任何东西；没有变化时不再重绘。

## 致谢

灵感来自 motionsites.ai 公开画廊中「串灯首屏」的方向和浅景深的夜景串灯摄影。实现完全原创，详见 [CREDITS](../../CREDITS.md)。
