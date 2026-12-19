# TeslaMate CyberUI 的 Dashboard 设计参考

整理于 2026-12-15，结合本仓库的[手机截图](../screenshots/)、[前端依赖](../frontend/package.json)和页面结构。第一轮调研建议保留在下方。后续[五端原型](./dashboard-design/index.html)采用车况优先布局，最新[深浅主题与取色参考](./dashboard-design/colors.md)以 Yuri Gokoryan 的公开作品为参考。

**建议先改手机上的记录页。** 用户打开「驾驶记录」想找上次行程，目前要先经过六张指标卡、轨迹地图和速度直方图。充电记录前也有日历和地点热力图。建议两页都提供「记录 / 统计」切换，默认展示最近记录，保留已选车辆和日期范围。首页把电量与续航放在一起，保留车辆视图。

## 优先看的 5 个车主应用

| 项目与源码 | 看哪里 | 可以借鉴什么 | 仓库许可 |
| --- | --- | --- | --- |
| [My Tesla](https://github.com/woosal1337/my-tesla) | [车况首页](https://raw.githubusercontent.com/woosal1337/my-tesla/main/docs/images/screenshots/overview-dark.png) · [一天的时间线](https://raw.githubusercontent.com/woosal1337/my-tesla/main/docs/images/screenshots/timeline-dark.png) · [充电详情](https://raw.githubusercontent.com/woosal1337/my-tesla/main/docs/images/screenshots/charge-dark.png) | 电量与续航挨在一起，里程、温度、软件版本退到次级。时间条下方用事件列表解释短色块。 | AGPL-3.0 |
| [Tessalytics](https://github.com/echo-cool/tessalytics-ios) | [驾驶列表](https://raw.githubusercontent.com/echo-cool/tessalytics-ios/main/docs/images/drives.png) · [充电列表](https://raw.githubusercontent.com/echo-cool/tessalytics-ios/main/docs/images/charging.png) · [分开的速度与功率图](https://raw.githubusercontent.com/echo-cool/tessalytics-ios/main/docs/images/live-charts.png) | 路线、时间和起终点组成一条可辨认的行程。充电卡片用小曲线区分不同会话。原生 iOS 项目，适合借鉴交互。 | AGPL-3.0 |
| [TeslaMate Dash](https://github.com/gmaslowski/teslamate-dash) | [地图演示](https://demo.teslamate.maslowski.cloud/) · [操作动图](https://github.com/gmaslowski/teslamate-dash/blob/main/docs/demo.gif) | 左侧选记录、右侧看路线，点击路线也能打开详情。390 px 宽度实测时缩放控件覆盖部分指标，手机建议用可展开地图。 | AGPL-3.0 |
| [TeslaMate Modern Dashboard](https://github.com/Zi0u/teslamate-modern-dashboard) | [在线演示](https://teslamate-modern-dashboard.onrender.com/) · [前端依赖](https://github.com/Zi0u/teslamate-modern-dashboard/blob/main/frontend/package.json) | 宽屏同时呈现位置、上次充电和最近行程。与本项目都用 React 18、Vite、Tailwind CSS 3，图表用的是 Recharts，可借布局、保留现有 ECharts。 | MIT |
| [evcc](https://github.com/evcc-io/evcc) | [手机与桌面演示](https://demo.evcc.io/) · [月度充电记录](https://docs.evcc.io/en/features/sessions/) | 正在充电时突出功率、已充入电量和剩余时间。历史按月分组，方便看合计与平均值。CyberUI 是只读面板，保留状态展示即可。 | [MIT，部分组件与素材另有说明](https://github.com/evcc-io/evcc#license) |

## 5 个组件和图表参考

| 来源 | 最值得打开的页面 | 适用位置 |
| --- | --- | --- |
| [TeslaMate](https://github.com/teslamate-org/teslamate) | [行程详情](https://docs.teslamate.org/docs/screenshots/#drive-details) · [充电详情](https://docs.teslamate.org/docs/screenshots/#charge-details) | 对照原始仪表盘的指标名称、单位和时间范围，决定哪些字段只在详情里展开。 |
| [Tremor Blocks](https://github.com/tremorlabs/tremor-blocks) | [指标卡](https://blocks.tremor.so/blocks/kpi-cards) · [迷你趋势图](https://blocks.tremor.so/blocks/spark-charts) | 在一组数据里区分主数值、单位、对比周期和趋势，避免每张卡都用高亮图标。 |
| [shadcn/ui](https://github.com/shadcn-ui/ui) | [Dashboard 区块与源码](https://ui.shadcn.com/blocks/dashboard) | 借鉴桌面上的筛选工具栏、数据表和详情展开方式，手机保留底部导航。 |
| [Grafana](https://github.com/grafana/grafana) | [状态时间线](https://grafana.com/docs/grafana/latest/visualizations/panels-visualizations/visualizations/state-timeline/) | 当区间足够容纳完整文字时再显示标签。行驶、充电等短事件仍可点按查看。数据缺口和明确的离线状态应有区别。 |
| [Apache ECharts](https://github.com/apache/echarts) | [移动端提示与缩放](https://echarts.apache.org/examples/zh/editor.html?c=line-tooltip-touch) · [多图联动源码](https://github.com/apache/echarts-examples/blob/gh-pages/public/examples/ts/candlestick-brush.ts) | 驾驶速度、功率分图显示，共用时间指示线。联动示例中看 `axisPointer.link` 和 `dataZoom.xAxisIndex`。 |

也可以看两份设计概念稿。Kris Anfalova 的 [Tesla 移动充电界面](https://dribbble.com/shots/27199111-Tesla-Mobile-App-Premium-EV-Charging)适合看暗色充电进度与地图。Pixelwibes 的 [EV Fleet Management Dashboard](https://dribbble.com/shots/26988177-EV-Fleet-Management-Dashboard)适合看宽屏多车状态。两者仅作视觉参考。

## 5 个可选 Skill

下列链接直达规则文件。若只试两个，优先用 **dashboard-design-review** 审视首屏和导航，再用 **echarts** 处理现有图表。

| Skill | 合适的任务 | 在 CyberUI 中可以这样用 |
| --- | --- | --- |
| [dashboard-design-review](https://github.com/MMS-21/agent-skills/blob/main/skills/dashboard-design-review/SKILL.md) | 评审现有仪表盘，检查任务、信息层次和响应式表现 | 对照手机和桌面截图，检查用户需要几步才能找到上次行程。[设计模式图集](https://dashboarddesignpatterns.github.io/)可搭配阅读。 |
| [echarts](https://github.com/sentimony/skills/blob/main/skills/echarts/SKILL.md) | ECharts 实现与排错 | 检查切换页签后图表尺寸、主题、触屏提示、缩放和组件卸载。 |
| [data-visualization](https://github.com/SvaraNova/skills/blob/main/frontend/data-visualization/SKILL.md) | 选图、刻度、无障碍和异常数据 | 检查功率负值、跨天时间、缺失数据与零值，区分 kW 和 kWh。 |
| [Impeccable](https://github.com/pbakaus/impeccable/blob/main/.agents/skills/impeccable/SKILL.md) | 视觉层级、响应式和可访问性评审 | 用 `critique` 看焦点是否清晰，用 `audit` 检查自定义背景下的文字对比度和触控区域。 |
| [Dashboard Design](https://github.com/abdiraimov-otabek/dashboard-design-skill/blob/main/skills/dashboard-design/SKILL.md) | 指标卡、日期筛选、加载状态和截图检查 | [改前](https://raw.githubusercontent.com/abdiraimov-otabek/dashboard-design-skill/main/docs/images/before.jpg)与[改后](https://raw.githubusercontent.com/abdiraimov-otabek/dashboard-design-skill/main/docs/images/after.jpg)可直接对比。规则的 Sign-off 段要求附推广署名，建议先阅读再决定是否采用。 |

## 和现有代码怎么对应

| 页面 | 可先用现有数据完成 | 验证方式 |
| --- | --- | --- |
| [驾驶记录](../frontend/src/pages/DriveList.tsx) · [充电记录](../frontend/src/pages/ChargeList.tsx) | 默认显示日期筛选、简短合计和记录。把直方图、日历、热力图放到「统计」。 | 390 × 844、有数据时，首屏能读到第一条的时间、地点和里程或充入电量。切回记录时日期不变。 |
| [首页](../frontend/src/pages/Home.tsx) | 将 `batteryLevel` 与现有 `idealRange` 放进车卡。充电时显示 `chargingPower`、`chargeEnergyAdded`，有 `timeToFullCharge` 才显示预计时间。 | 无需滑过地图就能读到电量与续航。充电结束后恢复常规车况。 |
| [电量历史](../frontend/src/components/SocHistoryChart.tsx) · [活动时间线](../frontend/src/components/ActivityTimeline.tsx) | 两块现在各有时间筛选。可默认联动，并排查窄色块标签截断和触屏提示。 | 同一个时刻的电量变化能对应「行驶」或「充电」，窄屏不出现重叠文字。 |
| [驾驶详情](../frontend/src/pages/DriveDetail.tsx) · [充电详情](../frontend/src/pages/ChargeDetail.tsx) | 驾驶速度、功率尝试上下分图。充电保留按时间看曲线的方式，另提供按电量百分比看功率的视图。 | 能回答「什么时候开始降功率」和「充到多少开始降功率」。 |

**数据边界**　[列表类型](../frontend/src/types/index.ts)不含逐点轨迹或充电曲线。[驾驶统计](../frontend/src/components/DriveStats/DriveStats.tsx)已经按日期范围获取带 `driveId` 的轨迹，可评估复用。充电采样点目前来自[单次充电统计接口](../frontend/src/services/api.ts)，适合点开记录再加载，避免每条记录都发一次请求。仅有起止值时用区间条，不能据此推算真实曲线。
