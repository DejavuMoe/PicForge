<img src="../../packages/app/src/assets/logo.svg" width="56" height="56" align="right" alt="">

# PicForge

画像の圧縮、Android Motion Photo の分離、iOS Live Photos の変換を、ひとつの画面で。ブラウザーで動き、ファイルを端末の外に送らずに使える、オープンソースの画像ツールです。

[PicForge を開く](https://picforge.de) · [English](../../README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · **日本語** · [한국어](README.ko.md)

![PicForge のボード：処理済みの 10 枚の画像と削減率、バッチ設定を持つフローティングドック](../assets/readme/board-ja.jpg)

*現在の画面で、生成した風景画像（個人の写真は使っていません）を処理したものです。表示サイズはこれらの画像の実際の結果であり、一般的な圧縮性能を示す数値ではありません。*

## ひとつの受信箱

PicForge の画面はひとつだけです。ファイルをドロップ、貼り付け、選択するほか、インストールしたアプリで開いたり、共有したりできます。追加されたファイルはその場で種類が判別され、その種類に合った処理が実行されます。ツールやタブを選ぶ必要はありません。

| 追加するもの | PicForge の処理 | 結果 |
| --- | --- | --- |
| **画像**：JPEG、PNG、WebP、AVIF、HEIC、GIF/APNG、BMP、SVG（ブラウザーのデコード対応による） | 圧縮、形式変換、必要に応じてリサイズ | JPEG、WebP、PNG、AVIF（アニメーションは WebP のみ） |
| **iOS Live Photos**：HEIC/HEIF と MOV | Apple の Live Photo 識別子（なければファイル名）でペアにし、共有しやすい形式へ変換 | JPEG + H.264 MP4（AAC 音声は任意）、または Motion Photo 1 枚 |
| **Android Motion Photo**：末尾に動画を含む JPG | 再エンコードせずに分離 | 元の JPG + MP4 |
| **JPEG と MP4 のペア** | 再エンコードせずに結合 | Motion Photo 1 枚 |

- **バッチ全体をひとつのドックで。** フローティングドックには、追加した種類に必要な設定だけが表示されます。画像は形式、品質、サイズ（割合または長辺）、ファイルサイズの上限、Live Photo は出力先、動画プリセット、フレームレート、音声です。設定を変えると、該当する種類だけが再処理され、処理中にボードの表示が動くことはありません。
- **項目ごとの上書き。** 1 枚だけ別の形式にしたり、1 つの Live Photo の変換先を選んだりでき、いつでも受信箱の設定に戻せます。あとからバッチ設定を変えても、上書きは変わりません。
- **暗室の比較。** 項目を開くと、分割線で元画像と結果を比べられます。100% に切り替えて押し続けると元画像を確認できます。矢印キーで項目を切り替えられます。
- **カメラ情報。** Exif は既定で削除されます。位置情報を除いて残すか、すべて残すかを選べ、カメラが記録した内容を先に確認できます。
- **すべて端末内で。** 結果は、1 ファイルのダウンロード、ZIP での一括ダウンロード、または（ブラウザーが対応していれば）選んだフォルダーへの保存まで、ブラウザーのメモリーに保持されます。GIF/APNG は[アニメーション WebP](../animation-pipeline.md)として書き出せます。ほかの形式を選ぶと、先頭フレームだけを黙って書き出すことはせず、設定エラーになります。

<details>
<summary>比較表示と空の画面を見る</summary>

**暗室の比較**

![開いた項目：元画像と結果の間の分割線、削減率、この画像の形式、ダウンロード](../assets/readme/detail-ja.jpg)

**ダークテーマの空の画面**

![ダークテーマの空の画面：ドロップ領域、対応形式、バージョンと Agent API ボタンのあるフッター](../assets/readme/empty-dark-ja.jpg)

画像はすべて生成したアート作品です。ボードの Motion Photo は、そのうちの 1 枚と生成した短い動画から作成しました。実際の処理結果であり、カメラ互換性のテストではありません。[画像の出典](../assets/readme/README.md)。

</details>

## AI エージェントとヘッドレス API

このページはソフトウェア向けの入り口でもあります。どちらも画面と同じ処理を、ページ内の同じエンジンで実行します。何もアップロードされず、HTTP エンドポイントもありません。

- **ヘッドレス・ブラウザー API：`window.picforge`。** スクリプトやブラウザーを操作するエージェントが `File` を渡し、`Blob` の出力を受け取ります。`operations` で利用できる操作を確認し、`run()` でジョブを実行（進捗とキャンセルに対応）、`inspect()` でカメラの記録を読み取ります。

  ```js
  const { outputs } = await window.picforge.run({
    operation: { type: 'compress', settings: { outputFormat: 'webp', quality: 80 } },
    inputs: [file], // File objects, for example from an <input type="file">
  });
  // outputs: [{ role, name, blob, width?, height? }]
  ```

- **WebMCP：`document.modelContext`。** ブラウザーが対応している場合、PicForge は 8 つのツール（`picforge_list`、`picforge_configure`、`picforge_set_item`、`picforge_wait`、`picforge_inspect`、`picforge_download`、`picforge_retry`、`picforge_remove`）を登録し、ブラウザー内蔵のエージェントが受信箱を操作できるようにします。ツール呼び出しで渡せるのは JSON のみでファイルは渡せないため、ツールは追加済みの項目に対して動作します。

受信箱が空のとき、フッターの **Agent API** ボタンでページ内ガイドが開きます。ブラウザーでこの 2 つの入り口が使えるかを検出し、ツールと操作を一覧し、コピーできる例を示します。操作、設定、結果、エラーコードの詳細は [docs/headless-api.md](../headless-api.md) を参照してください。

## 処理の流れ

処理はすべて端末内で完結します。アカウント、メディアのアップロード、処理サーバー、API キーは不要です。PicForge はテレメトリーを送信せず、ブラウザーはアプリと必要なエンジンをダウンロードします。

| 対象 | 処理 |
| --- | --- |
| 画像 | Compat は通常、エンコード Worker 内で `createImageBitmap` と OffscreenCanvas を使い元の Blob をデコード・リサイズし、`@jsquash/*` でエンコードします。SVG や Worker でデコードできない画像はメインスレッドの Canvas を使います。 |
| Android | 埋め込み MP4 の構造を検証し、元ファイルを JPG と MP4 のバイト範囲に分離。 |
| iOS | Apple の Live Photo 識別子、なければ同名ファイルでペアリングします。結果を検証できる場合はブラウザ（Safari）、それ以外は libheif で HEIC をデコードし、対応する色プロファイルを sRGB に変換して MozJPEG でエンコードします。条件を満たす元のタイミングの動画は WebCodecs、PCM 音声は FFmpeg を使用。非対応・失敗時の動画変換と固定 30 fps は FFmpeg を使います。 |

結果はダウンロードするまでブラウザーのメモリーに保存されます。**ページの再読み込みや終了でファイルと結果は消えるため、先にダウンロードしてください。**

## 使う前に

- **両方のファイルに Apple 識別子があれば照合します。** 識別子のないファイルは名前だけでペアリングします。元ファイルは残してください。出力は共有用で、HEIC の HDR、メタデータ、補助画像を保存するアーカイブではありません。対応する HEIC 色プロファイルは sRGB に変換し、LUT のみの RGB プロファイルは JPEG に埋め込みます。
- **対応状況はブラウザーによって異なります。** 画像のデコードや動画プレビューはブラウザーとコーデックに依存します。分離した動画が再生できなくても、ダウンロードは可能です。大きなファイルはメモリーやサイズの制限に達する場合があります。
- **オフライン利用には事前の読み込みが必要です。** アプリはキャッシュから動作しますが、変換エンジンも読み込みとキャッシュが済んでいる必要があります。初回の変換には通信が必要な場合があります。

英語、簡体字中国語、繁体字中国語、日本語、韓国語と、ライト・ダークテーマに対応。手動で選ぶまでは、言語はブラウザー、テーマはシステムの設定に従います。

## ローカルで動かす

**Node.js 22.13+ (22.x) / 24+** と **pnpm 11.8.x** が必要です。

固定版の HEIC モジュールと WASM は[プロジェクトの静的アセット](../heif-build.md)に含まれています。通常の開発や CI に Emscripten やデコーダーの別途ビルドは不要です。

```sh
git clone https://github.com/DejavuMoe/PicForge.git
cd PicForge
pnpm install
pnpm dev
```

[127.0.0.1:5173](http://127.0.0.1:5173) を開きます。`pnpm build` でビルド、`pnpm preview` でプレビューできます。開発・ビルド時に、アプリ自身が配信するコーデックを `/wasm/` に準備します。ビルド時には Service Worker 用のアセット一覧も生成します。

## 技術構成と開発

| 部分 | 使用技術 |
| --- | --- |
| UI | React 19、TypeScript、Vite 8、通常の CSS、Hanken Grotesk Variable |
| 翻訳 | i18next（5 言語） |
| 処理層 | `packages/core`：`createSession`（キュー、優先度、再試行、キャンセル）と `runJob`（JSON のジョブ → 出力ファイル） |
| メディア処理 | Canvas、Web Workers、WebCodecs、WebAssembly、`@jsquash/*`、libheif、FFmpeg |
| ダウンロード・オフライン | JSZip、Service Worker |

`packages/app` に受信箱の UI、`packages/core` にフレームワーク非依存の処理層（ジョブ、スケジューリング、Motion Photo / Live Photo とアニメーションのパイプライン）、`packages/worker` に画像処理と Worker、`packages/codecs` にエンコーダーのアダプターと設定があります。画像圧縮には **Compat** エンジンを使用します。

変更後は次を実行してください。

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm test:heif
pnpm test:build
pnpm build
```

開発・保守については[ドキュメント一覧](../README.md)、[アーキテクチャ](../architecture.md)、[ヘッドレス API](../headless-api.md)、[検証ガイド](../validation.md)、[スクリーンショットの出典](../assets/readme/README.md)を参照してください。Playwright WebKit の成功は、実際の Safari や iPhone での動作確認を意味しません。

不具合報告やパッチを歓迎します。ブラウザー、再現手順、ファイル形式、関連する設定を添えてください。Issue やコミットに私的な写真を含めず、個人情報を含まないサンプルで再現できると助かります。

## ライセンス

アプリのコードは [MIT](../../LICENSE) です。メディア関連のコンポーネントには、[GPL の FFmpeg](../../packages/app/public/licenses/FFmpeg-GPL-2.0.txt) や [LGPL の libheif](../../packages/app/public/licenses/libheif-LGPL-3.0.txt) など、それぞれのライセンスが適用されます。MotionFlow を含むクレジットは [NOTICE.txt](../../packages/app/public/licenses/NOTICE.txt) に記載しています。

コーデックのバイナリーを配布する場合、対応するソースコードの提供義務も満たす必要があります。アプリの MIT ライセンスが、各コンポーネントのライセンスに置き換わるわけではありません。
