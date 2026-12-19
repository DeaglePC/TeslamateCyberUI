# CyberUI 五端车况设计

解压后打开 [setup.html](./setup.html) 体验首次连接，或打开 [index.html](./index.html) 直接看已连接的车况。两个入口都能离线使用。上方切换设备、示例场景、外观和预览尺寸。图标、3D 车模与示例地图均随原型保存。数据固定在 2026 年 12 月 15 日 18:40（上海时间），所有地点与轨迹只作设计示意。

默认展示深色。可以用同一辆快银 Model 3 对照 [iPhone 深色](./index.html?theme=dark&paint=silver#ios) 和 [iPhone 浅色](./index.html?theme=light&paint=silver#ios)，或点工具栏上的太阳、月亮图标切换。Apple Watch 保持黑色表底。

车况首页依然先看电量、续航、位置与充电进度。蓝色标识当前位置、选中导航与驾驶记录，薄荷绿表示充电，蓝紫色标出电量曲线，金色提示时间，低电量保留琥珀色和文字警示。色值、设计参考和对比度抽检见[配色说明](./colors.md)。

这是一套独立的五端交互设计稿，包含浏览器预览和两个可选的苹果原生预览工程。系统标签栏与本地网页共用一份车况数据。原项目的应用、数据库和依赖均保持原样。

## 首次连接和设置

先点「填入示例」，再点「测试并连接」。出现车况后，点「设置」查看服务器、地图和数据库。可以[直接打开设置](./index.html?page=settings#ios)，或在工具栏的「示例」中选「首次连接」从头演示。

**请使用示例值。** 表单下方的「模拟」切换本次演示结果。原型不会访问输入的地址，不会调用高德或数据库，也不把地址和密钥写入持久化存储。保存后只用标记表示密钥已配置，切换设备会丢弃未保存的输入，刷新页面会重置演示。密钥字段里的「显示」只用于核对正在输入的内容。

| 操作 | 预期结果 |
| --- | --- |
| 首次打开，尚未配置地址 | 只显示连接表单与示例车模。此时没有车辆读数和底部标签。空地址或格式错误会在字段下提示。 |
| 模拟「连接超时」或「鉴权失败」 | 保留表单并提示应检查的项目。需要认证时，该地址的服务器密钥改为必填。输入演示字符串，再将模拟结果切回「连接成功」即可重试。 |
| 设置 → 服务器地址 | 新地址通过测试才替换原连接。更换地址不自动沿用原服务器的密钥。确认移除后回到首次连接，保留独立的地图偏好。 |
| 设置 → 高德地图 API Key | 点「填入示例」和「验证并启用」。验证失败时保留原地图设置。可切回 OpenStreetMap 并保留已配置标记，也可确认移除 Key 后自动回到 OpenStreetMap。演示底图始终使用随包附带的离线地图。 |
| 设置 → 数据存储 → 数据库大小 | 显示服务端整库占用、字节数、服务器地址和更新时间。试选「无权限」「未提供大小」或「请求超时」后点刷新，数值处为「—」。选回「读取成功」再点「重新获取」。 |
| [Apple Watch 首次打开](./setup.html#watch) | 点「前往 iPhone」，在手机端完成模拟连接后自动回到手表。点 Model 3 再点齿轮查看服务器状态、高德 Key 状态和数据库大小。点「iPhone 上管理」返回手机设置。 |

「暂无数据」用于已连接但尚无车辆记录。「连接中断」保留上次车况和时间。首次连接不显示这些历史信息。

## 五端怎么体验

| 预览入口 | 首页布局 | 推荐操作 |
| --- | --- | --- |
| [macOS](./index.html#mac) | 固定侧栏，左侧车况与历史，右侧位置与活动。超宽窗口将最近活动放到独立的第三列。 | 收起侧栏，进入驾驶记录，选一条行程，再划过速度曲线。 |
| [Android](./index.html#android) | 手机上的电量与车模横排，下方使用固定导航。大屏切换到左侧导航与双栏详情。 | 按工具栏的平板图标比较两种尺寸。在驾驶记录中切换「统计」。 |
| [iOS](./index.html#ios) | 车模在上，电量和续航对齐，底部浮动标签栏。详情页收起导航，保留返回入口。 | 拖动车身查看侧面。点车身换色。按住玻璃底栏横划切换标签，点「充电中」查看电量和功率。 |
| [iPadOS](./index.html#ipad) | 横屏为两列，竖屏第一行只放车况，第二行并排显示地图和最近活动。 | 点旋转按钮，选择行程对照左右两栏。 |
| [Apple Watch](./index.html#watch) | 圆角黑色表屏，第一页显示电量、续航、充电状态和地点。第二、三页显示最近行程、最近充电。 | 选 40 mm 或 46 mm。点 Model 3 加载车模，滚动模拟表冠旋转。返回后可上下滑动、滚轮或方向键换页。点地点看位置，点状态看详情。 |

设计参考包括 Apple 的 [macOS](https://developer.apple.com/design/human-interface-guidelines/designing-for-macos)、[iOS](https://developer.apple.com/design/human-interface-guidelines/designing-for-ios)、[iPadOS](https://developer.apple.com/design/human-interface-guidelines/designing-for-ipados) 和 [watchOS](https://developer.apple.com/design/human-interface-guidelines/designing-for-watchos) 界面指南、[手表交互案例](https://developer.apple.com/videos/play/wwdc2023/10138/) 以及 Android 的[自适应导航](https://developer.android.com/develop/ui/compose/layouts/adaptive/build-adaptive-navigation)和[触控可访问性](https://developer.android.com/guide/topics/ui/accessibility/apps)。

## 车模与底栏

- 演示车默认使用快银。横拖时靠近你的车身跟随手指左右移动，整车可原地旋转 360°，上下移动不会改变视角。进入车辆详情可选烈焰红、石墨灰、珍珠白。用左右键也能转动车辆，按 Home 复位。各端共用同一辆车和视角。
- [车模控制](./vehicle.js) 在需要时加载本地模型，复用同一个 WebGL 2 画布，静止时停止绘制。缺少 WebGL 2 时自动显示同车漆的渲染图，仍可换色和查看车辆数据。可用 [静态模式](./index.html?poster&platform=ios) 检查。
- 浏览器用 [CSS](./glass.css) 和 [交互脚本](./glass.js) 模拟 iPhone 的玻璃底栏。支持背景滤镜时启用模糊和滑动选中效果，部分 Chromium 浏览器还显示边缘折射。开启减少透明度、增强对比度或缺少所需滤镜时显示实色底栏。减少动态效果会关闭回弹。可用「设置 → 底栏材质 → 不透明」或[直接预览](./index.html?glass=off&platform=ios)检查。
- Android 采用实色导航，macOS 使用侧栏，宽屏 iPad 使用顶部标签。手机尺寸的苹果预览才有浮动底栏。浏览器效果与系统材质有差异。

## 苹果原生预览

**Mac**　[预览程序](./native/macOS/Preview.swift) 启动后默认展示 iPhone 的首次连接页，可用 ⌘V 粘贴示例地址。macOS 26 及以上在预览窗口内用 [NSGlassEffectView](https://developer.apple.com/documentation/appkit/nsglasseffectview) 绘制底栏。按住任一标签并横拖，松开时打开手指或鼠标所指的页面。旧系统、减少透明度、增强对比度或手动选择不透明时回退到实色。工具栏可继续切换五端。

使用带 macOS 26 SDK 的编译工具，在本目录构建当前机器架构的应用。最低运行版本为 macOS 14。脚本仅在目标目录生成本地签名的预览程序。

```sh
out="$(mktemp -d)"
sh native/macOS/build.sh "$out"
open "$out/CyberUI Preview.app"
```

**iPhone**　用 Xcode 26 打开 [CyberUI.xcodeproj](./native/iOS/CyberUI.xcodeproj)，选择 iPhone 模拟器运行。工程支持 iOS 18 起的竖屏 iPhone。[UIKit 预览代码](./native/iOS/CyberUI.swift) 用系统 UITabBarController 管理四个标签，内容为本地 WKWebView。首次连接时隐藏标签，进入车况后恢复。使用 iOS 26 SDK 构建并在 iOS 26 及以上运行时沿用[系统液态玻璃外观](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass)。较早系统或降低透明度时使用实色配置。参见 [Apple 对 UIKit 新设计的说明](https://developer.apple.com/videos/play/wwdc2025/284/)。

## 设计选择

按 [Dashboard Design](https://github.com/abdiraimov-otabek/dashboard-design-skill) 的监控布局组织，用户选择了 **Status board（车况优先）**。首页的问题是「车在哪儿、还能开多远、什么时候充好」。驾驶和充电采用 **List and detail（列表与详情）**，用相同日期范围切换记录和统计。

| 读数 | 表达方式 | 理由 |
| --- | --- | --- |
| 电量、理想续航 | 大号百分比、相邻的里程、0–100% 横条 | 先看剩余容量，再看可行驶里程。沿用项目的 idealRange 口径。 |
| 车辆位置 | 街区图、单个定位点、地点名 | 先读文字即可识别停车地点，需要更多环境信息可放大。 |
| 充电进度 | 当前功率、已充电量、预计结束时间 | 分清 kW 和 kWh，保留估算标记。未提供充电上限时不虚构目标。 |
| 电量历史 | 0–100% 曲线与活动带共用时间轴 | 只在转折处做圆角，停放时的水平段和快充时的陡升依然清晰。 |
| 驾驶与充电 | 时间倒序的记录，统计视图用同基线柱形图 | 先找到某次活动，再比较同一时段的总量。 |

## 固定样例与验收

- 充电中。16:40 从 48% 开始，18:40 为 72%、360 km、7.2 kW，已充 14.4 kWh，预计 21:00 结束。位置在上海国金中心。当前记录计入样例合计。
- 12 月 9 日至 15 日共有 15 次行程、517.8 km、740 分钟，分日为 79.0、46.0、69.2、154.8、51.0、51.4、66.4 km。12 日最高。3 次充电合计 74.4 kWh，分别为 22.8、37.2、14.4 kWh。
- 15 日共有 3 次行程、66.4 km、111 分钟，最近一次从虹桥天地到上海国金中心，24.2 km、42 分钟。14 日有驾驶、没有充电。
- 低电量。示例条件为不在充电且电量不高于 20%。16% 对应 80 km，图标、文字与琥珀色同时提示，可查看最近充电。停车样例显示 72%，充电已结束。
- 无预计时间。车端缺少预计时间时，车况页退回已充时长，手表改为已充入电量。充电详情将预计结束标为「暂无估计」。
- 连接中断、加载中、连接错误、暂无数据和单条行程分别检查时间戳、占位、重试、空状态及小样本。演示中的阈值只用于检查视觉提示，未改动后端规则。
- 原型只展示模拟读数。无 API Key、登录、真实坐标上传或远程控车，页面内的切换只影响预览。

## 操作和数据状态

- 顶部的设备、场景、尺寸和主题属于预览工具。车况与充电进度由同一份本地数据提供。页面重载后恢复初始值。设置中的英里、公里、文字大小和外观仅影响本次预览，手表固定使用深色。
- 切换「24 小时 / 7 天」可查看不同跨度。把指针停在曲线上、用手指横划或通过 Tab 聚焦后用方向键逐点读取。Home、End 定位首尾，Esc 关闭提示或弹层。拖动驾驶速度和电量曲线时，路线上的位置点同步移动。
- 电量历史的主线、渐变填充和绿色充电段共用曲线路径。转角的圆滑程度随图表高度调整，最多延伸 9 个显示像素。详情页的速度、功率及电量曲线穿过原始采样点，峰谷处保持水平切线。所有提示框都显示原始采样值和时间。
- 车况地图和行程路线均可放大。放大一级后可以拖动，或 Tab 聚焦地图后用方向键平移，Home 或双击重新居中。底图是本地图片，范围限于示例街区和上海区域。
- 驾驶和充电共用日期。日期只开放 12 月 9 日至 15 日。点统计指标切换图表，点每日明细查看当天记录。虚线柱表示当天尚未结束。有记录但缺少费用或能耗会显示「—」，没有里程的日期仍可显示 0 km。
- 状态下拉菜单共十项。断开 30 分钟和同步错误保留上次快照并提供重连。加载状态使用静态占位。重连、刷新和加载示例只切换本地状态。只有一条行程时，时间轴从首条采样开始，没有补出更早的电量。
- 首页状态与记录页均为只读。原型模拟了选择记录、日期和外观等路径。多车切换、登录、真实地图服务、后台刷新及手表与手机的通信留到应用开发阶段。

## 接入现有项目时的数据对应

以仓库内 `frontend/src/types/index.ts` 和 `frontend/src/pages/` 为准。当前原型的 [sample.js](./sample.js) 只负责产生本地样例，供布局与交互验收。

| 界面 | 项目类型与字段 | 接入注意事项 |
| --- | --- | --- |
| 首页车况 | `CarStatus.batteryLevel`、`idealRange`、`locked`、`insideTemp`、`outsideTemp` | 电量和里程取自各自字段。缺值时显示「—」，车锁状态未知时避免把车辆显示成已锁。 |
| 位置 | `CarStatus.geofence`、`latitude`、`longitude` 和 `OverviewStats.lastAddress`、`lastLocationTime` | 最新车辆状态与最后一次定位可能不同步。位置过期时单独显示定位时间。 |
| 充电进度 | `OverviewStats.isCharging`、`chargingPower`、`chargeEnergyAdded`、`chargeDurationMin`、`timeToFullCharge` | 现有首页以小时处理剩余时间。仅在有有效估计时换算预计结束时间。示例功率 7.2 kW 用于排版，当前 Go 模型的 `ChargingPower` 为整数，接入后按源值精度显示。 |
| 电量历史与活动 | `SocDataPoint`、`StateTimelineItem` | 共用时间轴，活动带保留充电与行驶的区别。真实数据的离线或未知时段应留空。 |
| 驾驶 | `DriveListItem`、`DriveDetail`、`DriveTrack.positions` | 用采样时间关联速度、位置与电量。原型只用模拟速度序列推算路径进度。 |
| 充电 | `ChargeListItem`、`ChargeDetail`、`ChargeStats.dataPoints` | 区分功率 kW 和能量 kWh，进行中的记录在汇总中只计一次。 |

### 连接与数据库的实现约定

- 服务器沿用 `frontend/src/store/settings.ts` 的 `baseUrl`、`apiKey`，保存前通过 `GET /api/v1/auth/test` 检查可用性和认证。密钥放在 `X-API-Key` 请求头。后端 `/health` 不校验认证。输入的是 CyberUI HTTP 或 HTTPS 服务地址，保留反向代理子路径，去掉末尾重复的 `/api/v1` 和斜杠。
- 地图沿用 `mapType` 和 `amapKey`，与服务器认证分开。现有 Web 地图使用 [高德 Web 端 JS API Key](https://lbs.amap.com/api/javascript-api-v2/prerequisites)。接入时按[高德安全密钥说明](https://lbs.amap.com/api/javascript-api-v2/guide/abc/jscode)处理配套安全密钥，优先由服务器代理。客户端只填写 Web 端 Key。中国大陆以外继续使用 OpenStreetMap。
- 目前 Go API 没有返回数据库大小。建议由后端向当前 TeslaMate 库查询 `SELECT pg_database_size(current_database())`，返回字节数和采样时间。这个数表示整个数据库的磁盘占用，包括表和索引，详见 [PostgreSQL 数据库大小函数](https://www.postgresql.org/docs/current/functions-admin.html#FUNCTIONS-ADMIN-DBSIZE)。演示中 2,480,000,000 字节按十进制换算为 2.48 GB。它不代表本机缓存、备份文件或磁盘剩余容量。接入后缺值和无权限都要保留原因，不能用 0 代替。

[setup.js](./setup.js) 和 [setup.css](./setup.css) 负责连接与设置交互。颜色与字级见 [tokens.css](./tokens.css)，界面布局见 [dashboard.css](./dashboard.css) 和 [devices.css](./devices.css)。[preview.css](./preview.css) 只管理设备边框与外层工具栏。[dashboard.js](./dashboard.js) 组织页面和状态，[charts.js](./charts.js) 处理图表、地图与指针。需求调研另见仓库的 `doc/dashboard-ui-references.md`。

## 验证

用浏览器打开原型不需要开发工具。[verify.cjs](./verify.cjs) 独立读取界面、曲线和列表做断言。[verify-interactions.cjs](./verify-interactions.cjs) 检查画布像素和角度变化、换色、底栏滑动、透明度回退、表冠模拟以及网页与原生标签栏之间的消息。[verify-palette.cjs](./verify-palette.cjs) 取样页面文字、地图、坐标轴及导航栏的实际背景，并检查 72% 与 16% 的电量刻度。[verify-setup.cjs](./verify-setup.cjs) 验证首次连接、连接失败、密钥遮罩与移除、数据库缺值和重试、手表接力以及输入过程中视口高度变化，覆盖 14 组布局。已有 Playwright 与对应浏览器的环境可运行以下命令复核。

```sh
node verify.cjs
node verify-interactions.cjs
node verify-palette.cjs
node verify-setup.cjs
BROWSER=webkit node verify.cjs
BROWSER=webkit node verify-interactions.cjs
BROWSER=webkit node verify-palette.cjs
BROWSER=webkit node verify-setup.cjs
```

脚本可通过 `PLAYWRIGHT_PATH` 指定 Playwright 包路径，或为 Chromium 测试设置 `CHROME_CHANNEL=chrome`。检查覆盖 16 组首屏配置、十个场景、日期筛选和统计、计量单位、文字大小、浅深色外观、键盘交互、手表换页及 15 条行程的缩略图和放大图。

Mac 程序可运行 `"$out/CyberUI Preview.app/Contents/MacOS/CyberUI" --verify-preview` 自检，再加 `--opaque` 检查实色。已在 macOS 26 测试原生底栏。当前环境缺少 Xcode 与 iOS SDK，iPhone 工程仅检查了 Swift 语法、项目文件和网页通信。五端布局通过浏览器模拟，未对手机、平板、手表硬件或实车进行验收。

## 可选的模型重建

日常预览直接使用已打包文件。光线与车漆由 [studio.mjs](./source/studio.mjs) 控制。旋转中心与取景范围使用和应用相同的 [orbit.ts](../../frontend/src/vehicle/orbit.ts)，重建时需要完整项目源码。从当前目录执行下列命令。第二行只需在重建时安装依赖，最后一行还需要已安装的 Playwright 和启用 WebGL 2 的 Chromium。

```sh
cd source
npm ci --ignore-scripts
npm run bundle
npm run posters
```

仓库中运行 `npm run bundle` 会校验并封装 `frontend/public/vehicle/highland.glb`。独立原型已带离线网格，无需下载外部车模。

## 素材与来源

- 视觉方法取自 [Dashboard Design Skill](https://github.com/abdiraimov-otabek/dashboard-design-skill/blob/main/skills/dashboard-design/SKILL.md)。本次直接读取了该技能和所需参考文件。
- 车模为 RBLXSupercars 的 2024 Tesla Model 3，另署名上传者 brandonleong28。按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 署名，调整了压缩方式、车漆、灯光与视角。原始模型链接、修改记录、Three.js 和 meshoptimizer 的许可见[素材与许可](./assets/CREDITS.md)。
- 图标来自 [Lucide](https://lucide.dev/) 0.575.0，保留 [ISC 与 MIT 许可文本](./assets/LUCIDE-LICENSE.txt)。
- 底图从 [OpenFreeMap](https://openfreemap.org/quick_start/) 的矢量瓦片离线绘制，© [OpenMapTiles](https://openmaptiles.org/)，数据 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)。[地图数据与示例路径](./assets/map-data.js) 的地理数据遵循 [ODbL](https://opendatacommons.org/licenses/odbl/1-0/)。路线、行程里程与速度均为演示数据，未采集用户的行车或停车记录。
