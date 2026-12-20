# Watt a Drive

各平台的应用名统一为 Watt a Drive。切换语言会更新界面文案和网页标题中的页面名称。工程、包标识和服务器配置仍沿用 CyberUI。

在 [GitHub Releases](https://github.com/DeaglePC/TeslamateCyberUI/releases/latest) 下载 Windows EXE、Android APK 或 macOS 通用版 ZIP。iPhone、iPad 和 Apple Watch 通过 TestFlight 安装。发布页的 IPA 使用 App Store 分发签名，无法直接点开安装。

Web、Windows、Android、macOS、iPhone 和 iPad 使用 `frontend/src` 的同一份应用。Apple Watch 使用 SwiftUI 和 WatchConnectivity，显示已配对 iPhone 最近发来的快照。正式客户端从服务器读取数据，`doc/dashboard-design` 仍是独立的离线设计参考。

## 首次连接

- 浏览器打开前端网站。如果通过自带 Nginx 访问，选择「使用当前站点」即可使用同域的 `/api/v1` 反向代理。
- 手机、平板和桌面客户端填写设备可以访问的 CyberUI 后端地址，也可使用带 `/api/` 代理的前端站点地址。只填站点和可选的部署子路径。手机上的 `localhost` 指手机自身。
- 开启 `CYBERUI_API_KEY` 时填写服务器密钥。客户端向 `GET /api/v1/auth/test` 发送 `X-API-Key`，通过后才保存。请优先使用可信 HTTPS 地址。HTTP 适用于受信任的开发局域网，浏览器混合内容策略或系统网络策略可能限制访问。
- 如果服务端使用 `CYBERUI_CORS_ORIGINS` 白名单，在保留 Web 站点来源的同时，按需加入 Windows 的 `https://watt-a-drive.example`、苹果应用的 `cyberui://app` 和 Android 的 `http://appassets.androidplatform.net`，以逗号隔开。Windows 的虚拟域名只映射到安装包里的 Web 目录。连接页应填写自己的服务器地址，推荐使用 HTTPS。WebView2 可能拦截混合内容或要求确认本地网络访问。
- 「设置 → 地图服务」可使用默认的 OpenStreetMap 数据，或填入高德 Web 端 JS API Key。按[高德官方说明](https://lbs.amap.com/api/javascript-api-v2/guide/abc/jscode)部署安全代理后，在构建时配置 `VITE_AMAP_SERVICE_HOST`。此处只填代理 URL，不要把安全密钥放入客户端。高德服务不可用或超出适用范围时会使用默认地图。默认地图使用 [OpenFreeMap](https://openfreemap.org/quick_start/) 和 OpenMapTiles，矢量渲染不可用时切换到 [OpenStreetMap 标准瓦片](https://operations.osmfoundation.org/policies/tiles/)。显示地图需要联网。
- 服务器地址和服务器密钥沿用现有的本机存储。高德 Web Key 和地图偏好沿用后端 UI 设置同步，同一后台的其他客户端也可读取。手表只接收车况摘要、位置、最近一次行程和充电摘要以及配置状态，不接收密钥、VIN 或服务器地址。
- 「设置 → 数据存储」读取 `GET /api/v1/stats/database-size`。数据来自当前数据库的 [pg_database_size](https://www.postgresql.org/docs/current/functions-admin.html#FUNCTIONS-ADMIN-DBSIZE)，按十进制显示。较早的服务端可能不提供该接口。仅在打开设置、手动刷新或手表请求更新时查询。
- Apple Watch 首次使用请先在配对的 iPhone 上打开「Watt a Drive」。表端用表冠或上下滑动查看车况、行程和充电。点车型查看车模与连接信息，点地点查看地图。iPhone 不在前台或暂时无法通信时，手表可能显示较早的快照。

## 充电地点和费用

打开充电详情，点「围栏与电价」。可以只填本次实付，也可以启用地理围栏，按本次充电坐标设置名称、半径和每度电单价。手表的最近充电详情提供同名按钮，配对的 iPhone 需在前台打开「Watt a Drive」。手机校验最近充电的编号和开始时间后才打开编辑页，所有修改都在手机上确认。手表无法连接时可直接在手机上进入充电详情。

服务器端的费用优先级、权限及删除规则见[充电围栏和计费](../doc/charge-pricing.md)。

## Web 与 PWA

在仓库根目录运行以下命令。前端构建使用 Node.js 22 及以上，后端使用 Go 1.24 及以上。

```sh
cd frontend
npm ci
npm run dev
# 另一个终端可在 backend 目录用 go run ./cmd/server 运行已配置的后端
npm run build
npm run preview
```

Web 产物位于 `frontend/dist`。将其部署到站点根目录，非文件路由回退到 `index.html`，参考 [Nginx 配置](../frontend/nginx.conf)。通过 HTTPS 或 localhost 访问可以使用支持 PWA 的浏览器安装。应用外壳与模型可缓存，车辆数据请求不会被 service worker 缓存。整套 Docker 源码部署见[项目说明](../README.md)。

## 原生打包前的公共步骤

使用版本标签自动打包时，请先阅读[发布与签名指南](./RELEASING.md)。

```sh
cd frontend
npm ci
npm run build:native
cd ..
```

该命令生成 `frontend/build/native`，供各安装包内嵌。它使用哈希路由，不注册 Web service worker。更新前端后需要重新执行。提供的 Xcode 源码包中已包含该目录。

### Windows

Windows 客户端用 C#、.NET 10、WPF 和 [WebView2](https://learn.microsoft.com/zh-cn/microsoft-edge/webview2/) 加载内置页面。安装器要求 Windows 10 内部版本 19041 或更新版本，推荐使用 Windows 11。Intel / AMD 电脑选 `x64`，Windows on Arm 电脑选 `arm64`。安装包自带 .NET，按当前用户安装并创建开始菜单快捷方式。若缺少 WebView2，安装器会运行微软的联网引导程序。离线安装前请先安装微软的 [Evergreen 独立运行时](https://developer.microsoft.com/microsoft-edge/webview2/#download)。

按 `Alt+Space` 打开窗口菜单。`Ctrl+1` 到 `Ctrl+4` 依次进入车况、驾驶、充电和设置，`Ctrl+R` 或 `F5` 刷新车况。外部 HTTPS 链接在默认浏览器打开。保存行程图片时可选择本地 PNG 文件路径。

WebView2 将本机设置和连接信息保存在 `%LOCALAPPDATA%\Watt a Drive\WebView2`。启动摘要 `launch.json` 仅保存最近 24 小时内的车辆名称、电量、续航、同步时间和显示偏好。切车、更换连接或认证失效会清除摘要。卸载应用会保留用户数据。在共享电脑上请先在设置里移除服务器，若要同时清除本机设置，退出应用后删除 `%LOCALAPPDATA%\Watt a Drive`。

本地打包前，先执行上方的前端构建步骤。安装 .NET 10 SDK、PowerShell 7.4+ 和 [Inno Setup 6.3+](https://jrsoftware.org/isinfo.php)，在仓库根目录运行以下命令。将 `x64` 改成 `arm64` 即可交叉编译。第一步可在 macOS 或 Linux 交叉编译，生成安装器需使用 Windows。

```powershell
pwsh -File native/windows/build.ps1 -Architecture x64 -Version 2.0.3
pwsh -File native/windows/package.ps1 -Architecture x64
```

发布目录为 `native/windows/build/win-x64` 或 `win-arm64`，请保留主程序旁的 DLL 和 Web 目录。安装器输出到 `native/windows/build/packages`。未配置签名时文件名以 `-unsigned.exe` 结尾。测试构建及正式发布见[发布指南](./RELEASING.md)。

### macOS

在安装 macOS 14 或更新 SDK 的 Mac 上运行 `native/macOS/build.sh`。默认输出为 `native/macOS/build/Watt a Drive.app`。也可以传入新的输出目录。应用按本机架构编译，使用本地签名。正式分发需要自己的 Developer ID 和公证。

### Android

安装 JDK 17、Android SDK Platform 36 和 Build-Tools 36.0.0，设置 `JAVA_HOME` 与 `ANDROID_HOME` 后在仓库根目录运行 `native/android/build.sh`。最低 Android 9，建议使用更新的 Android System WebView。输出为 `native/android/build/CyberUI-debug.apk`，签名密钥留在本机忽略目录，仅供调试。重新安装同一包名的应用时需使用同一签名。

### iOS、iPadOS 与 Apple Watch

用 Xcode 26 或更新版本打开 [CyberUI.xcodeproj](./apple/CyberUI.xcodeproj)，选择 CyberUI scheme。工程面向 iOS/iPadOS 18+ 和 watchOS 11+，已包含 Watch 目标与嵌入步骤。运行模拟器无需配置开发团队。

真机调试时，在 Xcode 的 Settings → Apple Accounts 登录。然后在 `native/apple/` 下新建 `Signing.local.xcconfig`，把下面的示例值替换成自己的团队 ID 和唯一应用标识。

```xcconfig
DEVELOPMENT_TEAM = ABCDE12345
APP_BASE_ID = com.example.myapp
```

[Signing.xcconfig](./apple/Signing.xcconfig) 会在 Debug 和 Release 中读取这个本地文件。手机和手表共用一个团队，手表标识自动追加 `.watchkitapp`。Git 忽略本地配置。首次调试时连接并解锁设备，在 Xcode 里选择真机，由 Xcode 自动管理签名和描述文件。

iPhone 沿用 UIKit 标签栏，支持 [系统 Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass) 的环境采用系统外观，较早系统或降低透明度时使用实色。平板宽屏使用顶部导航。

Xcode 工程已提交在源码中。修改 [project.yml](./apple/project.yml) 后可在 `native/apple` 目录用 XcodeGen 2.49.1 运行 `xcodegen generate`。

### 首次连接和冷启动

首次输入服务器地址时，客户端请求 `GET /api/v1/auth/test?includeStatus=first`。通过密钥验证后，新后端可以在同一次响应中提供车辆列表和首车状态。旧后端只返回验证结果时，客户端继续调用原来的车辆接口。更换服务器必须先验证新地址，验证失败不会保存新密钥。

Android、iPhone、iPad 和 macOS 在成功读取车况后，会在应用私有缓存目录保留一份最长使用 24 小时的启动摘要。摘要只包含车辆显示名称、车图样式、电量、续航、里程、温度、显示偏好和同步时间，不包含 API Key、VIN、位置、行程或锁车状态。系统可能提前清理缓存。

为在网页加载前读取最新车况，原生端另存一份启动配置。服务器地址、密钥、所选车辆 ID 和显示偏好在 Apple 设备上存入钥匙串，在 Android 上使用 Android Keystore 的密钥加密后写入不参与备份的目录。内置页面继续使用原有的本地连接设置。切换车辆、更换服务器或密钥、移除连接、拒绝访问或车辆已不存在时，旧启动配置与摘要都会清除。升级后的第一次成功读取会建立启动配置。

原生端同时请求车辆列表和所选车辆状态，核对车辆归属后显示读数。内置主页面仅可领取一次与当前连接和车辆匹配的响应。原生请求失败或安全存储不可用时，页面通过常规接口继续加载。暂时断网时仍可查看带同步时间的摘要，点「查看连接」检查连接。Android 在等待新读数时会给原生首帧优先权，最多等待 380 毫秒就开始加载 WebView。

网页与 PWA 在解析入口页面时使用已有配置发起请求。地图、历史图表和首次 3D 渲染排在主要车况读数之后。Apple Watch 的独立启动摘要仅保存电量、续航、语言、单位和时间，最长保留 24 小时。手表通过 WatchConnectivity 接收配对手机的更新，启动摘要不会回传或作为新车况使用。

## 车模与测试

车辆、车轮和接地阴影随水平拖动一起转动。相机位置与俯角保持固定。标准构建的资源、可选本机导入、手表资源和两套测试的用法见[车模来源和转盘交互](../doc/vehicle-models.md)。

[TeslaMate 车型识别](https://github.com/teslamate-org/teslamate/blob/99b295ddd7835cb79ac5a0de463f5d2334c848a9/elixir/lib/teslamate/vehicles/vehicle.ex#L143-L199)将车系归为 S、3、X、Y 和 Cybertruck。每辆车优先使用 `GET /api/v1/cars` 对应 ID 的 `model`、`exteriorColor`、`wheelType`、`marketingName` 和 `trimBadging`。数据库字段为空时服务端尝试读取同车的 TeslaMate MQTT 缓存。前台每 30 秒更新，手动刷新或返回前台也会重新读取。

| TeslaMate 车系 | 本地车身 | 选择依据 |
| --- | --- | --- |
| 3 | 原款、Highland | 优先使用明确代际，再看 VIN 年份和轮毂。2023 年过渡期的部分车可用 Glider、Photon 等轮毂识别。毫无线索时保留 Highland |
| Y | 原款、Juniper、Y L | 六座标识、Machina 轮毂、星光金等可识别 Y L。代际参考 VIN 年份、轮毂与车漆。缺乏识别线索时使用原款 |
| S、X | 各自的代表性车身 | 包含 Lychee、Tamarind 名称。暂未细分每个年款和轮毂 |
| Cybertruck | Cybertruck | 未返回车漆时显示不锈钢 |
| 兼容数据源 | Semi、Roadster 概念车 | 可识别显式车型标记，标准 TeslaMate 不会单独报告这两类 |

车型识别不依赖车主起的昵称。必要时由客户端在本机读取已有 VIN 的车型、年款和座椅信息，参考 [Tesla VIN 说明](https://service.tesla.com/docs/ModelY/ServiceManual/2025/en-au/air/GUID-BB4CE449-3F8E-4905-AF4A-96DFA87535B5.html)。同一年份可能跨越改款，推断结果和实车可能不同。未识别车型时显示车辆图标。车漆支持 TeslaMate 名称和 [Model Y](https://service.tesla.com/docs/ModelY/ServiceManual/2025/en-us/GUID-769C9625-76EE-467B-B756-C9032AC2B99A.html)、[Model S](https://service.tesla.com/docs/ModelS/ServiceManual/Palladium/en-au/air/GUID-769C9625-76EE-467B-B756-C9032AC2B99A.html) 等车型的颜色代码。未知车漆用中性灰，并在详情保留原始名称。试色只在本次车辆详情中显示，关闭或切车即恢复。手表按配对手机发来的车身标识和原车色选择本地资源。

Cybertruck 使用 CyberUI 的自制模型，按 [MIT 许可](../frontend/public/vehicle/VEHICLE-MIT.txt) 提供。焕新 Model 3 使用 RBLXSupercars / brandonleong28 的 2024 Tesla Model 3，文件标注 CC BY 4.0。原作页面与现有上传页面不同，商用前建议复核授权。九款社区模型及其衍生资源的署名见[素材说明](../frontend/public/vehicle/CREDITS.txt)。

在 `frontend` 目录执行 `npm ci` 并安装 Playwright Chromium 后，`npm run build:vehicles` 会重建自制的 Cybertruck 网格、对应预览图和手表资源，保留现有的 `highland.glb`。`node scripts/vehicles/build.mjs --portable build/portable` 可将自制皮卡和备选轿车分别导出为 `cybertruck.glb` 和 `sedan-mit.glb`，后者不参与应用展示。替换 GLB 后要更新车型目录中的 `revision`。运行 `node scripts/vehicle-posters.mjs` 会重建预览图并自动生成每款车的静态图版本号。

浏览器只按需下载当前车身，WebGL 2 不可用时显示同款同色本地渲染图。更新模型时以 [catalog.json](../frontend/src/vehicle/catalog.json) 的键为 GLB 文件名，车身材质名使用 `paint`。在 `frontend` 目录安装 Playwright Chromium，运行 `node scripts/vehicle-posters.mjs` 及 `node scripts/watch-mesh.mjs` 生成预览与手表网格。增删车身文件后在 `native/apple` 重新运行 XcodeGen。

```sh
cd frontend
npm run build
npx playwright install chromium webkit
npm run test:e2e
cd ../backend
go test -race ./...
go vet ./...
```

如需使用本机 Chrome，设置 `CHROME_CHANNEL=chrome`。浏览器测试用隔离数据覆盖设置、驾驶与充电、地图回退、3D 交互和布局。可选的 `CYBERUI_TEST_PG_DSN` 指向专用 PostgreSQL 测试库，启用临时表集成检查。macOS 可用 `CYBERUI_TEST_URL` 和 `CYBERUI_TEST_KEY` 指向回环地址的测试后端，运行 `"Watt a Drive.app/Contents/MacOS/CyberUI" --verify-ui`，使用临时数据存储检查连接、车模、曲线和数据库大小。
