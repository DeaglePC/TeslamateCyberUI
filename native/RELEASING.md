# 版本打包与签名

发布标签采用 `v主版本.次版本.修订号`，例如 `v2.0.0`。将标签推到合并后的主干提交会运行两条 GitHub Actions 工作流。

- [Publish Docker Images](../.github/workflows/docker-publish.yml) 向 Docker Hub 发布前后端的 amd64 和 arm64 镜像，更新版本号标签与 `latest`，并通过 GitHub OIDC 和 Cosign 对两个多架构清单的摘要签名和验签。
- [Build native apps](../.github/workflows/native-packages.yml) 编译 Android APK、带手表应用的 iOS 归档和兼容 Apple 芯片与 Intel 的 macOS 应用。标签构建的产物在 Actions 中保留 30 天。PR 只验证构建，不读取签名密钥。工作流不会上传到 TestFlight、App Store 或 Google Play。

## 仓库配置

在 **Settings → Secrets and variables → Actions** 中设置。下表中标为 Base64 的值是文件的单行 Base64 编码。只将其存入 Secrets。切勿写入仓库、PR 或日志。仅允许受信任的维护者创建、更新发布标签，配置密钥前请检查标签指向的代码。

| 用途 | Secrets | Variables |
| --- | --- | --- |
| Docker Hub | `DOCKERHUB_USERNAME`、`DOCKERHUB_TOKEN`（镜像写权限） | 无 |
| Android | `ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD` | 无 |
| iPhone、iPad 和 Apple Watch | `ASC_KEY_BASE64`（App Store Connect 团队 API 密钥 .p8）、`ASC_KEY_ID`、`ASC_ISSUER_ID` | `APPLE_TEAM_ID`、`IOS_BUNDLE_ID`（手机端标识） |
| macOS | `MACOS_P12_BASE64`（含私钥的 Developer ID Application 证书）、`MACOS_P12_PASSWORD` | 需要苹果公证时，额外设置 `MACOS_NOTARIZE=true` 并配置上面的 ASC 密钥 |

Android 使用长期保管的正式签名密钥。已发行的 APK 需要使用原来的签名密钥才能覆盖安装。这里生成 APK，不生成上架 Play 所用的 AAB。

iOS 使用 Xcode 自动签名。团队 API 密钥需能管理该应用的描述文件并使用云管理的 Apple Distribution 证书。手机和手表标识分别是 `IOS_BUNDLE_ID` 和该值加上 `.watchkitapp`。导出目标为 App Store Connect，生成的 IPA 用于上传分发。macOS 可选公证会将已签名的包发送给 Apple 并装订公证票据。

在 macOS 上可直接将文件送入 GitHub Secrets，例如在仓库根目录执行以下命令，并按实际文件位置调整路径。

```sh
base64 -i /path/to/release.jks | gh secret set ANDROID_KEYSTORE_BASE64
base64 -i /path/to/AuthKey.p8 | gh secret set ASC_KEY_BASE64
base64 -i /path/to/developer-id.p12 | gh secret set MACOS_P12_BASE64
```

其余值可通过网页录入，或使用 `gh secret set 名称` 交互输入。缺少整组密钥时，Android 和 iOS 输出带 `unsigned` 的 APK 和 XCArchive，不能直接安装。macOS 输出带 `adhoc` 的本地签名包。部分配置、签名失败或验签失败会使对应任务失败。

## 补签已有标签

配置完成后，在 Actions 里选择 **Build native apps** 的标签运行记录，或通过 GitHub CLI 指定现有标签发起新的构建。这样会分配新的构建号，并且不会再次发布 Docker 镜像。

```sh
gh workflow run native-packages.yml --ref v2.0.0
```

应用版本取自标签，末尾的修订号为零时省略该段，例如 `v2.0.0` 对应 `2.0`。CI 构建号使用本工作流运行序号加 3，预留此前的本机构建号。重试同一次运行时构建号保持不变。
