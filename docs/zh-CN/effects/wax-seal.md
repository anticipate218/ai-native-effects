# 火漆印章（`<ane-wax-seal>`）

用 WebGL2 渲染的光泽浇铸火漆：黄铜印模把带倒角的字母和边框纹样压进蜡里，蜡面映出跟随指针移动的摄影柔光箱；点击（或按回车 / 空格）印章会裂成三瓣，还能熔回一滴熔融的蜡，再重新盖印。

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

监听拆封：

```ts
const seal = document.querySelector('ane-wax-seal')!;
seal.addEventListener('ane-wax-seal-change', (e) => {
  if ((e as CustomEvent<{ state: string }>).detail.state === 'broken') openInvitation();
});
```

## 属性说明

| 属性 | 可选值 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `monogram` | 1–3 个字符 | `A` | 刻在印模中央的字母或符号。 |
| `motif` | `wreath` · `ring` · `star` · `none` | `wreath` | 字母外圈的纹样：月桂花环 / 珠串环 / 放射星芒 / 无。 |
| `state` | `molten` · `stamped` · `broken` | `stamped` | 印章状态（熔融蜡滴 / 已盖印 / 碎裂）。 |
| `color` | 任意 CSS 颜色 | `#8f1d24` | 火漆颜色。 |
| `accent` | 任意 CSS 颜色 | `#e4b96b` | 凸起纹样上金属描金的颜色。 |
| `gold` | `0`–`1` | `0.45` | 凸起纹样上的描金量。 |
| `gloss` | `0`–`1` | `0.68` | 蜡面光泽：越高，柔光箱的反光越锐利、越亮。 |
| `duration` | `100`–`4000` ms | `650` | 盖印、熔化与碎裂过渡的时长。 |
| `interactive` | `true` · `false` | `true` | 指针控制光源、按压反馈，点击 / 回车 / 空格盖印或拆封（此时宿主元素就是一个按钮）。 |
| `seed` | `0`–`9999` | `1` | 随机种子，决定蜡液轮廓与裂纹走向。 |
| `quality` | `0.3`–`1.5` | 自动 | 渲染分辨率倍率（帧慢时自动降档）。 |
| `label` | 字符串 | 自动 | 无障碍标签（默认如「Wax seal V, sealed」）。 |
| `size` | CSS 长度 | `220px` | 宽高尺寸（`--ane-size`）。 |
| `speed` | `0`–`5` | `1` | 动画时间倍率。 |
| `motion` | `auto` · `reduce` · `full` | `auto` | 低动效模式覆盖。 |

## JavaScript API 与事件

- `el.stamp()`：压下印模，熔融的蜡滴被压平成盖好的印章。
- `el.break()`：裂成三瓣（`state="broken"`）。
- `el.reset()`：印章（或碎片）熔回一滴熔融的蜡（`state="molten"`）。
- `el.state`、`el.webgl`、`el.frames`：实时状态；`el.stamped` 与 `el.cracked` 是过渡进度（0–1）。
- `ane-wax-seal-change`：点击、回车或空格改变状态时触发，`detail` 为 `{ state }`；顺序为 熔融 → 盖印 → 碎裂 → 盖印。

## 实现原理

- **印模**：先用 Canvas 2D 清晰地画出印面（512 × 512），再用精确的欧氏距离变换生成高度图（陡峭的侧壁圆滑过渡到平整、略微隆起的顶面），附带一份大半径模糊用于凹槽阴影，以 RG16F 纹理加盒式滤波的 mip 链上传。
- **蜡面**：一个片元着色器计算蜡的高度（熔融时是一片透镜状的蜡滴；盖印后是被挤出的、带细微流纹的唇边，中间是圆形印模压痕，纹样凸起），用相隔一个设备像素的中心差分求法线，再按产品摄影的方式打光：主柔光箱和较暗的辅光经菲涅尔反射、室内环境反光、包裹式漫反射与薄蜡处的透光、凹槽与印模内壁的遮蔽，以及凸起纹样顶面的描金。
- **指针就是灯**：主光从指针所在的方向照来、高度固定，指针绕着印章移动时，反光沿唇边和倒角滑动，而平坦的印面不会变成一面镜子。
- **熔化**：熔化时浮雕改从越来越模糊的 mip 层读取，同时高度沉入蜡滴，所以纹样是软化、流走，而不是淡出。
- **碎裂**：三条带尖锐折角的裂纹把印章分开；每块碎片沿自己的角平分线向外滑开并略微转动，断口有倒角，并各自投下接触阴影和投影，裂缝里露出下面的纸（或丝带）。
- 画面不变时停止绘制；慢设备会自动降低分辨率。

## 无障碍与低动效

- `interactive` 时宿主元素带 `role="button"`、`tabindex="0"` 和类似「Wax seal V, sealed」的 `aria-label`（你自己设置的 `role`、`tabindex`、`aria-label` 会保留）；回车和空格与点击一样推进状态。画布带 `role="img"` 和同样的标签，可用 `label` 覆盖。
- 在 `prefers-reduced-motion: reduce` 或 `motion="reduce"` 下，状态立即切换，指针移动不触发重绘。
- 不支持 WebGL2 时改画一枚静态的 Canvas 2D 印章。
