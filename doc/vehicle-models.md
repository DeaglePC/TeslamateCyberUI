# 车模来源和转盘交互

车况页、车辆详情、静态预览和手表默认车头朝左，水平角度 41°。网页和嵌入应用使用固定透视相机，俯角为 4.5°。近处的车轮略大，车头正对屏幕时，车身投影自然变窄。水平拖动只让整车与接地阴影绕竖轴旋转，竖向位移不参与计算。Apple Watch 使用简化网格，保留 9° 俯角和正交投影。

松手、按左右键或转动表冠后，停留 5 秒会沿较短方向回到默认角度。按住车模不会触发复位，中途再次拖动可以打断动画。按 Home 或点「复位」可立即返回。启用减少动态效果后，5 秒等待仍保留，复位时直接切换到默认角度。

加载新车型时，[取景代码](../frontend/src/vehicle/orbit.ts) 会按所有顶点的旋转轨迹计算一整圈所需的视野。实时画布与静态图共用同一取景比例，窗口大小变化时只调整画布分辨率。Apple Watch 的表冠直接控制整车节点。

## 灯光与车漆

取景、轮毂和漆面亮带参考 Tesla 中国的 [Model 3](https://www.tesla.cn/model3/design) 和 [Model Y](https://www.tesla.cn/modely/design) 选配图。深色背景下的前灯和地面参考[驻车画面](https://pbs.twimg.com/media/HF0DWSeasAEh9q_.jpg)。角度和配色由项目自行校准。应用在本地生成环境光和地面倒影，无需下载官网图片。

[渲染器](../frontend/src/vehicle/studio.ts) 使用每种漆面的金属度和粗糙度，保留清漆反光，裸露不锈钢除外。部分社区车模在减面后会出现不规则亮斑，加载时会[修正车门和前杠的表面法线](../frontend/src/vehicle/surfaces.ts)。

焕新 Model 3 单独区分前挡、天幕、灯罩和座椅，并添加[五片式轮毂盖](../frontend/src/vehicle/covers.ts)。标准版焕新 Model Y 保留 2025 款社区模型自带的多辐轮圈，按中国选配图省略前盖车标。日行灯、下方前灯和各处车窗在导入时就分配了独立材质。Model Y L 在[加载时拆分灯组](../frontend/src/vehicle/details.ts)。个人构建载入本机车模时使用文件内的[轮毂和轮胎贴图](../frontend/src/vehicle/wheels.ts)。

修改灯光、车漆、取景或车模后，在 `frontend` 下运行 `CHROME_CHANNEL=chrome node scripts/vehicle-posters.mjs`，更新 10 款车的静态图和缓存版本。已有本机资源时，另运行 `CHROME_CHANNEL=chrome node scripts/vehicle-posters.mjs --personal`，更新本地六款车型。两者均使用同一渲染器，每款车型包含 28 种车漆。

## 车型选择

标准构建使用项目内的社区车模和自制 Cybertruck。个人构建可选择本机单独提供的 Tesla App 资源。两个版本共用 TeslaMate 的车型和车漆识别逻辑。车模只示意车系，不保证还原具体配置、轮毂和生产批次。

| 车型 | 标准构建采用的社区资源 | 个人构建采用的外形 |
| --- | --- | --- |
| Model S | [3D Hawk 的 Plaid，经 ModelYMate 整理](https://github.com/Franky-01/ModelYMate/blob/b87b8ac4a439b523eb4ce1c52643c63ce66d0233/public/assets/vehicles/models-2021/ATTRIBUTION.txt)，替换原来的设计练习版 | 2021 年改款，车门和尾部轮廓更清楚 |
| Model X | [jokergamer](https://sketchfab.com/3d-models/tesla-model-x-obj-e35b1b898dc54d87af212944bdac51f8)，重新处理玻璃、黑色窗框和曲面反射 | 2021 年改款，前脸和车窗接缝更完整 |
| 原款 Model Y | [tonielpro520 的 2021 Model Y，经 ModelYMate 整理](https://github.com/Franky-01/ModelYMate/blob/b87b8ac4a439b523eb4ce1c52643c63ce66d0233/public/assets/vehicles/modely-2021/ATTRIBUTION.txt)，拆分前后灯罩和车窗 | 2020 至 2024 年款，侧面反光更均匀 |
| 焕新 Model Y | [joyemeng 的 Tesla Model Y 2025](https://sketchfab.com/3d-models/tesla-model-y-2025-a66f7673a09d4fcb84d37111433f05a9)，采用 [Model Y Anatomy Studio 的改编版](https://vision-less.com/model-y?lang=en)，保留原有前杠和分体式前灯 | 2025 年款 |
| Model Y L | [ItaStudio](https://github.com/simonsmh/ItaStudio/blob/9ab5efad81a8c75309cd17be9628fe8839f3b3d7/public/credits.md) 基于 763468712 原作制作的长轴改型，另调整前舱和侧面的反射 | 长轴车身，保留独立的车顶线和灯带 |
| Semi | [Oleksii Rozumnyi](https://sketchfab.com/3d-models/tesla-semi-39ffc7c746184e0c9ebd5bbcd0b405dd)，收窄原模型的后轴整流罩 | 保留底盘和后视镜，按原车后轴定位点补齐后轮 |

原款与焕新 Model 3、Roadster 沿用已有的车模。Cybertruck 保留原来的外形和货箱盖，侧板开窗，并添加五座内饰。社区版 Semi 新增中央驾驶座和双屏。社区资源的作者、来源、修改记录和许可见[随包说明](../frontend/public/vehicle/CREDITS.txt)。各车按来源文件署名，第三方商标、外观设计和上游权属需自行核实。

## 重建标准版焕新 Model Y

标准版已包含压缩好的模型，运行和构建都无需连接模型网站。需要重新导入时，先保存 [Model Y Anatomy Studio 的 GLB](https://vision-less.com/models/model-y-juniper-long-range-awd.glb)。在 `frontend` 下执行以下命令。[导入脚本](../frontend/scripts/vehicles/juniper.mjs) 会校验输入文件的 SHA-256，防止把原有的材质分组套到其他版本。输出保留所有车漆面、日行灯和下方前灯的轮廓，共 319,754 个三角面。

```sh
node scripts/vehicles/juniper.mjs /path/to/model-y-juniper-long-range-awd.glb
```

将脚本输出的 12 位版本号写入 [catalog.json](../frontend/src/vehicle/catalog.json) 的 `juniper.revision`，再生成配套的预览图和手表网格。

```sh
CHROME_CHANNEL=chrome node scripts/vehicle-posters.mjs juniper
node scripts/watch-mesh.mjs juniper
```

## 玻璃和内饰

[车窗材质](../frontend/src/vehicle/cabin.ts)按前挡、侧窗、后窗和天幕分别设定透光程度。外层玻璃在内饰之后绘制，以减少深色遮挡。车内的灰色是展示用配色，车身颜色仍由 TeslaMate 决定。手表保留简化的座椅和玻璃，省略贴图和遮挡的内层表面。

本地版用到的部分车型原本就包含较完整的内饰。以当前构建为例，初始静态姿态下焕新 Model Y 约有 30 万个三角面，Y L 约有 38 万个，焕新 Model 3 约有 18 万个。统计只包含场景树中实际加载的网格，不含平面阴影。三角面数量不能单独代表精度。检查玻璃时，应同时看车窗边沿、头枕轮廓、驾驶台明暗和前后排遮挡。

## 本机资源

本地导入器适配 [HelloClyde/tesla-media-center 记录的 Tesla Android 4.61.0 导出格式](https://github.com/HelloClyde/tesla-media-center/blob/9d7cb51cf5ddf3e02fa8d6e1c129168d11af4aae/assets/tesla-official-model/README.md)。[提取工具](https://github.com/koenhendriks/tesla-model-extractor) 的代码许可不覆盖 Tesla 的模型、贴图和动画。本机预览所用文件来自上述仓库的同一提交，未核实商业使用或再分发许可。个人包只用于本地预览。公开发布请使用标准构建并按实际用途复核许可。

在 `frontend` 执行 `npm ci` 后，普通的 `npm run dev`、`npm run build`、`npm run build:native` 和 Docker 构建始终读取标准车模。只有单独准备个人版时，才需要在一个目录内放入有权使用的六个自包含 GLB 文件。导入时会清理投影平面、隐藏配置和动画，处理车轮、灯光与玻璃，并生成对应的 28 种车漆预览。

| 车身标识 | 文件名 |
| --- | --- |
| models | `tesla-model-s-2021-plus.glb` |
| modelx | `tesla-model-x-2021-plus.glb` |
| modely | `tesla-model-y-2020-2024.glb` |
| juniper | `tesla-model-y-2025-plus.glb` |
| modelyl | `tesla-model-y-long.glb` |
| semi | `tesla-semi.glb` |

已有 `.local-vehicles` 时可以跳过导入。下例使用已安装的 Chrome。已安装 Playwright Chromium 时可以省略 `CHROME_CHANNEL=chrome`。

```sh
CHROME_CHANNEL=chrome npm run vehicles:personal -- "/path/to/local-glbs"
npm run dev:personal
```

- `npm run build:personal` 生成 `build/personal`，支持本地 Web 和 PWA。
- `npm run build:native:personal` 生成原生端嵌入的 `build/native`，另在 `build/personal-apple/native/apple/CyberUI.xcodeproj` 生成配套工程，含本机版手表网格。此目录是构建产物，重建前请把源码修改留在仓库的 `native/apple`。
- macOS 和 Android 的打包脚本会读取最近一次原生构建。切回标准版时，先执行 `npm run build:native` 再打包。步骤见[客户端说明](../native/README.md)。
- `CHROME_CHANNEL=chrome npm run test:e2e` 检查 `dist`。设置 `CYBERUI_TEST_PERSONAL=1` 可改为检查 `build/personal`。两项测试均需先构建相应版本。
- `.local-vehicles`、Web 和原生构建目录均排除在 Git 与 Docker 构建上下文之外。运行中的车况页只读取本地车模，切车时不会向模型站点发送 VIN 或车主信息。
