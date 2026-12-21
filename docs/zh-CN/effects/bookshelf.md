# 书架 · `<ane-bookshelf>`

<img src="../../../site/public/media/bookshelf.gif" width="480" alt="书架预览">

木书架上立着一排真正的 3D 书（纯 DOM + CSS 3D 变换）。悬停时书会往外探一点；点击（或回车）就像用手指勾住书脊顶部把书取下：书滑出书架，旁边的书倒进空位、靠在下一本书上停住，取下的书转过封面朝向你、放大并翻开到第一页。这一页就是你自己的 HTML，链接、按钮、表单都能直接用。按 Esc、点关闭按钮或点书旁边的空白处，书会放回原位，倒下的邻书也会被推回立直。

**[打开交互调参页 →](https://anticipate218.github.io/ai-native-effects/effects/bookshelf.html)** · [English](../../effects/bookshelf.md)（主文档）

## 适用场景

- 书店的店员推荐、出版社书目、书单或图书馆：每本书翻开就是简介、价格和「加入购物袋」。
- 作品集 / 案例索引：每个项目是一本有自己书脊和封面的书。
- 课程、文档、年报等「多卷本」式的展示。

## 使用

```html
<script type="module" src="https://anticipate218.github.io/ai-native-effects/cdn/effects/bookshelf.js"></script>

<ane-bookshelf label="店员推荐" plate="Marginalia">
  <article data-title="Salt & Ember" data-author="Kofi Adebayo" data-color="#1f4a3c" data-style="leather">
    <h3>Salt & Ember</h3>
    <p>沿着海岸的四十道菜谱。</p>
    <a href="/books/salt-and-ember">了解更多</a>
  </article>
  <!-- …每本书一个元素 -->
</ane-bookshelf>
```

## 书的属性（写在每个子元素上）

| 属性 | 默认值 | 说明 |
| --- | --- | --- |
| `data-title` / `data-author` | 第一个标题 / 无 | 书脊上印书名（一行或两行，自动缩放）和作者姓氏（放得下才印），封面印全名 |
| `data-color` / `data-ink` | 按 `seed` / 自动 | 布面颜色和烫字颜色（深色布面默认烫金） |
| `data-style` | 按 `seed` | 装帧：`cloth` 烫金布面、`leather` 竹节皮面、`jacket` 双色护封、`paper` 平装 |
| `data-motif` | 按 `seed` | 封面图案：`sun` `moon` `waves` `peaks` `rings` `star` |
| `data-cover` | 无 | 用图片作封面 |
| `data-width` / `data-height` | 按 `seed` | 书脊厚度（px）、相对高度（0.6–1） |

## 书架属性

| 属性 | 默认值 | 说明 |
| --- | --- | --- |
| `book-height` | 元素高度的一半 | 最高的书的高度；窄屏时整排自动缩小 |
| `open-scale` | `1.5` | 翻开的书放大多少（会自动限制在放得下的范围内；窄屏只保证右页放得下） |
| `duration` | `1500` | 取书并翻开的毫秒数（放回去快约 15%） |
| `tilt` / `parallax` | `9` / `0.5` | 镜头俯角（度）；书架随指针转动的程度 |
| `lean` / `bookends` | `on` / `on` | 邻书是否倒进空位；两端是否有铸铁书立 |
| `plate` | 无 | 每本书封面内侧「藏书票」（Ex libris）上的名字 |
| `wall` / `wood` / `foil` | 墨绿 / 胡桃木 / 金 | 主题色（等同 `--ane-shelf-wall`、`--ane-shelf-wood`、`--ane-shelf-foil`） |
| `open` | 无 | 打开第几本（写在 HTML 里时直接打开、无动画） |
| `label` / `seed` | `Bookshelf` / `3` | 书架的无障碍名称；没写 `data-*` 的书按种子生成外观 |
| `size` / `speed` / `motion` | `440px` / `1` / `auto` | 高度、速度倍率、低动效设置 |

JS：`open(index)`、`close()`、`toggle(index)`；只读 `state`（`closed` · `opening` · `open` · `closing`）、`openIndex`、`progress`、`books`、`leans`；事件 `ane-bookshelf-change`（`detail: { index, state }`）。

## 实现要点

- **一条路径、两个方向**：一个进度值驱动整个动作，各阶段相互重叠、中间不停顿：勾住书脊（书绕底边前倾）→ 滑出 → 抬起、转身让封面朝向你并放大 → 封面翻开并轻微回弹。放回就是倒着走同一条路径。
- **真实的几何**：每本书由书脊、顶部书口、前切口、封底、带铰链的封面（内侧是衬页）和第一页组成；书排、搁板、书柜内侧的阴影和书立都在同一个 `preserve-3d` 世界里，镜头略微俯视；每个面按法线和左上方的灯计算明暗，书转动时明暗跟着变化。
- **物理的倒书**：取出的书离开书架后，邻书像刚体一样绕底角倒下，书角碰到下一本书（或侧面搭在较矮的书立顶角上）时停住并轻轻一弹；放回的书会把它推回立直。
- **3D 中的清晰文字**：Chrome 按 3D 图层自身的 CSS 尺寸栅格化，把小书放大会让内页文字发糊。所以每本书都按「翻开时的大小」搭建，放在书架上时再缩小，翻开后的内页按 1:1 绘制。
- **书脊排版**：先量再排：一行放得下就一行；厚书脊排两行；否则缩小字号；作者姓氏放不下就不印，绝不出现省略号截断。

## 无障碍

- 书架是带名称的列表，每个书脊是真正的 `<button>`（名称为书名和作者），带 `aria-expanded` 和指向内页的 `aria-controls`；只有一个书脊在 Tab 顺序中，方向键、Home、End 在书架上移动。
- 用键盘打开（或焦点在书架内时打开）会把焦点移到内页；Esc 或关闭按钮放回书并把焦点还给书脊。合上的内页对辅助技术隐藏。
- 低动效：书直接打开 / 合上，悬停不探出，书架不随指针转动。

## 性能

- 纯 DOM 与 CSS 变换，没有逐帧画布：动起来的那本书每帧只更新少量 transform 和明暗变量，静止时不做任何工作；文字是真实文字（可选中、可翻译、可搜索）。
- 布纹与木纹纹理每个页面只用 Canvas 生成一次并共享。

## 灵感

受 motionsites.ai 等公开画廊中「书架式作品集」方向启发（只看公开页面），实现全部原创，见 [CREDITS](../../CREDITS.md)。
