# 火漆印章（`<ane-wax-seal>`）

基于 WebGL2 的 3D 浇铸火漆印章组件：不规则蜡液边缘、黄铜印模浮雕、次表面散射、高光金属描金、交互式灯光跟随，以及点击后的三瓣脆性碎裂效果。

![火漆印章预览](../../../site/public/media/wax-seal.gif)

- **在线调参页**：https://anticipate218.github.io/ai-native-effects/effects/wax-seal.html
- **系列**：UI FX
- **始于版本**：v0.27.0

## 安装与使用

```html
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/wax-seal.js"></script>

<ane-wax-seal monogram="V" motif="wreath" color="#8f1d24" accent="#e4b96b"></ane-wax-seal>
```

或通过 ES 模块引入：

```ts
import 'ai-native-effects/wax-seal';
```

## 属性说明

| 属性 | 可选值 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `monogram` | 1–3 个字符 | `A` | 印章中央的浮雕字母或符号。 |
| `motif` | `wreath` · `ring` · `star` · `none` | `wreath` | 印模边框纹样（月桂花环 / 双珠环 / 放射星芒 / 无）。 |
| `state` | `molten` · `stamped` · `broken` | `stamped` | 印章状态（熔融蜡滴 / 已盖印 / 碎裂）。 |
| `color` | 任意 CSS 颜色 | `#8f1d24` | 火漆主体颜色。 |
| `accent` | 任意 CSS 颜色 | `#e4b96b` | 凸起浮雕上的金属描金颜色。 |
| `gold` | `0`–`1` | `0.45` | 浮雕描金强度。 |
| `gloss` | `0`–`1` | `0.68` | 蜡面光泽度。 |
| `duration` | `100`–`4000` ms | `650` | 盖印与碎裂过渡时长。 |
| `interactive` | `true` · `false` | `true` | 是否启用指针灯光跟随、按压反馈与点击切换状态。 |
| `seed` | `0`–`9999` | `1` | 随机种子，决定蜡液边缘形态与裂纹角度。 |
| `quality` | `0.3`–`1.5` | 自动 | 渲染分辨率倍率（慢帧自动降档）。 |
| `label` | 字符串 | 自动 | 画布的无障碍 `aria-label`。 |
| `size` | CSS 长度 | `220px` | 宽高尺寸（`--ane-size`）。 |
| `speed` | `0`–`5` | `1` | 动画时间倍率。 |
| `motion` | `auto` · `reduce` · `full` | `auto` | 低动效模式覆盖。 |

## JavaScript API 与事件

- `el.stamp()`：过渡到已盖印状态（`stamped`）。
- `el.break()`：碎裂为三块蜡片（`broken`）。
- `el.reset()`：重置为熔融蜡滴（`molten`）。
- `el.state`、`el.stamped`、`el.cracked`、`el.webgl`、`el.frames`：只读状态属性。
- `ane-wax-seal-change`：点击切换状态时触发，`detail` 为 `{ state }`。

## 无障碍与低动效

- 画布自带 `role="img"` 与描述字母和状态的 `aria-label`（可通过 `label` 自定义）。
- 在 `prefers-reduced-motion: reduce` 或 `motion="reduce"` 下，状态切换立即完成，指针移动不触发重绘。
- 浏览器不支持 WebGL2 时自动降级为静态 Canvas 2D 印章。
