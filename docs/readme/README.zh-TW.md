<img src="../../packages/app/src/assets/logo.svg" width="56" height="56" align="right" alt="">

# PicForge

在同一個地方壓縮圖片、拆分 Android 動態相片、轉換 iOS 原況照片。在瀏覽器裡執行的開源工具箱，檔案始終留在你的裝置上。

[開啟 PicForge](https://picforge.de) · [English](../../README.md) · [简体中文](README.zh-CN.md) · **繁體中文** · [日本語](README.ja.md) · [한국어](README.ko.md)

![PicForge 的看板：十張處理完成的圖片及其節省比例，以及帶有批次設定的浮動工具列](../assets/readme/board-zh-TW.jpg)

*目前介面的實際截圖，處理的是生成的風景圖（不含個人照片）。圖中的檔案大小來自這些圖片的實際處理結果，不代表所有圖片的壓縮效果。*

## 一個收件匣

PicForge 只有一個畫面。拖放、貼上或選擇檔案，也可以用已安裝的應用程式開啟檔案，或把檔案分享給它。每個檔案在加入時會自動歸類，並執行其類型支援的操作；不需要在工具或分頁之間切換。

| 加入的內容 | PicForge 的處理 | 結果 |
| --- | --- | --- |
| **圖片**：JPEG、PNG、WebP、AVIF、HEIC、GIF/APNG、BMP、SVG（實際取決於瀏覽器的解碼支援） | 壓縮、轉換格式，可選擇縮放 | JPEG、WebP、PNG 或 AVIF；動畫僅限 WebP |
| **iOS 原況照片**：一個 HEIC/HEIF 加一個 MOV | 依 Apple 原況照片識別碼配對（檔案缺少識別碼時依檔名），轉成便於分享的格式 | JPEG + H.264 MP4（可選 AAC 音訊），或一張動態相片 |
| **Android 動態相片**：末尾附帶影片的 JPG | 拆分，不重新編碼 | 原始 JPG + MP4 |
| **一張 JPEG 加一個 MP4** | 合併，不重新編碼 | 一張動態相片 |

- **一個工具列管理整批檔案。** 浮動工具列只顯示已加入類型需要的設定：圖片的格式、品質、尺寸（百分比或最長邊）與檔案大小上限；原況照片的輸出目標、影片預設、影格率與聲音。修改設定只會重新處理對應類型，處理過程中看板上的內容不會跳動。
- **單項覆寫。** 可以為某張圖片單獨設定格式，或決定某張原況照片轉成什麼，之後隨時恢復為收件匣設定。之後修改批次設定，不會覆蓋這些單項設定。
- **暗房比較。** 開啟任一項目，用分割線比較原圖與結果，或切換到 100%，按住即可查看原圖。用方向鍵在項目之間切換。
- **相機資訊。** 預設移除 Exif。可選擇保留（不含位置）或全部保留，並可先查看相機記錄了什麼。
- **一切留在本機。** 結果保存在瀏覽器記憶體中，直到你下載單一檔案、打包下載 ZIP，或（在瀏覽器允許時）儲存到你選擇的資料夾。GIF/APNG 動畫可匯出為[動畫 WebP](../animation-pipeline.md)；選擇其他格式會提示設定錯誤，不會靜默匯出首格。

<details>
<summary>檢視比較畫面與空白狀態</summary>

**暗房比較**

![開啟的項目：原圖與結果之間的分割線、節省比例、這張圖片的格式及下載按鈕](../assets/readme/detail-zh-TW.jpg)

**深色主題下的空白狀態**

![深色主題下的空白狀態：拖放區域、支援的格式，以及帶有版本號與 Agent API 按鈕的頁尾](../assets/readme/empty-dark-zh-TW.jpg)

所有圖片均為生成的藝術圖；看板上的動態相片由其中一張圖片與一段生成的短片合成。截圖呈現真實處理結果，不作為相機相容性測試。見[圖片來源說明](../assets/readme/README.md)。

</details>

## AI Agent 與無頭 API

這個頁面同樣是給軟體使用的介面。兩個入口執行與介面相同的工作，都在頁面內使用相同的引擎；不上傳任何內容，也沒有 HTTP 端點。

- **無頭瀏覽器 API：`window.picforge`。** 腳本與驅動瀏覽器的 Agent 傳入 `File` 物件，取回 `Blob` 輸出。`operations` 描述可用的操作，`run()` 執行工作（支援進度與取消），`inspect()` 讀取相機記錄的資訊。

  ```js
  const { outputs } = await window.picforge.run({
    operation: { type: 'compress', settings: { outputFormat: 'webp', quality: 80 } },
    inputs: [file], // File objects, for example from an <input type="file">
  });
  // outputs: [{ role, name, blob, width?, height? }]
  ```

- **WebMCP：`document.modelContext`。** 在瀏覽器提供該介面時，PicForge 會註冊八個工具（`picforge_list`、`picforge_configure`、`picforge_set_item`、`picforge_wait`、`picforge_inspect`、`picforge_download`、`picforge_retry`、`picforge_remove`），讓瀏覽器原生的 Agent 操作收件匣。工具呼叫只能攜帶 JSON，不能攜帶檔案，因此這些工具作用於你已加入的項目。

收件匣為空時，頁尾的 **Agent API** 按鈕會開啟頁面內的指南：偵測瀏覽器是否提供這兩個入口，列出工具與操作，並附上可複製的範例。完整約定（操作、設定、結果、錯誤碼）見 [docs/headless-api.md](../headless-api.md)。

## 檔案如何處理

所有處理都在本機完成，不需帳號、上傳檔案、處理伺服器或 API 金鑰。PicForge 沒有遙測；瀏覽器只需下載應用程式和所需引擎。

| 路徑 | 處理過程 |
| --- | --- |
| 圖片 | Compat 通常在編碼 Worker 內以 `createImageBitmap` 和 OffscreenCanvas 解碼、縮放原始 Blob，再呼叫 `@jsquash/*` 編碼。SVG 或 Worker 無法解碼的檔案回退至主執行緒 Canvas。 |
| Android | 驗證內嵌 MP4 結構，再依位元組範圍拆出原始 JPG 與 MP4。 |
| iOS | 依 Apple 原況照片識別碼配對，否則依同名檔案分組。HEIC 在結果可校驗時由瀏覽器解碼（Safari），否則由 libheif 解碼；支援的色彩描述轉換為 sRGB 後由 MozJPEG 編碼。符合條件且保留來源時間戳的影片使用 WebCodecs；PCM 音訊交由 FFmpeg，影片不支援或失敗時也回退至 FFmpeg。固定 30 fps 使用 FFmpeg。 |

下載前，結果保存在瀏覽器記憶體中。**重新整理或關閉頁面會清除檔案與結果，請先下載。**

## 使用前須知

- **兩個檔案都帶 Apple 識別碼時會校驗識別碼**，沒有識別碼的檔案只依檔名配對。請保留原始檔：匯出用於分享，並非 HEIC 的 HDR、中繼資料及輔助影像封存。支援的 HEIC 色彩描述轉為 sRGB，僅含 LUT 的 RGB 描述會嵌入 JPEG。
- **支援程度依瀏覽器而異。** 圖片解碼和影片預覽受瀏覽器及編碼格式影響；擷取的影片即使無法預覽，仍可下載。大型檔案可能超出記憶體或大小限制。
- **離線使用前須先載入。** 應用程式可從快取執行，轉換引擎也必須先成功載入並快取；首次轉換可能需要網路連線。

介面支援英語、簡體中文、繁體中文、日語及韓語，並提供明暗主題。尚未手動選擇時，語言依瀏覽器設定，主題依系統設定。

## 本機執行

需要 **Node.js 22.13+ (22.x) / 24+** 和 **pnpm 11.8.x**。

固定版本的 HEIC 模組和 WASM 已作為[專案靜態資源](../heif-build.md)提供。日常開發及 CI 不需要 Emscripten，也不必另行編譯解碼器。

```sh
git clone https://github.com/DejavuMoe/PicForge.git
cd PicForge
pnpm install
pnpm dev
```

開啟 [127.0.0.1:5173](http://127.0.0.1:5173)。`pnpm build` 建置，`pnpm preview` 預覽。開發和建置命令會準備由專案自行託管的 `/wasm/` 編解碼資源；建置時也會產生 Service Worker 使用的資源清單。

## 技術與開發

| 部分 | 技術 |
| --- | --- |
| 介面 | React 19、TypeScript、Vite 8、原生 CSS、Hanken Grotesk Variable |
| 多語言 | i18next（五種語言） |
| 處理層 | `packages/core`：`createSession`（佇列、優先順序、重試、取消）與 `runJob`（一個 JSON 工作 → 輸出檔案） |
| 媒體處理 | Canvas、Web Workers、WebCodecs、WebAssembly、`@jsquash/*`、libheif、FFmpeg |
| 下載與離線 | JSZip、Service Worker |

`packages/app` 是收件匣介面，`packages/core` 是不依賴框架的處理層（工作、排程、動態相片／原況照片與動畫流程），`packages/worker` 負責圖片處理與 Worker，`packages/codecs` 提供編碼器轉接與參數定義。壓縮使用 **Compat** 引擎。

修改後請執行：

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm test:heif
pnpm test:build
pnpm build
```

開發與維護見[文件索引](../README.md)、[專案架構](../architecture.md)、[無頭 API](../headless-api.md)、[驗證指南](../validation.md)與[截圖來源](../assets/readme/README.md)。Playwright WebKit 通過不等於已驗證真實 Safari 或 iPhone。

歡迎回報問題與提交修補。請附上瀏覽器、重現步驟、檔案格式及相關設定。請勿在 Issue 或提交中加入私人相片，盡量使用非私人範例重現。

## 開源授權

應用程式碼採用 [MIT](../../LICENSE)。媒體元件使用各自的授權，包括 [GPL FFmpeg](../../packages/app/public/licenses/FFmpeg-GPL-2.0.txt) 和 [LGPL libheif](../../packages/app/public/licenses/libheif-LGPL-3.0.txt)。元件署名（含 MotionFlow）見 [NOTICE.txt](../../packages/app/public/licenses/NOTICE.txt)。

散布編解碼器二進位檔時，仍須履行相應的原始碼提供義務。應用程式的 MIT 授權不會取代這些元件的授權。
