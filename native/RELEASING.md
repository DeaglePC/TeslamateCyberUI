# 版本打包与签名

发布标签采用 `v主版本.次版本.修订号`，例如 `v2.0.0`。将标签推到合并后的主干提交会运行两条 GitHub Actions 工作流。

- [Publish Docker Images](../.github/workflows/docker-publish.yml) 向 Docker Hub 发布前后端的 amd64 和 arm64 镜像，更新版本号标签与 `latest`，并通过 GitHub OIDC 和 Cosign 对两个多架构清单的摘要签名和验签。
- [Build native apps](../.github/workflows/native-packages.yml) 编译 Android、iOS、macOS 及 Windows x64 和 ARM64。全部打包和验证通过后，安装包会发布到对应标签的 [GitHub Release](https://github.com/DeaglePC/TeslamateCyberUI/releases)。Android 和 Apple 的签名要求保持不变，Windows 支持可选的 Authenticode 签名。PR 只验证构建，不读取签名密钥。已启用的 [TestFlight 上传](../.github/workflows/testflight.yml) 仍只等待 Android 和 Apple 打包完成。

## GitHub Releases

推送新版本标签时，发布任务从本次运行下载五个安装包，核对标签对应的提交，创建 Release 并生成更新说明。仅发布任务使用 GitHub 自动提供的 `GITHUB_TOKEN` 的 `contents: write` 权限。手动构建、补签和补传 TestFlight 都不会改动 Release。

Release 说明顶部会自动生成中英文安装表，按平台和设备列出安装方式。Windows x64、Windows ARM64、macOS 和 Android 的下载链接指向当前标签下实际上传的文件，文件名会随签名和公证状态变化。iPhone、iPad 和 Apple Watch 引导用户通过 TestFlight 安装。网页和 Docker 用户可以查看对应版本的部署指南。表格下方提供 `SHA256SUMS` 链接，随后保留 GitHub 生成的更新记录。

| 发布文件 | 用途 |
| --- | --- |
| `Watt-a-Drive.apk` | Android 签名安装包 |
| `Watt-a-Drive-macOS-notarized.zip` 或 `Watt-a-Drive-macOS-developer-id.zip` | 兼容 Apple 芯片和 Intel 的 macOS 通用应用，文件名标明公证状态 |
| `Watt-a-Drive.ipa` | 包含 Apple Watch 应用的 App Store 分发包。测试员通过 TestFlight 安装 |
| `Watt-a-Drive-Windows-x64-Setup.exe` 或 `Watt-a-Drive-Windows-x64-Setup-unsigned.exe` | Intel / AMD 64 位 Windows 安装器 |
| `Watt-a-Drive-Windows-arm64-Setup.exe` 或 `Watt-a-Drive-Windows-arm64-Setup-unsigned.exe` | Windows on Arm 安装器 |
| `SHA256SUMS` | 包含上述五个包的 SHA-256。在 PowerShell 运行 `Get-FileHash .\Watt-a-Drive-Windows-*.exe` 并核对对应行。下载全部包后也可用 `shasum -a 256 -c SHA256SUMS` 校验 |

Actions 保留原始产物 30 天，包括 iOS 调试符号。缺少 Android 或 Apple 签名包、缺少 Windows 任一架构、同一架构出现多个 Windows 安装器或两种架构签名状态不一致时，发布任务都会停止。若上传中断，可在同一次运行中重试失败的任务。重试时会补传缺失的文件，并逐个核对 GitHub 返回的 SHA-256。遇到同名文件内容不同的情况会停止，保留已发布的文件。

## 单独测试 Windows

在 **Build native apps** 选择分支并留空 `release_tag`。也可以在本地分支已推送后运行以下命令。

```sh
gh workflow run native-packages.yml --ref "$(git branch --show-current)"
```

两个作业分别在 `windows-2025` 和 `windows-11-arm` 上生成自带 .NET 10 的安装器。安装器内含经过微软签名校验的 WebView2 引导程序。工作流会静默安装、启动 WPF 程序，用 Playwright 连接已安装程序里的 WebView2，检查模拟认证、车况、缓存、页面跳转与移除连接，最后卸载。调试端口只在测试进程中启用。测试包版本为 `0.0.0`，下载位置在运行页的 `Watt-a-Drive-windows-x64-preview` 和 `Watt-a-Drive-windows-arm64-preview`。该入口不读取签名密钥，不会触发其他平台的构建或发布。

## 仓库配置

在 **Settings → Secrets and variables → Actions** 中设置。下表中标为 Base64 的值是文件的单行 Base64 编码。只将其存入 Secrets。切勿写入仓库、PR 或日志。仅允许受信任的维护者创建、更新发布标签，配置密钥前请检查标签指向的代码。

| 用途 | Secrets | Variables |
| --- | --- | --- |
| Docker Hub | `DOCKERHUB_USERNAME`、`DOCKERHUB_TOKEN`（镜像写权限） | 无 |
| Android | `ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD` | 无 |
| Windows 可选签名 | `WINDOWS_PFX_BASE64`（含私钥的代码签名证书）、`WINDOWS_PFX_PASSWORD` | 无 |
| iPhone、iPad 和 Apple Watch | `IOS_P12_BASE64`（含私钥的 Apple Distribution 证书）、`IOS_P12_PASSWORD`、`IOS_PROFILE_BASE64`、`WATCH_PROFILE_BASE64` | `APPLE_TEAM_ID`、`IOS_BUNDLE_ID`（手机端标识） |
| macOS | `MACOS_P12_BASE64`（含私钥的 Developer ID Application 证书）、`MACOS_P12_PASSWORD` | 无 |
| macOS 公证和 TestFlight 上传 | `ASC_KEY_BASE64`（App Store Connect 团队 API 密钥 .p8）、`ASC_KEY_ID`、`ASC_ISSUER_ID` | `MACOS_NOTARIZE=true`、`TESTFLIGHT_AUTO_UPLOAD=true`（独立开关） |

Android 使用长期保管的正式签名密钥。已发行的 APK 需要使用原来的签名密钥才能覆盖安装。这里生成 APK，不生成上架 Play 所用的 AAB。

Windows 只在推送版本标签时读取签名配置。两项都未配置时，安装器文件名带 `-unsigned`，发布说明会提示可能出现未知发布者警告。两项齐全时，打包脚本对主程序和安装器进行 SHA-256 签名，校验签名证书和时间戳。配置不完整、签名或验证失败都会停止构建。请使用受信任且允许在构建环境中使用的代码签名证书。

iOS 在导出 IPA 时使用 Apple Distribution 证书及两份 [App Store Connect 描述文件](https://developer.apple.com/help/account/provisioning-profiles/create-an-app-store-provisioning-profile/)。两份文件需要绑定同一张证书，分别对应 `IOS_BUNDLE_ID` 和 `IOS_BUNDLE_ID.watchkitapp`。更换证书时需重新生成这两份文件。到期前请同时检查证书和描述文件的有效期。IPA 供后续上传至 App Store Connect 使用。

macOS 使用 Developer ID Application 证书签名。开启公证后，Mac 打包任务会读取团队 API 密钥，向 Apple 发送已签名的包并装订公证票据。TestFlight 上传在独立的运行机上使用同一把密钥。iOS 签名步骤无需此密钥。无需向流水线授予苹果团队管理权限。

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

## 自动上传 TestFlight

将仓库变量 `TESTFLIGHT_AUTO_UPLOAD` 设置为 `true` 后，推送新的 `v主版本.次版本.修订号` 标签，Android 和 Apple 打包任务成功后就会自动上传 iOS 和手表共用的 IPA。关掉开关不会影响签名和 Mac 公证。PR 和手动补签不会触发自动上传。

上传前会核对签名、团队、两个应用标识、版本和构建号。工作流先在 App Store Connect 检查同一 App 的 iOS 版本和构建号，已存在的构建会跳过上传。上传后会等待 Apple 处理，并在运行摘要中给出 TestFlight 链接。若等待超时，先查看 Apple 后台的处理状态，再决定是否仅重试上传。

本流程不自动作出出口合规声明、不改测试组、不提交外测或 App Store 审核。测试员是否能收到更新取决于 Apple 的处理状态和现有分发设置。

### 补传已签名的包

在 **Upload to TestFlight** 中选择 `main`，填写已成功的 **Build native apps** 运行 ID、版本标签和本地核验过的 IPA 的 SHA-256。只接受本仓库正式标签或主干补签产生的有效构建。使用 CLI 时在下载的 IPA 所在目录执行以下命令，按实际构建调整运行 ID 和标签。

```sh
gh workflow run testflight.yml --repo DeaglePC/TeslamateCyberUI --ref main \
  -f run_id=50454576017 -f release_tag=v2.0.1 \
  -f ipa_sha256="$(shasum -a 256 Watt-a-Drive.ipa | awk '{print $1}')"
```

## 补签已有标签

旧标签会使用创建标签时的工作流。要使用主干上更新的签名脚本，请在 **Build native apps** 选择 `main` 并填写 `release_tag`，或在终端执行以下命令。流水线会核对标签属于主干历史，并确认前端和原生应用源码一致。应用源码变更时需发布新标签。补签会分配新的构建号，不会移动标签或重新发布 Docker 镜像。

```sh
gh workflow run native-packages.yml --ref main -f release_tag=v2.0.1
```

补签已有标签只处理 Android 和 Apple 客户端。这些客户端的应用版本取自标签，末尾的修订号为零时省略该段，例如 `v2.0.0` 对应 `2.0`。CI 构建号使用本工作流运行序号加 3，预留此前的本机构建号。重试同一次运行时构建号保持不变。Windows 安装器保留三段版本号，例如 `2.0.0`。
