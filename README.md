<p align="center">
  <img src="./frontend/public/logo.png" alt="Watt a Drive 应用图标" width="80">
</p>
<h1 align="center">Watt a Drive</h1>
<p align="center">电车行程、能耗与充电看板</p>

<p align="center"><a href="README_EN.md">English</a> | 简体中文</p>

<p align="center">
  <a href="https://github.com/DeaglePC/TeslamateCyberUI/stargazers">
    <img src="https://img.shields.io/github/stars/DeaglePC/TeslamateCyberUI?style=for-the-badge&color=00f0ff&labelColor=222222&logo=github" alt="GitHub Stars" />
  </a>
  <a href="https://tsl.deaglepc.cn/">
    <img src="https://img.shields.io/website?url=https%3A%2F%2Ftsl.deaglepc.cn%2F&style=for-the-badge&color=00f0ff&labelColor=222222&logo=vercel" alt="Website Status" />
  </a>
  <a href="https://hub.docker.com/r/dupengcheng66666/teslamate-cyberui">
    <img src="https://img.shields.io/docker/pulls/dupengcheng66666/teslamate-cyberui?style=for-the-badge&color=00f0ff&labelColor=222222&logo=docker&label=frontend" alt="Frontend Docker Pulls" />
  </a>
  <a href="https://hub.docker.com/r/dupengcheng66666/teslamate-cyberui-backend">
    <img src="https://img.shields.io/docker/pulls/dupengcheng66666/teslamate-cyberui-backend?style=for-the-badge&color=00f0ff&labelColor=222222&logo=docker&label=backend" alt="Backend Docker Pulls" />
  </a>
</p>

<p align="center">用 TeslaMate 的数据查看车况、回顾行程、核对充电费用。支持 Web、Windows、macOS、Android、iPhone、iPad 和 Apple Watch。</p>

<p align="center">
  <a href="https://tsl.deaglepc.cn/?backend=https://tsldemo.deaglepc.cn/">在线体验</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="https://github.com/DeaglePC/TeslamateCyberUI/releases/latest">下载客户端</a> ·
  <a href="./native/README.md">各平台安装与配置</a> ·
  <a href="./frontend">Web 前端</a> ·
  <a href="./native/apple/CyberUI.xcodeproj">Xcode 工程</a>
</p>

![Watt a Drive 桌面端车况概览，展示 Model 3 充电进度、位置、七天电量曲线和最近活动](./screenshots/web.webp)

