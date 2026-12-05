<img src="../../packages/app/src/assets/logo.svg" width="56" height="56" align="right" alt="">

# PicForge

在同一个地方压缩图片、拆分 Android 动态照片、转换 iOS 实况照片。一个在浏览器里运行的开源工具箱，文件始终留在你的设备上。

[打开 PicForge](https://picforge.de) · [English](../../README.md) · **简体中文** · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

![PicForge 的看板：十张处理完成的图片及其节省比例，以及带有批量设置的悬浮工具条](../assets/readme/board-zh-CN.jpg)

*当前界面的实际截图，处理的是生成的风景图（不含个人照片）。图中大小来自这些图片的实际处理结果，不代表通用压缩表现。*

## 一个收件箱

PicForge 只有一个界面。拖入、粘贴或选择文件，也可以用已安装的应用打开文件，或把文件分享给它。每个文件在加入时自动归类，并执行其类型支持的操作；无需在工具或标签页之间切换。

| 添加的内容 | PicForge 的处理 | 结果 |
| --- | --- | --- |
| **图片**：JPEG、PNG、WebP、AVIF、HEIC、GIF/APNG、BMP、SVG（具体取决于浏览器的解码支持） | 压缩、转换格式，可选缩放 | JPEG、WebP、PNG 或 AVIF；动画仅限 WebP |
| **iOS 实况照片**：一个 HEIC/HEIF 加一个 MOV | 按 Apple 实况照片标识配对（文件缺少标识时按文件名），转成便于分享的格式 | JPEG + H.264 MP4（可选 AAC 音频），或一张动态照片 |
| **Android 动态照片**：末尾附带视频的 JPG | 拆分，不重新编码 | 原始 JPG + MP4 |
| **一张 JPEG 加一个 MP4** | 合并，不重新编码 | 一张动态照片 |

- **一个工具条管理整批文件。** 悬浮工具条只显示已添加类型需要的设置：图片的格式、质量、尺寸（百分比或最长边）和文件大小上限；实况照片的输出目标、视频预设、帧率和声音。修改设置只会重新处理对应类型，处理过程中看板上的内容不会跳动。
- **单项覆盖。** 可以为某张图片单独设置格式，或决定某张实况照片转成什么，之后随时恢复为收件箱设置。之后修改批量设置，不会覆盖这些单项设置。
- **暗房对比。** 打开任意项目，用分割线对比原图与结果，或切换到 100%，按住即可查看原图。用方向键在项目之间切换。
- **相机信息。** 默认移除 Exif。可选择保留（不含位置）或全部保留，并可先查看相机记录了什么。
- **一切留在本地。** 结果保存在浏览器内存中，直到你下载单个文件、打包下载 ZIP，或（在浏览器允许时）保存到你选择的文件夹。GIF/APNG 动画可导出为[动画 WebP](../animation-pipeline.md)；选择其他格式会提示设置错误，不会静默导出首帧。

<details>
<summary>查看对比视图与空状态</summary>

**暗房对比**

![打开的项目：原图与结果之间的分割线、节省比例、这张图片的格式及下载按钮](../assets/readme/detail-zh-CN.jpg)

**深色主题下的空状态**

![深色主题下的空状态：拖放区域、支持的格式，以及带有版本号和 Agent API 按钮的页脚](../assets/readme/empty-dark-zh-CN.jpg)

所有图片均为生成的艺术图；看板上的动态照片由其中一张图片和一段生成的短片合成。截图展示真实处理结果，不作为相机兼容性测试。见[图片来源说明](../assets/readme/README.md)。

</details>

## AI Agent 与无头 API

这个页面同样是面向软件的接口。两个入口执行与界面相同的任务，都在页面内使用相同的引擎；不上传任何内容，也没有 HTTP 端点。

- **无头浏览器 API：`window.picforge`。** 脚本和驱动浏览器的 Agent 传入 `File` 对象，取回 `Blob` 输出。`operations` 描述可用操作，`run()` 执行任务（支持进度和取消），`inspect()` 读取相机记录的信息。

  ```js
  const { outputs } = await window.picforge.run({
    operation: { type: 'compress', settings: { outputFormat: 'webp', quality: 80 } },
    inputs: [file], // File objects, for example from an <input type="file">
  });
  // outputs: [{ role, name, blob, width?, height? }]
  ```

- **WebMCP：`document.modelContext`。** 在浏览器提供该接口时，PicForge 会注册八个工具（`picforge_list`、`picforge_configure`、`picforge_set_item`、`picforge_wait`、`picforge_inspect`、`picforge_download`、`picforge_retry`、`picforge_remove`），让浏览器原生 Agent 操作收件箱。工具调用只能携带 JSON，不能携带文件，因此这些工具作用于你已添加的项目。

收件箱为空时，页脚的 **Agent API** 按钮会打开页面内的指南：检测浏览器中是否提供这两个入口，列出工具和操作，并提供可复制的示例。完整约定（操作、设置、结果、错误码）见 [docs/headless-api.md](../headless-api.md)。

## 文件如何处理

所有处理都在本地完成，无需账号、上传文件、处理服务器或 API 密钥。PicForge 没有遥测；浏览器只需下载应用和所需引擎。

| 路径 | 处理过程 |
| --- | --- |
| 图片 | Compat 通常在编码 Worker 内用 `createImageBitmap` 和 OffscreenCanvas 解码、缩放原始 Blob，再调用 `@jsquash/*` 编码。SVG 或 Worker 无法解码的文件回退到主线程 Canvas。 |
| Android | 验证内嵌 MP4 结构，再按字节范围拆出原始 JPG 和 MP4。 |
| iOS | 按 Apple 实况照片标识配对，否则按同名文件分组。HEIC 在结果可校验时由浏览器解码（Safari），否则由 libheif 解码；支持的颜色配置转换到 sRGB 后由 MozJPEG 编码。符合条件且保留源时间戳的视频使用 WebCodecs；PCM 音频交由 FFmpeg，视频不支持或失败时也回退到 FFmpeg。固定 30 fps 使用 FFmpeg。 |

下载前，结果保存在浏览器内存中。**刷新或关闭页面会清除文件和结果，请先下载。**

## 使用前了解

- **两个文件都带 Apple 标识时会校验标识**，没有标识的文件只按文件名配对。请保留原片：导出用于分享，不是 HEIC 的 HDR、元数据和辅助图像归档。支持的 HEIC 颜色配置转为 sRGB，仅含 LUT 的 RGB 配置会嵌入 JPEG。
- **支持情况取决于浏览器。** 图片解码和视频预览受浏览器及编码格式影响；提取的视频即使不能预览，仍可下载。大文件可能触及内存或大小限制。
- **离线使用需要先加载。** 应用可从缓存运行，转换引擎也必须先成功加载并缓存；首次转换可能需要联网。

界面支持英语、简体中文、繁体中文、日语和韩语，并提供明暗主题。未手动选择时，语言跟随浏览器，主题跟随系统。

## 本地运行

需要 **Node.js 22.13+ (22.x) / 24+** 和 **pnpm 11.8.x**。

固定版本的 HEIC 模块和 WASM 已作为[项目静态资源](../heif-build.md)提供。日常开发和 CI 不需要 Emscripten，也不需要单独编译解码器。

```sh
git clone https://github.com/DejavuMoe/PicForge.git
cd PicForge
pnpm install
pnpm dev
```

打开 [127.0.0.1:5173](http://127.0.0.1:5173)。`pnpm build` 构建，`pnpm preview` 预览。开发和构建命令会准备由项目自身托管的 `/wasm/` 编解码资源；构建时还会生成 Service Worker 使用的资源清单。

## 技术栈与开发

| 部分 | 技术 |
| --- | --- |
| 界面 | React 19、TypeScript、Vite 8、原生 CSS、Hanken Grotesk Variable |
| 多语言 | i18next（五种语言） |
| 处理层 | `packages/core`：`createSession`（队列、优先级、重试、取消）和 `runJob`（一个 JSON 任务 → 输出文件） |
| 媒体处理 | Canvas、Web Workers、WebCodecs、WebAssembly、`@jsquash/*`、libheif、FFmpeg |
| 下载与离线 | JSZip、Service Worker |

`packages/app` 是收件箱界面，`packages/core` 是不依赖框架的处理层（任务、调度、动态照片/实况照片与动画流水线），`packages/worker` 负责图片处理与 Worker，`packages/codecs` 提供编码器适配和参数定义。压缩使用 **Compat** 引擎。

修改后运行：

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm test:heif
pnpm test:build
pnpm build
```

开发与维护见[文档索引](../README.md)、[项目架构](../architecture.md)、[无头 API](../headless-api.md)、[验证指南](../validation.md)和[截图来源](../assets/readme/README.md)。Playwright WebKit 通过不等于已验证真实 Safari 或 iPhone。

欢迎提交问题和补丁。反馈时请附上浏览器、复现步骤、文件格式和相关设置。请勿在 Issue 或提交中放入私人照片，尽量使用非私人样本复现。

## 开源许可

应用代码采用 [MIT](../../LICENSE)。媒体组件使用各自的许可，包括 [GPL FFmpeg](../../packages/app/public/licenses/FFmpeg-GPL-2.0.txt) 和 [LGPL libheif](../../packages/app/public/licenses/libheif-LGPL-3.0.txt)。组件署名（含 MotionFlow）见 [NOTICE.txt](../../packages/app/public/licenses/NOTICE.txt)。

分发编解码器二进制时，还需履行相应的源码提供义务。应用的 MIT 许可不会替代这些组件的许可。
