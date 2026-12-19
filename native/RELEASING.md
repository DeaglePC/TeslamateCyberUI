# 版本打包与签名

发布标签采用 `v主版本.次版本.修订号`，例如 `v2.0.0`。将标签推到合并后的主干提交会运行两条 GitHub Actions 工作流。

- [Publish Docker Images](../.github/workflows/docker-publish.yml) 向 Docker Hub 发布前后端的 amd64 和 arm64 镜像，更新版本号标签与 `latest`，并通过 GitHub OIDC 和 Cosign 对两个多架构清单的摘要签名和验签。
- [Build native apps](../.github/workflows/native-packages.yml) 编译 Android APK、带手表应用的 iOS 包和兼容 Apple 芯片与 Intel 的 macOS 应用。标签构建的产物在 Actions 中保留 30 天。PR 只验证构建，不读取签名密钥。工作流不会上传到 TestFlight、App Store 或 Google Play。

## 仓库配置

在 **Settings → Secrets and variables → Actions** 中设置。下表中标为 Base64 的值是文件的单行 Base64 编码。只将其存入 Secrets。切勿写入仓库、PR 或日志。仅允许受信任的维护者创建、更新发布标签，配置密钥前请检查标签指向的代码。

| 用途 | Secrets | Variables |
| --- | --- | --- |
| Docker Hub | `DOCKERHUB_USERNAME`、`DOCKERHUB_TOKEN`（镜像写权限） | 无 |
| Android | `ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD` | 无 |
| iPhone、iPad 和 Apple Watch | `IOS_P12_BASE64`（含私钥的 Apple Distribution 证书）、`IOS_P12_PASSWORD`、`IOS_PROFILE_BASE64`、`WATCH_PROFILE_BASE64` | `APPLE_TEAM_ID`、`IOS_BUNDLE_ID`（手机端标识） |
| macOS | `MACOS_P12_BASE64`（含私钥的 Developer ID Application 证书）、`MACOS_P12_PASSWORD` | 无 |
| macOS 公证 | `ASC_KEY_BASE64`（App Store Connect 团队 API 密钥 .p8）、`ASC_KEY_ID`、`ASC_ISSUER_ID` | `MACOS_NOTARIZE=true` |

Android 使用长期保管的正式签名密钥。已发行的 APK 需要使用原来的签名密钥才能覆盖安装。这里生成 APK，不生成上架 Play 所用的 AAB。

iOS 在导出 IPA 时使用 Apple Distribution 证书及两份 [App Store Connect 描述文件](https://developer.apple.com/help/account/provisioning-profiles/create-an-app-store-provisioning-profile/)。两份文件需要绑定同一张证书，分别对应 `IOS_BUNDLE_ID` 和 `IOS_BUNDLE_ID.watchkitapp`。更换证书时需重新生成这两份文件。到期前请同时检查证书和描述文件的有效期。IPA 供后续上传至 App Store Connect 使用。

macOS 使用 Developer ID Application 证书签名。开启公证后，只有 Mac 打包任务会读取团队 API 密钥，向 Apple 发送已签名的包并装订公证票据。无需向流水线授予苹果团队管理权限。

两种 Apple 证书均需以包含私钥的 P12 格式导出，并可由 macOS 的 `security import` 导入。运行时，脚本将签名身份导入临时钥匙串，结束后恢复原有搜索列表并清理临时文件。

在 macOS 上可直接将文件送入 GitHub Secrets，例如在仓库根目录执行以下命令，并按实际文件位置调整路径。

```sh
base64 -i /path/to/release.jks | gh secret set ANDROID_KEYSTORE_BASE64
base64 -i /path/to/apple-distribution.p12 | gh secret set IOS_P12_BASE64
base64 -i /path/to/ios.mobileprovision | gh secret set IOS_PROFILE_BASE64
base64 -i /path/to/watch.mobileprovision | gh secret set WATCH_PROFILE_BASE64
base64 -i /path/to/AuthKey.p8 | gh secret set ASC_KEY_BASE64
base64 -i /path/to/developer-id.p12 | gh secret set MACOS_P12_BASE64
```

其余值可通过网页录入，或使用 `gh secret set 名称` 交互输入。缺少整组密钥时，Android 和 iOS 输出带 `unsigned` 的 APK 和 XCArchive，不能直接安装。macOS 输出带 `adhoc` 的本地签名包。部分配置、签名失败或验签失败会使对应任务失败。

## 补签已有标签

旧标签会使用创建标签时的工作流。要使用主干上更新的签名脚本，请在 **Build native apps** 选择 `main` 并填写 `release_tag`，或在终端执行以下命令。流水线会核对标签属于主干历史，并确认前端和原生应用源码一致。应用源码变更时需发布新标签。补签会分配新的构建号，不会移动标签或重新发布 Docker 镜像。

```sh
gh workflow run native-packages.yml --ref main -f release_tag=v2.0.1
```

应用版本取自标签，末尾的修订号为零时省略该段，例如 `v2.0.0` 对应 `2.0`。CI 构建号使用本工作流运行序号加 3，预留此前的本机构建号。重试同一次运行时构建号保持不变。