[演示站](https://tsl.deaglepc.cn/)使用[模拟数据后端](https://tsldemo.deaglepc.cn)，无需连接自己的车辆。演示模式不保存修改，充电计费设置只读。

**Windows 安装**　从[版本发布页](https://github.com/DeaglePC/TeslamateCyberUI/releases)下载对应的 `.exe`。Intel 和 AMD 电脑选 `x64`，Windows on Arm 电脑选 `arm64`。安装包自带 .NET，缺少 WebView2 时需要联网安装。文件名带 `unsigned` 表示未签名，请先核对 `SHA256SUMS`。详见 [Windows 说明](./native/README.md#windows)。

## 功能特性

| 页面 | 可以做什么 |
| --- | --- |
| 车况 | 查看电量、剩余续航、锁车状态和最近定位。充电时显示功率、已充入电量，以及预计结束时间或已充时长。 |
| 车辆详情 | 横向拖动车模查看不同角度，点按车模进入详情后可试色或切换车辆。还可查看 VIN、软件版本、里程和车内外温度。 |
| 电量与活动 | 对照电量曲线和行驶、充电、停放时段。切换 24 小时、7 天或自定义日期，点按曲线查看采样值。 |
| 驾驶 | 按日期筛选行程，查看路线、速度、电量变化和平均能耗，或将行程详情保存为图片。 |
| 充电 | 查看单次充电的电量和功率曲线，设置实付金额或按地点估算费用。查看每日明细、充电日历和地点分布。 |
| 设置 | 管理服务器、地图来源、语言、单位和外观，查看 PostgreSQL 数据库大小。 |

<table align="center">
  <tr>
    <th>车况首页</th>
    <th>驾驶记录</th>
    <th>充电记录</th>
  </tr>
  <tr>
    <td valign="top"><a href="./screenshots/home.webp"><img src="./screenshots/home.webp" alt="车况首页" width="250" /></a></td>
    <td valign="top"><a href="./screenshots/drive-list.webp"><img src="./screenshots/drive-list.webp" alt="驾驶记录" width="250" /></a></td>
    <td valign="top"><a href="./screenshots/charge-list.webp"><img src="./screenshots/charge-list.webp" alt="充电记录" width="250" /></a></td>
  </tr>
  <tr>
    <th>设置</th>
    <th>驾驶详情</th>
    <th>充电详情</th>
  </tr>
  <tr>
    <td valign="top"><a href="./screenshots/setting.webp"><img src="./screenshots/setting.webp" alt="设置" width="250" /></a></td>
    <td valign="top"><a href="./screenshots/drive-detail.webp"><img src="./screenshots/drive-detail.webp" alt="驾驶详情" width="250" /></a></td>
    <td valign="top"><a href="./screenshots/charge-detail.webp"><img src="./screenshots/charge-detail.webp" alt="充电详情" width="250" /></a></td>
  </tr>
</table>

以上为「Watt a Drive」桌面和移动端 Web 截图，使用模拟车况和行程数据。Model 3 由 RBLXSupercars / brandonleong28 创作，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 使用，已调整网格、灯光和材质。详见[素材说明](./frontend/public/vehicle/CREDITS.txt)。地图由 [OpenFreeMap](https://openfreemap.org/) 提供，数据来自 [© OpenMapTiles](https://openmaptiles.org/) 和 [© OpenStreetMap 贡献者](https://www.openstreetmap.org/copyright)。

## 目录

- [快速开始](#快速开始)
- [配置说明](#配置说明)
- [功能详解](#功能详解)
- [刷新与缓存](#刷新与缓存)
- [与 TeslaMate 的关系](#与-teslamate-的关系)
- [技术栈](#技术栈)
- [开发指南](#开发指南)
- [AI IDE Skill](#ai-ide-skill)
- [常见问题](#常见问题)

## 快速开始

已有运行中的 TeslaMate 和 Docker Compose 时，可以将 CyberUI 单独部署到同一台主机或内网中的另一台主机。只想预览界面时，直接使用[本地模拟数据](#本地模拟数据)。

### Docker 部署

在新目录中克隆项目。已有仓库时，直接在仓库根目录操作，保留原来的 `.env`。

```bash
git clone https://github.com/DeaglePC/TeslamateCyberUI.git
cd TeslamateCyberUI
cp .env.example .env
```

编辑 `.env`，填入 TeslaMate 的 PostgreSQL 连接信息。`TESLAMATE_DB_HOST` 必须是 **CyberUI 后端容器可以访问的地址**。如果数据库已经在内网可达，可以直接填写主机名或 IP。

```dotenv
TESLAMATE_DB_HOST=192.168.1.100
TESLAMATE_DB_PORT=5432
TESLAMATE_DB_USER=teslamate
TESLAMATE_DB_PASSWORD=your_password_here
TESLAMATE_DB_NAME=teslamate
```

<details>
<summary>数据库只在 TeslaMate 的 Docker 网络内可用</summary>

让后端同时加入两个网络。保留 `cyberui-internal` 供前端访问后端，把下面的网络配置合并到所用的 Compose 文件中。将 `teslamate_default` 换成实际网络名。

```yaml
services:
  backend:
    networks:
      - cyberui-internal
      - teslamate_default

networks:
  teslamate_default:
    external: true
```

如果 TeslaMate 的数据库服务名是 `database`，在 `.env` 中设置 `TESLAMATE_DB_HOST=database`。如果 MQTT 服务名是 `mosquitto`，再设置 `TESLAMATE_MQTT_HOST=mosquitto`。这种方式无需将 PostgreSQL 端口映射到宿主机。

</details>

首次部署或升级时，选择以下一种方式。

使用 **Docker Hub 发布版** 时，拉取前后端镜像并启动服务。

```bash
docker compose pull
docker compose up -d
docker compose ps
```

要运行 **当前分支的代码**，先切换到目标分支，再用[源码构建配置](./docker-compose.build.yml)同时构建前后端。Docker Hub 的 `latest` 随[版本标签](./.github/workflows/docker-publish.yml)发布，可能落后于开发分支。

```bash
docker compose -f docker-compose.build.yml up -d --build
```

### 首次连接

1. 在部署主机上打开 [http://localhost:8080](http://localhost:8080)。其他设备请用部署主机的域名或局域网 IP。
2. 点击 **使用当前站点**，让内置 Nginx 将 `/api/` 请求转发到后端。独立客户端也可以直接填写后端地址，例如 `http://server:8899`，无需附加 `/api/v1`。
3. 如果配置了 `CYBERUI_API_KEY`，填写服务器 API Key，然后点击 **测试并连接**。验证通过后，客户端在本机保存连接信息。

手机上的 `localhost` 指手机自身。跨设备访问建议使用 HTTPS。服务器地址和密钥可在 **设置 → 服务器** 中修改或移除。

## 配置说明

以下默认值适用于仓库的 Compose 文件。完整配置见 [docker-compose.yml](./docker-compose.yml) 和 [docker-compose.build.yml](./docker-compose.build.yml)，常用变量见 [.env.example](./.env.example)。

### 数据库和服务

| 变量 | 用途 | 默认值 |
| --- | --- | --- |
| `TESLAMATE_DB_HOST` | PostgreSQL 主机 | 必填 |
| `TESLAMATE_DB_PORT` | 数据库端口 | `5432` |
| `TESLAMATE_DB_USER` | 数据库用户名 | 必填 |
| `TESLAMATE_DB_PASSWORD` | 数据库密码 | 必填 |
| `TESLAMATE_DB_NAME` | 数据库名称 | `teslamate` |
| `TESLAMATE_DB_SSLMODE` | PostgreSQL SSL 模式 | `disable` |
| `CYBERUI_PORT` | Web 访问端口 | `8080` |
| `CYBERUI_API_PORT` | 宿主机上直接访问后端的端口 | `8899` |
| `CYBERUI_API_KEY` | 服务器密钥，留空关闭认证 | 空 |
| `CYBERUI_SERVER_MODE` | 运行模式，`debug` 或 `release` | `release` |
| `CYBERUI_MOCK_DATA` | 启用模拟数据，跳过数据库连接 | `false` |
| `LOG_LEVEL` | 日志级别，`debug`、`info`、`warn` 或 `error` | `info` |
| `TZ` | 容器时区 | `Asia/Shanghai` |
| `UMAMI_WEBSITE_ID` | 可选的 Umami 站点 ID | 空 |
| `UMAMI_SCRIPT_URL` | Umami 脚本地址，仅在配置站点 ID 后生效 | `https://cloud.umami.is/script.js` |

即使开启模拟模式，两份 Compose 文件仍会校验三个必填的数据库变量。只想在本机体验时，可以[直接运行模拟后端](#本地模拟数据)。

### MQTT 可选配置

接入 TeslaMate 的 MQTT 服务后，后端在返回车况时补充锁车、插枪和哨兵模式状态，充电时还会更新已充入电量和剩余时间。未连上 MQTT 时，仍可查看数据库中的记录。

| 变量 | 用途 | 默认值 |
| --- | --- | --- |
| `TESLAMATE_MQTT_HOST` | MQTT 服务器地址 | `TESLAMATE_DB_HOST` |
| `TESLAMATE_MQTT_PORT` | MQTT 端口 | `1883` |
| `TESLAMATE_MQTT_USERNAME` | 用户名 | 空 |
| `TESLAMATE_MQTT_PASSWORD` | 密码 | 空 |
| `TESLAMATE_MQTT_CLIENT_ID` | 客户端 ID 前缀 | `teslamate-cyberui-backend` |

### 地图和前端构建

默认使用 OpenStreetMap 数据，无需 Key。优先加载 OpenFreeMap 矢量地图，无法渲染时使用 OpenStreetMap 标准瓦片。地图需要联网。

使用高德地图时，在[高德开放平台](https://console.amap.com/dev/key/app)创建 **Web 端（JS API）** Key。在 **设置 → 地图服务 → 高德地图 API Key** 中填写，点击 **验证并启用**。应用会处理 GCJ-02 坐标转换。中国大陆以外的地点或高德服务不可用时，使用默认地图。

| 变量 | 用途 | 默认值 |
| --- | --- | --- |
| `VITE_API_BASE_URL` | 首次连接时预填的服务器地址 | 空 |
| `VITE_AMAP_SERVICE_HOST` | 高德 JS API 安全代理的公开地址 | 空 |

这两个变量在前端构建时生效。使用 Docker 时请通过 `docker-compose.build.yml` 重新构建。高德安全密钥只放在代理服务端。地图偏好和高德 Web Key 会同步至连接同一后端的设备。

可通过 `?backend=` 指定服务器地址并自动测试连接，例如[连接演示后端](https://tsl.deaglepc.cn/?backend=https://tsldemo.deaglepc.cn/)。客户端也识别 `apikey` 参数。请在连接页输入真实密钥，分享链接时只包含服务器地址。

## 功能详解

### 车辆概览与地图

- **3D 车模**根据 TeslaMate 提供的车型、年款线索、轮毂和车漆匹配本地资源。支持 Model S、3、X、Y、Y L、Cybertruck、Semi 和 Roadster，区分部分新旧款。新版灯光减少深色车漆上的强反光。WebGL 2 不可用时，已识别车型会显示对应车漆的静态渲染图。[车型识别与来源](./doc/vehicle-models.md)
- **车辆详情**可临时预览其他车漆，关闭详情即恢复原车配色。VIN 默认只显示末五位。多车用户可以在这里切换车辆。
- **地图卡片**首次加载直接定位到车辆、充电点或整段行程。用 **＋ / −** 缩放，点击定位图标复位，或展开地图查看全貌。桌面端在卡片内按住 `Ctrl` 或 `⌘` 滚动也能缩放。手机上可展开地图后拖动。

<table align="center">
  <tr>
    <th>车漆试色</th>
    <th>围栏与电价</th>
    <th>充电统计</th>
  </tr>
  <tr>
    <td valign="top"><a href="./screenshots/vehicle.webp"><img src="./screenshots/vehicle.webp" alt="车漆试色" width="250" /></a></td>
    <td valign="top"><a href="./screenshots/charge-pricing.webp"><img src="./screenshots/charge-pricing.webp" alt="围栏与电价" width="250" /></a></td>
    <td valign="top"><a href="./screenshots/charge-stats.webp"><img src="./screenshots/charge-stats.webp" alt="充电统计" width="250" /></a></td>
  </tr>
</table>

### 驾驶和充电记录

在 **记录** 和 **统计** 之间切换，使用日期筛选器选择近 7 天、近 30 天或自定义时段。宽屏可并排查看列表和详情。点击统计图中有记录的日期或每日明细，可以返回当天的记录。

- **驾驶详情**可以切换速度和电量曲线。沿曲线移动时，地图会标出对应位置。展开 **更多数据和图表**，可查看功率、海拔、速度分布，以及有采样记录的温度和胎压。
- **充电详情**显示起止时间、充入电量、平均功率及费用。点 **围栏与电价**，可以为已结束的充电填写实付，也可以设置地点名称、20 至 5000 米的围栏半径和每度电单价。
- **费用优先级**依次为本次实付、TeslaMate 原费用、围栏估算。0 元表示免费。改价会重新估算围栏内缺少费用的历史记录，适用于同一后端的所有车辆。上图按电表用电量 36.27 kWh 和每度 0.90 元计算，估算为 32.64 元。[计费规则及权限](./doc/charge-pricing.md)
- **充电统计**可以切换充入电量、次数、总时长和费用。若只有部分记录有价格，选择 **已知费用** 可查看计费笔数。展开 **充电日历和地点分布** 查看月历、地图和地点排名。

### 主题与背景

在 **设置 → 显示偏好** 中可以调整语言、单位和文字大小，部分手机还可选择底栏材质。打开 **主题与背景** 可选深色（默认）、浅色、赛博、特斯拉、科技蓝和极光。

- 选择不超过 30 MB 的图片，拖动边角裁剪或点 **适配屏幕**。点 **应用背景** 后保存，后续可以用原图重新裁剪。
- **从背景自动取色** 会保留当前深浅模式。卡片效果可以实时预览，重置后为 70% 不透明度和 16 px 模糊。
- **删除背景 → 确认删除** 会同时删除服务器上的背景和原图。连接到同一服务器的设备重新加载后都会恢复纯色背景。
- iPhone 上的 **在 Apple Watch 显示背景** 会向配对手表发送缩略图。这个选项默认关闭，只保存在当前 iPhone 上。

### 安装为 PWA

使用 HTTPS 或 localhost 打开 Web 版。在 iPhone 上通过 Safari 的 **分享 → 添加到主屏幕** 安装，在桌面 Chrome 或 Edge 中使用地址栏的安装按钮。安装后可从独立窗口进入，移动端底栏会为屏幕底部的安全区域留出空间。

## 刷新与缓存

首页在前台时，各类数据按以下间隔自动请求。切回前台时会重新请求，点击顶部刷新按钮也可以手动更新。

| 首页内容 | 刷新间隔 |
| --- | --- |
| 车辆列表、当前车况和概览 | 30 秒 |
| 最近活动中的行程和充电 | 2 分钟 |
| 电量曲线和活动时间线 | 3 分钟 |

- **前端**采用先显示缓存、再后台更新的策略（SWR）。记录列表、详情和统计按需加载，通常可在 12 秒内直接复用同一请求的结果，过期后在后台更新。切换页面或筛选条件会取消已无用的请求。
- **Android、iPhone、iPad 和 macOS** 先显示最近 24 小时内保存的车况摘要和上次同步时间，启动时并行读取车辆列表与所选车辆的状态。即使摘要已经过期，只要本机保留了有效的连接配置，原生界面就能在完整页面加载前显示最新读数。更换车辆、服务器或密钥，或移除连接时会清除旧的启动数据。
- **网页、PWA 和 Windows** 在加载前端脚本时就开始请求已配置车辆的数据。Windows 还会在 WebView2 启动时显示最近 24 小时内保存的电量、续航和同步时间。新连接可在验证成功的响应中收到首车状态，旧服务器仍支持分步读取。地图和历史图表在车况显示后再加载。
- **Apple Watch** 启动时可先显示保存的电量和续航，再通过配对的 iPhone 更新。手表不保存服务器密钥。
- **后端**通过 `singleflight` 合并同时到达的相同查询，并为不同结果设置缓存有效期（TTL）。车辆状态和概览分别缓存 3 秒和 5 秒，返回前再合并可用的 MQTT 读数。保存电价后会清除相关的充电和概览缓存。
- **SQL 查询**优先按车辆和时间获取最新状态。后端并行读取概览数据，行程和充电列表先分页再关联详情。电量历史会精简连续不变的采样点，保留变化点和区间端点。
- **网络传输**使用 Gzip 压缩。Nginx 复用后端连接，为带内容哈希的前端资源设置长期缓存，要求浏览器重新验证入口页面和 Service Worker。PWA 可缓存界面资源和访问过的车模，获取最新车况仍需联网。

## 与 TeslaMate 的关系

Watt a Drive 是 TeslaMate CyberUI 项目的客户端。TeslaMate 负责采集和记录车辆数据。CyberUI 后端只读访问 TeslaMate 的业务表，可以与 Grafana 同时运行。

```mermaid
graph LR
    A[Tesla API] --> B[TeslaMate]
    B --> C[PostgreSQL]
    C -->|只读车辆记录| D[CyberUI 后端]
    B -.-> M[MQTT]
    M -.->|可选| D
    D -->|HTTP API| E[Watt a Drive Web 与原生客户端]
```

后端启动时尝试创建 `ui_settings`，用于保存界面偏好和背景。首次保存围栏或实付时，会在同一数据库创建 `cyberui_charge_fences` 和 `cyberui_charge_costs`。仅浏览充电详情无需创建这两张表。首次保存需要建表和创建序列的权限，后续需要相应的读写及序列使用权限。

## 技术栈

- 后端使用 [Go 1.24+](./backend/go.mod)、Gin、sqlx、PostgreSQL 和可选的 MQTT。
- 前端使用 [Node.js 22+](./frontend/Dockerfile) 构建，基于 [React 18、TypeScript、Vite、Zustand 和 Tailwind CSS](./frontend/package.json)。Three.js 渲染车模，SVG 和 ECharts 绘制图表，Leaflet、MapLibre GL 和高德 JS API 提供地图。
- [Nginx](./frontend/nginx.conf) 提供静态文件并代理 API。两份 Compose 配置均包含前后端健康检查。

## 开发指南

### 本地模拟数据

需要 Go 1.24+ 和 Node.js 22+。从仓库根目录打开两个终端。第一个运行后端，模拟模式会跳过 PostgreSQL 和 MQTT。

```bash
cd backend
go mod download
CYBERUI_SERVER_HOST=127.0.0.1 CYBERUI_MOCK_DATA=true go run ./cmd/server
```

第二个运行前端，Vite 默认将 `/api` 代理到 `http://localhost:8080`。

```bash
cd frontend
npm ci
npm run dev -- --host localhost
```

打开 [http://localhost:5173](http://localhost:5173)，选择 **使用当前站点 → 测试并连接**。模拟模式读取内置样例，不持久化写入，计费接口返回 `403`。

### 连接真实数据库

在启动后端的终端导出上述 `TESLAMATE_DB_*` 和可选的 `TESLAMATE_MQTT_*` 环境变量，关闭模拟模式，在 `backend` 目录运行 `go run ./cmd/server`。Go 进程直接读取环境变量，不会自动加载根目录的 `.env`。直接运行时，后端端口由 `CYBERUI_SERVER_PORT` 指定，默认 `8080`。

### 构建与测试

在仓库根目录运行以下命令，测试会使用 Chromium 和 WebKit。

```bash
(cd backend && go test ./...)
cd frontend
npm ci
npm run build
npx playwright install chromium webkit
npm run test:e2e
```

Web 产物位于 `frontend/dist`。打包 Windows、Android、macOS、iPhone、iPad 或 Apple Watch 客户端前，请阅读[原生客户端构建说明](./native/README.md)。标签打包和各平台签名见[发布指南](./native/RELEASING.md)。

### 项目结构

```text
TeslamateCyberUI/
├── backend/
│   ├── cmd/server/        后端入口和路由
│   └── internal/          cache, config, handler, logger, middleware, model, mqtt, repository
├── frontend/
│   ├── src/dashboard/     车况、记录、图表与缓存
│   ├── src/vehicle/       车型匹配与 3D 渲染
│   ├── public/vehicle/    车模、静态渲染图和许可
│   └── tests/             Playwright 测试
├── native/                Windows, macOS, Android, iOS, iPadOS, watchOS
├── skill/                 tesla-stats
├── docker-compose.yml
└── docker-compose.build.yml
```

### API 接口

启用认证后，访问 `/api/v1` 下的接口需要在 `X-API-Key` 请求头中提供密钥。`/health` 可直接访问。[完整路由](./backend/cmd/server/main.go)

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/health` | 后端健康检查，无需认证 |
| GET | `/api/v1/auth/test` | 验证当前连接和密钥 |
| GET | `/api/v1/cars` | 车辆列表 |
| GET | `/api/v1/cars/:id/status` | 车况 |
| GET | `/api/v1/cars/:id/drives` | 驾驶记录 |
| GET | `/api/v1/cars/:id/drives/stats_summary` | 驾驶统计 |
| GET | `/api/v1/cars/:id/drives/positions` | 多行程轨迹 |
| GET | `/api/v1/cars/:id/drives/speed_histogram` | 驾驶速度分布 |
| GET | `/api/v1/drives/:id` | 驾驶详情 |
| GET | `/api/v1/drives/:id/positions` | 单次行程轨迹和采样点 |
| GET | `/api/v1/drives/:id/speed_histogram` | 单次行程速度分布 |
| GET | `/api/v1/cars/:id/charges` | 充电记录 |
| GET | `/api/v1/cars/:id/charges/stats_summary` | 充电统计 |
| GET | `/api/v1/charges/:id` | 充电详情 |
| GET | `/api/v1/charges/:id/stats` | 充电采样点 |
| GET, PUT | `/api/v1/charges/:id/pricing` | 读取或保存围栏和实付 |
| GET | `/api/v1/cars/:id/stats/overview` | 车辆概览 |
| GET | `/api/v1/cars/:id/stats/soc-history` | 电量历史 |
| GET | `/api/v1/cars/:id/stats/states-timeline` | 活动时间线 |
| GET | `/api/v1/cars/:id/stats/efficiency` | 能效 |
| GET | `/api/v1/cars/:id/stats/battery` | 电池统计 |
| GET | `/api/v1/stats/database-size` | 数据库大小，单位为字节 |
| GET, POST, PUT | `/api/v1/settings` | 读取、单项更新或批量更新设置 |
| GET | `/api/v1/background-image/hash` | 背景图片哈希 |
| GET, POST, DELETE | `/api/v1/background-image` | 读取、上传或删除背景 |

## AI IDE Skill

仓库包含 [`tesla-stats`](./skill/SKILL.md)，可用于 [OpenClaw](https://github.com/openclaw/openclaw) 和下列 AI 编程工具。脚本需要 Python 3 和 `requests`。可以查询车况、电量历史、行程、充电、电池健康与能效，也可读写界面设置。

<table align="center">
  <tr>
    <th>通勤查询</th>
    <th>路况分析</th>
    <th>行程记录</th>
  </tr>
  <tr>
    <td valign="top"><a href="./screenshots/openclaw-commute.webp"><img src="./screenshots/openclaw-commute.webp" alt="通勤查询" width="250" /></a></td>
    <td valign="top"><a href="./screenshots/openclaw-traffic.webp"><img src="./screenshots/openclaw-traffic.webp" alt="路况分析" width="250" /></a></td>
    <td valign="top"><a href="./screenshots/openclaw-trip.webp"><img src="./screenshots/openclaw-trip.webp" alt="行程记录" width="250" /></a></td>
  </tr>
</table>

### 支持平台

| 平台 | 项目级目录 | 全局目录 |
| --- | --- | --- |
| Claude Code | `.claude/skills/` | `~/.claude/skills/` |
| Codex (OpenAI) | `.codex/skills/` | `~/.codex/skills/` |
| Gemini CLI | `.gemini/skills/` | `~/.gemini/skills/` |
| Antigravity | `.agent/skills/` | `~/.gemini/antigravity/skills/` |
| Cursor | `.cursor/skills/` | `~/.cursor/skills/` |

### 安装方式

从仓库根目录进入 `skill`，按系统和安装范围选择一条命令。

```bash
cd skill

# Windows PowerShell
.\install.ps1                          # 交互模式
.\install.ps1 -Platforms all           # 安装到所有平台（项目级）
.\install.ps1 -Global -Platforms all   # 安装到所有平台（全局）

# Linux / macOS
bash install.sh                         # 交互模式
bash install.sh all                     # 安装到所有平台（项目级）
bash install.sh --global all            # 安装到所有平台（全局）
```

### 安装后配置

在运行助手的环境中设置 API 地址。服务器启用认证时，再设置 API Key。

```bash
export TESLA_STATS_BASE_URL=http://your-server:8080/api/v1
export TESLA_STATS_API_KEY=your-api-key
```

可以直接问「过去 24 小时电量变化最大的是哪段行程？」

## 常见问题

### 无法连接服务器或数据库？

先运行 `docker compose ps` 和 `docker compose logs --tail=100 backend`。确认后端容器能解析数据库主机名，数据库端口、凭据和访问权限正确。默认部署可用 `http://localhost:8899/health` 检查后端，`http://localhost:8080/api/v1/auth/test` 检查前端代理及认证。启用认证后，后者需要密钥。

### 高德地图没有加载？

检查网络、Web 端 JS API Key、域名设置和安全代理。遇到 `USERKEY_PLAT_NOMATCH` 时，确认使用的是 Web 端 JS API Key。也可以在 **设置 → 地图服务** 切回 OpenStreetMap。

### 车况刷新了，为什么位置没有变化？

顶部更新时间是客户端读取车况的时间，地图下方是车辆最后一次定位的时间。车辆休眠或 TeslaMate 暂未写入新位置时，两者会不同。可手动刷新并核对[各项刷新间隔](#刷新与缓存)。

### 围栏与电价无法保存？

确认前后端已一起升级，并检查是否开启了模拟模式、数据库账户是否有权写入 CyberUI 配置表。若收到 `409`，请重新加载这笔记录，核对最新价格后再保存。

## 许可证

项目代码及自制的 Cybertruck 模型采用 [MIT 许可](./frontend/public/vehicle/VEHICLE-MIT.txt)，允许商用和再分发。其他社区模型采用 CC BY 4.0。手表网格和渲染图遵循对应的车模许可。复用时请保留[许可、署名与修改说明](./frontend/public/vehicle/CREDITS.txt)。

## 致谢

- [TeslaMate](https://github.com/adriankumpf/teslamate) - 优秀的 Tesla 数据记录工具
- [Gin](https://github.com/gin-gonic/gin) - Go Web 框架
- [React](https://react.dev/) - UI 框架
- [Tailwind CSS](https://tailwindcss.com/) - CSS 框架
- [ECharts](https://echarts.apache.org/) - 数据可视化库
