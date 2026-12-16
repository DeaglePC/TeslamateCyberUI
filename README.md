<p align="center">
  <img src="./frontend/public/logo.png" alt="TeslaMate CyberUI Logo" width="80">
</p>
<h1 align="center">TeslaMate CyberUI</h1>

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

<p align="center">TeslaMate 车况看板，支持 Web、macOS、Android、iOS、iPadOS 和 Apple Watch。</p>

[各平台安装与配置](./native/README.md) · [Web 前端](./frontend) · [苹果客户端工程](./native/apple/CyberUI.xcodeproj)

![CyberUI Web 车况首页](./screenshots/web.webp)

截图使用测试库。Model 3 由 RBLXSupercars / brandonleong28 创作，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 使用，已调整网格、灯光和材质。[素材说明](./frontend/public/vehicle/CREDITS.txt)。地图使用 OpenFreeMap、© OpenMapTiles、© OpenStreetMap contributors。

> **🌟 在线体验 (Demo)**
>
> - **前端访问**：[https://tsl.deaglepc.cn/](https://tsl.deaglepc.cn/)
> - **后端 API**：[https://tsldemo.deaglepc.cn](https://tsldemo.deaglepc.cn) *(自动在前端填充。用于演示的假数据)*

<h3 align="center">🦞 接入 <a href="https://github.com/openclaw/openclaw">OpenClaw</a> 技能</h3>
<p align="center">
<table align="center">
  <tr>
    <th align="center">🚗 通勤查询</th>
    <th align="center">� 路况分析</th>
    <th align="center">🗺️ 行程记录</th>
  </tr>
  <tr>
    <td valign="middle"><img src="./screenshots/openclaw-commute.webp" width="250" /></td>
    <td valign="middle"><img src="./screenshots/openclaw-traffic.webp" width="250" /></td>
    <td valign="middle"><img src="./screenshots/openclaw-trip.webp" width="250" /></td>
  </tr>
</table>
</p>

<h3 align="center">UI 展示</h3>
<p align="center">
<table align="center">
  <tr>
    <th align="center">🏠 主页</th>
    <th align="center">🛣️ 驾驶记录</th>
    <th align="center">⚡ 充电记录</th>
  </tr>
  <tr>
    <td valign="top"><img src="./screenshots/home.webp" width="250" /></td>
    <td valign="top"><img src="./screenshots/drive-list.webp" width="250" /></td>
    <td valign="top"><img src="./screenshots/charge-list.webp" width="250" /></td>
  </tr>
  <tr>
    <th align="center">�️ 驾驶详情</th>
    <th align="center">⚡ 充电详情</th>
    <th align="center">⚙️ 设置</th>
  </tr>
  <tr>
    <td valign="top"><img src="./screenshots/drive-detail.webp" width="250" /></td>
    <td valign="top"><img src="./screenshots/charge-detail.webp" width="250" /></td>
    <td valign="top"><img src="./screenshots/setting.webp" width="250" /></td>
  </tr>
</table>
</p>


## 目录

- [功能特性](#功能特性)
- [技术栈](#技术栈)
- [与 TeslaMate 的关系](#与-teslamate-的关系)
- [快速开始](#快速开始)
- [配置说明](#配置说明)
- [开发指南](#开发指南)
- [AI IDE Skill](#ai-ide-skill)
- [功能详解](#功能详解)
- [常见问题](#常见问题)

## 功能特性

### 🚗 车辆状态监控
- **实时状态** - 电池电量、续航里程、车辆位置、当前状态
- **车辆展示** - 根据 TeslaMate 车型和车漆自动匹配本地 3D 车模，覆盖 Model S、3、X、Y 和 Cybertruck，支持旋转、临时试色及同款同色静态回退。[车型识别与素材说明](./native/README.md#车模与测试)
- **车辆详情** - 点击车模查看详细信息（VIN、型号、颜色、软件版本）
- **位置地图** - 显示车辆当前位置和地址
- **充电状态** - 实时显示充电电压、功率

### 📊 数据统计
- **概览统计** - 总里程、能效统计、温度信息
- **SOC 历史** - 电池电量变化曲线，支持自定义日期范围
- **活动时间线** - 可视化显示行驶、充电、在线、离线状态时间线

### ⚡ 充电管理
- **充电记录列表** - 所有充电历史，支持筛选和排序
- **充电详情** - 单一充电地点、开始和结束时间、电量及功率曲线
- **费用计算** - 在「围栏与电价」设置本次实付、地点名称、半径和每度电单价，详见[充电围栏和计费](doc/charge-pricing.md)
- **充电统计** - 每日明细只列有充电的日期，月历可点进当天记录，地点分布同时显示地图与排名

### 🛣️ 驾驶记录
- **驾驶记录列表** - 所有驾驶历史，支持筛选和排序
- **驾驶详情** - 速度/功率曲线、海拔变化、驾驶时长、能耗统计
- **胎压监测** - 实时显示四轮胎压数据
- **温度信息** - 车内外温度记录
- **轨迹地图** - 支持高德地图和 OpenStreetMap 两种地图源
- **中国坐标纠偏** - 高德地图自动处理 GCJ-02 坐标偏移

### 🎨 个性化设置
- **外观** - 深浅色、文字大小、底栏材质及其他主题
- **自动取色** - 从背景图提取主题色，保留当前深浅模式
- **自定义背景** - 使用当前车型和电量预览背景，支持更换、重新裁剪和删除
- **卡片效果** - 调节不透明度和背景模糊，支持一键重置
- **多语言** - 支持中文/英文切换
- **单位切换** - 公制/英制单位切换

### 🔧 系统设置
- **地图源切换** - 高德地图（中国推荐）/ OpenStreetMap
- **API 连接配置** - 配置后端地址和 API Key
- **高德地图 Key** - 验证、启用或移除高德地图 Web 端 Key
- **数据库大小** - 在设置查看和刷新 PostgreSQL 整库占用

### 🐳 Docker 一键部署
- **多阶段构建** - 前后端独立构建，优化镜像体积
- **环境变量配置** - 所有配置通过环境变量注入，无需修改代码
- **健康检查** - 内置容器健康检查，确保服务可用

### 🧪 Mock 数据模式
- **无需数据库** - 无需连接 TeslaMate 即可运行完整 UI
- **开发调试** - 内置模拟数据，支持前端开发和 UI 预览
- **在线演示** - 用于 Demo 站点展示

### 📱 PWA（渐进式 Web 应用）支持
本面板已完整支持 PWA，提供媲美原生 App 的沉浸式体验：
- **秒开体验** - 支持核心资源的本地离线缓存
- **桌面/主屏幕安装** - 在桌面系统（Chrome/Edge）或移动端（iOS/Android 主屏幕）可一键“安装到设备”
- **原生沉浸感** - 隐藏浏览器状态栏与导航条，在移动设备上以独立窗口查看车况

> **💡 最佳实践**：建议不要在浏览器内直接高频使用。请在你的手机浏览器（如 Safari）底部点击“分享” -> “添加到主屏幕”，或在电脑端浏览器的地址栏右侧点击“安装应用”图标，将其以独立 App 的形式运行以获得完美体验。

## 技术栈

### 后端
- **Go 1.21+** - 后端语言
- **Gin** - Web 框架
- **sqlx** - 数据库操作
- **PostgreSQL** - 只读访问 TeslaMate 数据表，CyberUI 配置独立保存

### 前端
- **React 18** - UI 框架
- **TypeScript** - 类型安全
- **Vite** - 构建工具
- **Tailwind CSS** - 样式框架
- **ECharts** - 数据可视化
- **Zustand** - 状态管理

## 与 TeslaMate 的关系

### 架构说明

```mermaid
graph TD
    A[Tesla API] --> B[TeslaMate] --> C[PostgreSQL]
    C -- 只读访问 --> D[CyberUI 后端]
    D -- API --> E[CyberUI 前端]
```

**TeslaMate CyberUI 是一个独立的可视化面板，它：**
- 🔗 **只读访问** TeslaMate 的业务表。界面偏好和自定义计费使用独立的 CyberUI 配置表。
- 📊 **不修改**任何 TeslaMate 数据
- 🚀 **独立部署**，不影响 TeslaMate 运行
- 🔄 **实时读取** TeslaMate 记录的数据

### 为什么需要 CyberUI？

TeslaMate 自带 Grafana 仪表盘，但：
- Grafana 更偏向数据分析，不够直观
- CyberUI 提供更现代化的移动端友好界面
- 独立部署，可作为 TeslaMate 的补充视图

## 快速开始

### 前置要求

1. **已运行 TeslaMate** - 确保 TeslaMate 正常运行并记录数据
2. **Docker & Docker Compose** - 推荐使用 Docker 部署
3. **高德地图 API Key** (可选) - 用于驾驶轨迹地图

### 配置 TeslaMate 数据库访问

CyberUI 需要访问 TeslaMate 的 PostgreSQL 数据库。你需要确保：

#### 方法一：TeslaMate 使用默认 Docker 网络

如果你的 TeslaMate 使用 Docker 部署，确保数据库端口可访问：

```yaml
# TeslaMate 的 docker-compose.yml 示例
services:
  database:
    image: postgres:15
    # 暴露端口或使用外部网络
    ports:
      - "5432:5432"  # 可选：暴露给主机访问
```

#### 方法二：使用同一 Docker 网络

将 CyberUI 加入 TeslaMate 的网络：

```yaml
# CyberUI 的 docker-compose.yml
services:
  backend:
    networks:
      - teslamate_default  # TeslaMate 的网络
networks:
  teslamate_default:
    external: true
```

#### 方法三：环境变量配置

最简单的方式是通过环境变量连接：

```bash
# 创建 .env 文件
TESLAMATE_DB_HOST=your-teslamate-db-host
TESLAMATE_DB_PORT=5432
TESLAMATE_DB_USER=teslamate
TESLAMATE_DB_PASSWORD=your-password
TESLAMATE_DB_NAME=teslamate
```

### Docker 部署

```bash
# 1. 克隆项目
git clone https://github.com/DeaglePC/TeslamateCyberUI.git
cd TeslamateCyberUI

# 2. 创建配置文件（根据实际情况修改）
cp .env.example .env
# 编辑 .env，填入 TeslaMate 数据库连接信息等配置
# vi .env

# 3. 启动服务
docker compose up -d

# 4. 查看日志
docker compose logs -f

# 5. 访问应用
# http://localhost:8080
```

### 本地开发 (Mock 数据模式)

如果本地没有 TeslaMate 数据库，可以开启 Mock 数据模式进行前端开发和 UI 预览：

```bash
# 后端
cd backend
go mod download
# 临时启用 Mock 数据环境变量
export CYBERUI_MOCK_DATA=true
go run cmd/server/main.go

# 前端 (新终端窗口)
cd frontend
npm install
npm run dev
```

### 本地开发 (真实数据库模式)

```bash
# 后端
cd backend
go mod download
# 通过 .env / 环境变量 / configs/config.yaml 配置好真实数据库连接
go run cmd/server/main.go

# 前端 (新终端窗口)
cd frontend
npm install
npm run dev
```

## 配置说明

### 环境变量

#### 数据库连接（必填）

| 变量名                  | 说明                 | 默认值      | 必填 |
| ----------------------- | -------------------- | ----------- | ---- |
| `TESLAMATE_DB_HOST`     | TeslaMate 数据库地址 | -           | ✅    |
| `TESLAMATE_DB_PORT`     | 数据库端口           | `5432`      |      |
| `TESLAMATE_DB_USER`     | 数据库用户名         | -           | ✅    |
| `TESLAMATE_DB_PASSWORD` | 数据库密码           | -           | ✅    |
| `TESLAMATE_DB_NAME`     | 数据库名称           | `teslamate` |      |
| `TESLAMATE_DB_SSLMODE`  | SSL 模式             | `disable`   |      |

#### 服务配置

| 变量名                | 说明                                            | 默认值          |
| --------------------- | ----------------------------------------------- | --------------- |
| `CYBERUI_PORT`        | 前端网页访问端口                                | `8080`          |
| `CYBERUI_API_PORT`    | 后端 API 暴露端口（用于调试）                   | `8899`          |
| `CYBERUI_SERVER_MODE` | 运行模式（`debug` / `release`）                 | `release`       |
| `LOG_LEVEL`           | 日志级别（`debug` / `info` / `warn` / `error`） | `info`          |
| `TZ`                  | 时区                                            | `Asia/Shanghai` |

#### API 设置

| 变量名              | 说明                             | 默认值 |
| ------------------- | -------------------------------- | ------ |
| `VITE_API_BASE_URL` | 前端默认 API 地址（构建时生效）  | 空     |
| `CYBERUI_API_KEY`   | API 认证密钥（留空则不启用认证） | 空     |

> 💡 支持通过 URL 参数传递后端地址和 API Key，例如：
> `https://tsl.deaglepc.cn/?backend=https://tsldemo.deaglepc.cn/&apikey=xxx`


#### Mock 数据

| 变量名              | 说明                                   | 默认值  |
| ------------------- | -------------------------------------- | ------- |
| `CYBERUI_MOCK_DATA` | 启用 Mock 数据模式（`true` / `false`） | `false` |

### 高德地图配置

1. 访问 [高德开放平台](https://console.amap.com/dev/key/app)
2. 创建应用，选择「Web端 (JS API)」类型
3. 获取 Key 后在设置页面填入

> ⚠️ **重要**：必须选择「Web端 (JS API)」类型，不能使用「Web服务」类型。

## AI IDE Skill

本项目内置了 `tesla-stats` 技能包，可安装到主流 AI IDE 中，让 AI 助手直接查询你的 Tesla 数据。

### 支持功能

- 🚗 查询车辆实时状态（电量、续航、位置）
- 📊 获取 SoC 历史、活动时间线
- ⚡ 查看充电/驾驶记录及详情
- 🔋 电池健康与效率统计
- ⚙️ 读写 UI 设置

### 支持平台

| 平台 | 项目级目录 | 全局目录 |
| --- | --- | --- |
| Claude Code | `.claude/skills/` | `~/.claude/skills/` |
| Codex (OpenAI) | `.codex/skills/` | `~/.codex/skills/` |
| Gemini CLI | `.gemini/skills/` | `~/.gemini/skills/` |
| Antigravity | `.agent/skills/` | `~/.gemini/antigravity/skills/` |
| Cursor | `.cursor/skills/` | `~/.cursor/skills/` |

### 安装方式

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

设置环境变量后，即可在 AI IDE 中直接对话查询 Tesla 数据：

```bash
export TESLA_STATS_BASE_URL=http://your-server:8080/api/v1
export TESLA_STATS_API_KEY=your-api-key
```

> 💡 **使用示例**：在 AI IDE 中输入 「查看我的 Tesla 当前状态」或 「Show my Tesla's SoC history for last 24 hours」。

## 功能详解

### 首页仪表盘

| 功能     | 说明                                  |
| -------- | ------------------------------------- |
| 车辆图片 | 根据车型和颜色自动匹配 Tesla 官方图片 |
| 电量显示 | 电池图标 + 百分比，低于 20% 变红      |
| 状态信息 | 当前状态（行驶/充电/在线/离线/休眠）  |
| 位置地图 | 当前车辆位置，显示地址                |
| 统计卡片 | 续航、里程、软件版本、温度            |
| SOC 图表 | 电池电量变化曲线                      |
| 时间线   | 状态变化时间线可视化                  |

### 充电记录

| 功能     | 说明                   |
| -------- | ---------------------- |
| 列表筛选 | 按时间范围筛选充电记录 |
| 充电详情 | 电量曲线、功率曲线     |
| 充电统计 | 充电时长、能量、费用   |
| 位置地图 | 充电位置显示           |

### 驾驶记录

| 功能     | 说明                         |
| -------- | ---------------------------- |
| 列表筛选 | 按时间范围筛选驾驶记录       |
| 驾驶详情 | 速度曲线、功率曲线、海拔变化 |
| 轨迹地图 | 高德/OpenStreetMap 双地图源  |
| 驾驶统计 | 距离、时长、平均能耗         |

### 主题与背景

打开 **设置 → 显示偏好 → 主题与背景**。可选深色（默认）、浅色、赛博、特斯拉、科技蓝和极光。

- 选择不超过 30 MB 的图片，拖动边角裁剪，或点「适配屏幕」。点「应用背景」后才会保存。重新裁剪可使用服务器中保留的原图。
- 「从背景自动取色」会调整界面配色。关闭后恢复手动主题。拖动滑块可以预览卡片效果，重置会恢复 70% 不透明度和 16 px 模糊。
- **删除背景 → 确认删除** 会删除服务器上的背景及原图。连接到同一服务器的设备重新加载后都会显示纯色背景。
- iPhone 可单独开启「在 Apple Watch 显示背景」，向配对手表发送缩略图。这个选项默认关闭，只保存在当前 iPhone 上。

## 开发指南

前端用 Node.js 22+，运行 `npm ci` 后可以 `npm run dev` 或 `npm run build`。如需构建 Android、Mac、iPhone、iPad 或 Watch 客户端，请先阅读[打包说明](./native/README.md)。

### 项目结构

```
TeslamateCyberUI/
├── backend/                 # Go 后端
│   ├── cmd/server/         # 应用入口
│   ├── internal/
│   │   ├── config/         # 配置管理
│   │   ├── handler/        # HTTP 处理器
│   │   ├── model/          # 数据模型
│   │   └── repository/     # 数据仓储
│   └── configs/            # 配置文件
├── frontend/               # React 前端
│   ├── src/
│   │   ├── components/     # 组件
│   │   ├── pages/          # 页面
│   │   ├── services/       # API 服务
│   │   ├── store/          # 状态管理
│   │   └── utils/          # 工具函数
│   └── public/
├── docker-compose.yml
└── README.md
```

### API 接口

```
GET /api/v1/cars                    # 车辆列表
GET /api/v1/cars/:id/status         # 车辆状态
GET /api/v1/cars/:id/charges        # 充电记录
GET /api/v1/cars/:id/drives         # 驾驶记录
GET /api/v1/charges/:id             # 充电详情
GET /api/v1/charges/:id/stats       # 充电统计
GET /api/v1/charges/:id/pricing     # 当前匹配的围栏和费用
PUT /api/v1/charges/:id/pricing     # 保存 CyberUI 围栏或本次实付
GET /api/v1/drives/:id              # 驾驶详情
GET /api/v1/drives/:id/positions    # 驾驶轨迹
GET /api/v1/cars/:id/stats/overview # 概览统计
GET /api/v1/cars/:id/stats/soc-history # SOC 历史
GET /api/v1/stats/database-size      # 数据库大小（字节）
GET /api/v1/cars/:id/stats/timeline # 状态时间线
GET /health                         # 健康检查
```


## 常见问题

### Q: 无法连接数据库？

1. 检查数据库地址和端口是否正确
2. 确认数据库用户有访问权限
3. 如果使用 Docker，检查网络配置

### Q: 高德地图显示错误？

1. 确认使用的是「Web端 (JS API)」类型的 Key
2. 检查 Key 是否正确配置
3. 如果出现 `USERKEY_PLAT_NOMATCH` 错误，说明 Key 类型不对

### Q: 数据不刷新？

数据来自 TeslaMate，刷新频率取决于 TeslaMate 的设置。CyberUI 每 30 秒自动刷新一次。

### Q: 可以修改 TeslaMate 数据吗？

CyberUI 不修改 TeslaMate 原始数据。偏好和背景保存在 `ui_settings`。首次保存充电设置时，CyberUI 在同一数据库创建自己的 `cyberui_charge_fences` 和 `cyberui_charge_costs` 表。仅浏览充电详情不会创建这两张表。

## 许可证

项目代码及自制的 Cybertruck 模型采用 [MIT 许可](./frontend/public/vehicle/VEHICLE-MIT.txt)，允许商用和再分发。其他社区模型采用 CC BY 4.0。手表网格和渲染图遵循对应的车模许可。复用时请保留[许可、署名与修改说明](./frontend/public/vehicle/CREDITS.txt)。

## 致谢

- [TeslaMate](https://github.com/adriankumpf/teslamate) - 优秀的 Tesla 数据记录工具
- [Gin](https://github.com/gin-gonic/gin) - Go Web 框架
- [React](https://react.dev/) - UI 框架
- [Tailwind CSS](https://tailwindcss.com/) - CSS 框架
- [ECharts](https://echarts.apache.org/) - 数据可视化库
