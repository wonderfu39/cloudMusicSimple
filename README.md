# CloudMusic Simple

在 Windows 和 Apple Silicon Mac 上本地运行的第三方网易云音乐播放器。浏览每日推荐、红心曲目和收藏歌单，搜索歌曲，管理播放队列，还能自定义背景图和桌面歌词。

界面渲染、接口调用和数据存储都在你自己的电脑上完成，播放由 [mpv](https://mpv.io/) 负责。

> 本项目仅用于个人学习与研究。

## 下载与安装

| 平台 | 安装包 | 要求 |
| --- | --- | --- |
| Windows | `CloudMusic Simple Setup.exe` | Windows 10 / 11，x64 |
| Apple Silicon Mac | `CloudMusic-Simple-<版本>-arm64.dmg` | macOS 15 或更高版本 |

安装包已经包含 mpv 播放器，**不需要另外下载**。Windows 安装过程可以自选安装目录；Mac 版把应用拖进「应用程序」即可。

首次启动时 Windows 可能弹出「已保护你的电脑」的提示，因为安装包没有购买代码签名证书。选「更多信息」→「仍要运行」即可。

## 快速上手

1. 启动应用，点右上角的头像按钮。
2. 点「网易云扫码授权」，用手机上的网易云音乐 App 扫二维码。
3. 扫码成功后左侧会出现「每日推荐」，点任意一首就开始播放。

Windows 会在本机保存登录状态。Mac 安装版默认每次启动重新扫码。需要自动登录时，在扫码成功后打开「账号与设置」中的「记住本次登录」。关闭开关会删除保存的凭证，当前会话仍可使用。

## 功能

### 浏览

- 左侧导航栏有 **每日推荐**、**发现歌单**、**我喜欢的音乐** 三个固定入口，下方是你收藏的歌单列表。
- **搜索**：顶栏搜索框支持歌曲、歌手和专辑，每个关键词的结果会缓存 10 分钟，可手动刷新。
- 歌单、每日推荐和红心曲目的详情会在当前标签页内保留十分钟，往返切换不会重复加载。

### 播放

- 点列表里的任意一首，**整份列表都会作为队列**并从这一首开始播放。
- 连续点选多首歌曲时，播放栏会立即显示最后点选的歌曲和加载状态。仍在等待发送的中间选择会被跳过。
- 三种播放模式：列表循环（默认）、随机、单曲循环，在播放栏右侧一键切换。
- 上一首、下一首、拖动进度条；播放栏可以直接红心。
- **播放队列**面板可以查看和切换队列里的任意一首，点击面板外部关闭。
- **播放音质**可切换标准、较高、极高、无损、Hi-Res、高清臻音、超清母带等档位（实际可用的档位取决于你的账号权限）。

### Mac 版听歌

- 从歌单或搜索结果进入详情页，返回时继续浏览原来的位置。关闭窗口后可从菜单栏重新打开，本次运行期间仍会记住最近浏览的页面。
- 点菜单栏图标打开迷你播放器，右键打开窗口菜单。也可从 Dock 图标菜单切歌。音量按钮只调整播放器音量。
- 在播放队列里拖动歌曲调整顺序，或选中后按 `Option` + `↑` / `↓`。「最近播放」保留最近 100 首，清空记录不会清空队列。
- 正常退出后，同一账号下次登录时会恢复队列和进度。点播放才开始出声。试听范围发生变化时会按当前账号权限重新取音源。
- 将鼠标移到进度条上预览时间和歌词。有逐字时间信息时，详情页随播放进度高亮歌词。全屏播放中，移开指针并闲置约 3.4 秒会收起控制栏，移动指针即可唤回。

### 桌面歌词

播放栏上的字幕按钮会在桌面上开出一个透明置顶的歌词窗：

- 歌词逐行高亮跟随播放进度；
- 可以显示或隐藏翻译；
- 拖动工具条边缘调整窗口大小；
- 锁定后鼠标移上去不再显示工具条；
- 位置和大小会被记住。

### 界面

- macOS 26 及以上的桌面版使用 AppKit 原生液态玻璃。歌曲和歌词可从播放栏下方滚过，队列、音质菜单、账号卡片等浮层也使用原生材质。原生材质不可用或系统开启「降低透明度」时，Mac 版改用实色背景。
- **自定义背景**：上传 PNG、JPEG、WebP 或 GIF（8 MB 以内），背景遮罩滑块可以调节明暗程度，文字颜色会根据背景自动在浅色和深色之间切换。
- **性能模式**：关掉毛玻璃、背景模糊和动态效果，老机器或显卡较弱时建议打开。
- 点播放栏左边的封面进入独立播放页。Mac 版的封面会沿直线放大，返回时沿原路径缩小。系统开启「减少动态效果」后会跳过位移和回弹。

查看 Mac 版的[播放队列](docs/macos-queue.jpg)和[歌曲详情](docs/macos-detail.jpg)截图。图中使用的是示例歌单。

### 快捷键

| 按键 | 作用 |
| --- | --- |
| `Esc` | 关闭当前面板，或从播放页返回 |
| `↑` `↓` `PageUp` `PageDown` `Home` `End` | 在列表里滚动 |
| `空格` | 播放或暂停，Mac 版也支持在详情页使用 |
| `Shift` + `空格` | 上一首，Mac 版也支持在详情页使用 |
| `⌘ F` | Mac 版聚焦搜索框 |
| `⌘ ↑` / `⌘ ↓` | Mac 版每次调高或调低 5% 播放器音量 |
| `⌘ Shift M` | Mac 版静音或恢复音量 |

在搜索框中输入文字或使用输入法选词时，空格保留原有的输入用途。

## 隐私

- 本地服务只监听 `127.0.0.1`，并校验请求来源。
- 除了向网易云接口和封面图片地址发起请求外，不向任何第三方发送数据。
- Mac 安装版只在你开启「记住本次登录」后，通过 Electron `safeStorage` 和系统钥匙串加密登录凭证，存入 `mac-login.dat`。钥匙串暂时不可用时可以稍后重试或清除记录。开发版不沿用这份登录。
- Mac 版的播放队列、播放进度和最近播放保存在 `listening.json`，不含音源链接。退出登录会删除登录凭证和这份播放记录。浏览位置仅在本次运行期间保存在内存中。
- 自定义背景图、设置和登录信息都存放在系统数据目录（Windows 为 `%LOCALAPPDATA%\CloudMusicSimple`，Mac 为 `~/Library/Application Support/CloudMusicSimple`）。

## 已知限制

- 需要网易云音乐账号。受版权或会员限制的曲目不可播放。
- 社区接口不是官方接口，可用性取决于网易云服务的变化。
- Mac 版通过系统「正在播放」提供歌曲信息和控制。封面不可用时会显示应用图标，系统也可能单独显示 mpv。
- Windows 安装包未签名。Mac 本地测试包使用临时签名，公开分发前需要 Developer ID 签名和 Apple 公证。

---

# 开发

## 从源码运行

需要 Node.js 22.18 或更高版本，以及一个网易云音乐账号。在项目目录执行：

```powershell
npm ci
npm run dev
```

然后打开 <http://127.0.0.1:5173/>，开发服务器和本地 API 共用这个地址。

`npm run dev:electron` 会启动 Vite 开发服务器（5173）和 Electron 窗口，渲染进程的 `/api` 请求会代理到主进程内的本地 API（5174），不会生成安装包。两者不要同时运行，会占用同一个 5173 端口。

播放需要 mpv：把 Windows 版 `mpv.exe` 及其同包文件放进 `.local/mpv/`，或让 `PATH` 能找到 `mpv`。

### 排查切歌延迟

在 Mac 终端运行 `CLOUDMUSIC_PLAYBACK_TIMINGS=1 npm run dev:electron`，依次点选列表中的歌曲。主进程输出的 `source-ms` 是解析音源的耗时，`mpv-ms` 是拿到音源后直到 mpv 发出 `file-loaded` 事件的耗时。两项都以毫秒为单位，默认不输出。要单独看界面响应，在主窗口开发者工具中执行 `performance.getEntriesByName('playback-ui-ms').at(-1)?.duration`，读取最近一次选择到下一次动画帧回调的间隔。这三项都不能直接当作听到声音的时间。

## 构建与打包

```powershell
npm run check          # Vue 与 TypeScript 类型检查
npm test               # 单元测试（node:test）
npm run build          # 构建前端到 dist/
npm run preview        # 用已构建的页面启动本地服务
npm run build:desktop  # 构建前端与 Electron 主进程到 dist-electron/
npm run package        # 生成 Windows 安装包 release/CloudMusic Simple Setup.exe
```

`npm run package` 需要 `.local/mpv/` 里放好 mpv（会打进安装包），并会下载 Electron 运行时与 NSIS 工具。

### 构建和分发 Mac 版

在 Apple Silicon Mac 上安装带 macOS 26 SDK 的 Xcode 或 Command Line Tools，执行 `npm ci`、`npm test` 和 `npm run package:mac`。脚本校验固定版本的 arm64 mpv，编译 AppKit 扩展，检查应用签名及磁盘映像。输出在 `release/mac/`，包含 DMG 和同名的 `.sha256` 文件。默认临时签名只供本机测试。

[macOS 构建工作流](.github/workflows/macos.yml)支持手动构建。勾选 `signed` 时使用 Developer ID 签名，并为应用和 DMG 办理公证。正式构建需配置以下 GitHub Actions Secrets，证书和密钥文件请勿放入仓库。

| Secret | 内容 |
| --- | --- |
| `MAC_CERTIFICATE_P12_BASE64` | 带私钥的 Developer ID Application 证书，以 Base64 编码的 P12 文件 |
| `MAC_CERTIFICATE_PASSWORD` | P12 导出密码 |
| `APPLE_TEAM_ID` | 开发团队 ID |
| `APPLE_API_KEY_BASE64` | 以 Base64 编码的 App Store Connect 团队 API 私钥 P8 文件 |
| `APPLE_API_KEY_ID` 和 `APPLE_API_ISSUER` | 该密钥的 ID 和签发者 ID |

Mac 版本号单独取自 `package.json` 的 `macVersion`。推送与它一致的 `mac-v<版本>` 标签会要求签名、公证和校验全部通过，然后创建 GitHub Release 草稿，由维护者确认发布。手动运行仅生成构建产物，不会发布或修改 Windows 安装包。

## 项目结构

```text
src/        Vue 3 界面、路由、Pinia 状态、页面缓存与样式
server/     只监听回环地址的本地 API：网易云社区接口适配、会话存储、mpv 控制、背景图存取
shared/     前后端共用的 TypeScript 契约
electron/   Electron 主进程：同源提供界面与 API，创建窗口
tests/      node:test 单元测试
public/     界面素材
assets/     应用图标
```

## 第三方项目与许可

本项目使用了以下开源项目。npm 依赖各自的许可文本随包保留在 `node_modules` 与发布包的 `app.asar` 中。

### 运行时依赖

| 项目 | 用途 | 许可证 |
| --- | --- | --- |
| [Vue 3](https://github.com/vuejs/core) | 界面框架 | MIT |
| [Vue Router](https://github.com/vuejs/router) | 路由 | MIT |
| [Pinia](https://github.com/vuejs/pinia) | 状态管理 | MIT |
| [lucide-vue-next](https://github.com/lucide-icons/lucide) | 图标 | ISC |
| [qrcode](https://github.com/soldair/node-qrcode) | 生成登录二维码 | MIT |
| [mpv](https://mpv.io/) | 音频播放（IPC 管道） | GPL-2.0-or-later |
| [Electron](https://github.com/electron/electron) | 桌面外壳（仅桌面版） | MIT |

### 构建与打包工具

| 项目 | 用途 | 许可证 |
| --- | --- | --- |
| [Vite](https://github.com/vitejs/vite)、[@vitejs/plugin-vue](https://github.com/vuejs/plugin-vue) | 构建 | MIT |
| [TypeScript](https://github.com/microsoft/TypeScript)、[vue-tsc](https://github.com/vuejs/language-tools) | 类型检查 | Apache-2.0、MIT |
| [vite-plugin-electron](https://github.com/electron-vite/vite-plugin-electron) | 构建 Electron 主进程 | MIT |
| [electron-builder](https://github.com/electron-userland/electron-builder) | 打包 Windows 安装版 | MIT |

## 许可证

[MIT](LICENSE)
