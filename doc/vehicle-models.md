# 车模来源和转盘交互

车况页、车辆详情、静态预览和手表使用同一默认姿态，车头朝左，水平角度 37°。相机保持 9° 俯角和固定正交投影。水平拖动只改变整车与接地阴影所在组的绕竖轴转角，竖向位移不参与计算。车头正对屏幕时，车身投影自然变窄。

松手、按左右键或转动表冠后，停留 5 秒会沿较短方向回到默认角度。按住车模不会触发复位，中途再次拖动可以打断动画。按 Home 或点「复位」可立即返回。启用减少动态效果后，5 秒等待仍保留，复位时直接切换到默认角度。

加载新车型时，[取景代码](../frontend/src/vehicle/orbit.ts) 会用所有顶点算出旋转一周所需的空间。只有切换车模或画布宽高比变化时才重新取景。静态图使用同一取景比例。Apple Watch 的表冠直接控制整车节点。

## 车型选择

标准构建使用项目内的社区车模和自制 Cybertruck。个人构建可选择本机单独提供的 Tesla App 资源。两个版本共用 TeslaMate 的车型和车漆识别逻辑。车模只示意车系，不保证还原具体配置、轮毂和生产批次。

| 车型 | 标准构建采用的社区资源 | 个人构建采用的外形 |
| --- | --- | --- |
| Model S | [3D Hawk 的 Plaid，经 ModelYMate 整理](https://github.com/Franky-01/ModelYMate/blob/b87b8ac4a439b523eb4ce1c52643c63ce66d0233/public/assets/vehicles/models-2021/ATTRIBUTION.txt)，替换原来的设计练习版 | 2021 年改款，车门和尾部轮廓更清楚 |
| Model X | [jokergamer](https://sketchfab.com/3d-models/tesla-model-x-obj-e35b1b898dc54d87af212944bdac51f8)，重新处理玻璃、黑色窗框和曲面反射 | 2021 年改款，前脸和车窗接缝更完整 |
| 原款 Model Y | [tonielpro520 的 2021 Model Y，经 ModelYMate 整理](https://github.com/Franky-01/ModelYMate/blob/b87b8ac4a439b523eb4ce1c52643c63ce66d0233/public/assets/vehicles/modely-2021/ATTRIBUTION.txt)，拆分前后灯罩和车窗 | 2020 至 2024 年款，侧面反光更均匀 |
| 焕新 Model Y、Y L | [ItaStudio](https://github.com/simonsmh/ItaStudio/blob/9ab5efad81a8c75309cd17be9628fe8839f3b3d7/public/credits.md) 基于 763468712 原作制作的两种近似改型，另调整前舱和侧面的反射 | 分别使用 2025 年款和长轴车身，保留各自的车顶线和灯带 |
| Semi | [Oleksii Rozumnyi](https://sketchfab.com/3d-models/tesla-semi-39ffc7c746184e0c9ebd5bbcd0b405dd)，收窄原模型的后轴整流罩 | 保留底盘和后视镜，按原车后轴定位点补齐后轮 |

原款与焕新 Model 3、Roadster 沿用已有的车模。Cybertruck 保留原来的外形和货箱盖，侧板开窗，并添加五座内饰。社区版 Semi 新增中央驾驶座和双屏。社区资源的作者、来源、修改记录和许可见[随包说明](../frontend/public/vehicle/CREDITS.txt)。各车按来源文件署名，第三方商标、外观设计和上游权属需自行核实。

另查到 [joyemeng 的 2025 Model Y](https://sketchfab.com/3d-models/tesla-model-y-2025-a66f7673a09d4fcb84d37111433f05a9)，页面标注 CC BY 4.0，官方下载要求登录。此次没有取得源文件，未用于渲染。BloxBloger 的 [2025 Model Y](https://sketchfab.com/3d-models/2025-tesla-model-y-619601e7800d418da5922c4fa7833f74) 标注 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)，未纳入两套构建。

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
