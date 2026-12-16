# CyberUI · 第三版配色

[深色车况](./index.html?theme=dark&paint=silver#ios) · [浅色车况](./index.html?theme=light&paint=silver#ios) · [低电量](./index.html?theme=dark&state=low#ios) · [停车](./index.html?theme=light&state=parked#android)

## 从参考图里看到了什么

X 主页在本次环境里无法直接浏览。通过带有原帖链接的公开图集和 [@yurigok 的作品索引](https://offmedian.com/kol/yurigok) 找到原图，逐张对照项目截图。以下色值是从图像像素估算的近似值，压缩和色彩管理都会影响结果。

- [单车运营看板原帖](https://x.com/yurigok/status/2118616678603043259)有[四张界面截图](https://selectedscreens.com/s/yuri-gokoryan-bike-share-operations-dashboard/)。深灰卡片接近 `#1F1F1F`，内部小块约为 `#282828`。读数基本为中性色，图表和图例里才出现薄荷绿、矢车菊蓝、黄和紫。同类数据重复使用相同颜色。
- [Webhook 仪表盘原帖](https://x.com/yurigok/status/2118264834899017987)的[公开图集](https://selectedscreens.com/s/yuri-gokoryan-webhook-dashboard/)用离散刻度呈现占比。CyberUI 用 25 格表示 0–100% 电量，每格 4 个百分点，末格按实际电量部分填充。百分比仍是主读数。
- [Tuff 手机界面](https://x.com/yurigok/status/2121217640018350304)和[图表组件](https://x.com/yurigok/status/2118644340746850574)展示了选中项、日常内容和状态标识如何共存。这里将蓝色用于当前标签与可操作项，保持其余标签安静。浅色主题为本项目单独配色。

## 两种外观的实际用色

| 用途 | 深色 | 浅色 |
| --- | --- | --- |
| 页面 / 卡片 / 内部控件 | `#111213` / `#1E1F20` / `#28292B` | `#F4F6F8` / `#FFFFFF` / `#EFF1F5` |
| 主读数 / 普通前景 / 次要说明 | `#EDEFF1` / `#CDD0D5` / `#A7ACB3` | `#232831` / `#404854` / `#5E6877` |
| 选中项 / 玻璃底栏选中项 | `#65B0FF` / `#6ABAFF` | `#0A5BBC` / `#074FAA` |
| 驾驶标记 / 定位点 | `#55ACFF` / `#207CF1` | `#2176DC` / `#126DE0` |
| 充电文字 / 充电刻度 | `#54DAB0` / `#39C7A1` | `#006C50` / `#078967` |
| 电量曲线 | `#939FFF` | `#5867D6` |
| 时间图标 / 低电量提示 | `#F5BA59` / `#FFBB67` | `#AD6106` / `#984909` |

[公共颜色定义](./tokens.css)与[底栏材质](./glass.css)分别设置常规前景和透明表面前景。修改底栏的选中色时，同步核对 [AppKit](./native/macOS/Preview.swift) 与 [UIKit](./native/iOS/CyberUI.swift) 中的颜色。

## 检查时看哪里

1. **车况与续航**　将车漆切换到快银，在深浅色之间切换。第二版的导航、轨迹和监测曲线在银色车旁边很难快速分组。第三版保留中性数字，按用途给小图标和刻度着色。
2. **车辆位置与导航**　查看 [iPad 横屏](./index.html?theme=dark#ipad)。路名避开地点说明的渐隐区。深色路网降低了主干道亮度，解决「南京东路」在亮路上对比不足的问题。在手机上滚动页面，让图表经过底栏下方，观察蓝色选中项与其他标签能否清晰区分。
3. **充电与行程**　切换 24 小时、7 天。充电曲线的绿色区段和下方绿色活动条共享起止时间。驾驶段和充电段的条高不同。低电量同时显示图标、文字和数值。手表保留黑底，时间与充电状态分色显示。

## 检测范围

[配色测试](./verify-palette.cjs)在 Chromium 和 WebKit 各运行 38 个界面状态，包含首次连接、表单错误、服务器、地图密钥、数据库和手表接力。脚本记录可见文字前景，临时隐藏字形、去掉阴影，再对文字所在区域的 5 个位置取样背景。按 [W3C 对比度计算方式](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)，普通文字取 4.5∶1，大字取 3∶1。颜色之外保留文字、形状和图标，参见 [W3C 颜色使用说明](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)。

本轮最低样本为 4.93∶1，地图标签最低 5.19∶1，导航文字最低 5.04∶1。不同屏幕会取到不同背景像素。结果仅限当前网页样本，不覆盖连续滚动的每一帧、原生系统材质、屏幕亮度或物理设备上的辅助功能。
