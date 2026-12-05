<img src="../../packages/app/src/assets/logo.svg" width="56" height="56" align="right" alt="">

# PicForge

이미지 압축, Android 모션 포토 분리, iOS Live Photo 변환을 한 화면에서. 브라우저에서 실행되는 오픈 소스 도구로, 파일은 내 기기에 그대로 남습니다.

[PicForge 열기](https://picforge.de) · [English](../../README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · **한국어**

![PicForge 보드: 처리가 끝난 이미지 10장과 절감률, 일괄 설정이 있는 플로팅 독](../assets/readme/board-ko.jpg)

*생성한 풍경 이미지(개인 사진 아님)를 현재 화면에서 처리한 실제 스크린샷입니다. 표시된 크기는 이 이미지들의 처리 결과이며, 일반적인 압축 성능을 뜻하지 않습니다.*

## 하나의 받은 편지함

PicForge는 화면이 하나뿐입니다. 파일을 끌어다 놓거나, 붙여 넣거나, 선택하고, 설치한 앱으로 열거나 앱에 공유할 수 있습니다. 추가된 파일은 그 자리에서 종류가 분류되어 그 종류에 맞는 작업이 실행되며, 도구나 탭을 고를 필요가 없습니다.

| 추가하는 것 | PicForge의 처리 | 결과 |
| --- | --- | --- |
| **이미지**: JPEG, PNG, WebP, AVIF, HEIC, GIF/APNG, BMP, SVG(브라우저의 디코딩 지원에 따름) | 압축, 형식 변환, 선택적 크기 조정 | JPEG, WebP, PNG 또는 AVIF(애니메이션은 WebP만) |
| **iOS Live Photo**: HEIC/HEIF와 MOV | Apple Live Photo 식별자(없으면 파일 이름)로 짝을 맞춰 공유하기 좋은 형식으로 변환 | JPEG + H.264 MP4(AAC 음성 선택), 또는 모션 포토 한 장 |
| **Android 모션 포토**: 끝에 영상이 붙은 JPG | 재인코딩 없이 분리 | 원본 JPG + MP4 |
| **JPEG와 MP4 한 쌍** | 재인코딩 없이 결합 | 모션 포토 한 장 |

- **하나의 독으로 일괄 처리.** 플로팅 독에는 추가한 종류에 필요한 설정만 표시됩니다. 이미지는 형식, 품질, 크기(비율 또는 긴 변), 최대 파일 크기이고, Live Photo는 변환 대상, 영상 프리셋, 프레임 레이트, 소리입니다. 설정을 바꾸면 해당 종류만 다시 처리되며, 처리 중에 보드의 내용이 움직이지 않습니다.
- **항목별 재정의.** 이미지 한 장만 다른 형식으로 하거나 Live Photo 하나의 변환 결과를 고를 수 있고, 언제든 받은 편지함 설정으로 되돌릴 수 있습니다. 이후 일괄 설정을 바꿔도 재정의는 바뀌지 않습니다.
- **암실 비교.** 항목을 열어 분할선으로 원본과 결과를 비교하세요. 100%로 전환해 누르고 있으면 원본을 볼 수 있습니다. 방향키로 항목 사이를 이동합니다.
- **카메라 정보.** Exif는 기본적으로 제거됩니다. 위치를 제외하고 유지하거나 모두 유지할 수 있으며, 카메라가 기록한 내용을 먼저 확인할 수 있습니다.
- **모든 것이 기기 안에서.** 결과는 파일 하나를 다운로드하거나, ZIP으로 한꺼번에 받거나, (브라우저가 지원하면) 선택한 폴더에 저장할 때까지 브라우저 메모리에 있습니다. GIF/APNG는 [애니메이션 WebP](../animation-pipeline.md)로 내보낼 수 있으며, 다른 형식을 고르면 첫 프레임만 조용히 내보내지 않고 설정 오류를 알립니다.

<details>
<summary>비교 화면과 빈 화면 보기</summary>

**암실 비교**

![열린 항목: 원본과 결과 사이의 분할선, 절감률, 이 이미지의 형식과 다운로드](../assets/readme/detail-ko.jpg)

**다크 테마의 빈 화면**

![다크 테마의 빈 화면: 드롭 영역, 지원 형식, 버전과 Agent API 버튼이 있는 푸터](../assets/readme/empty-dark-ko.jpg)

모든 이미지는 생성한 아트워크이며, 보드의 모션 포토는 그중 한 장과 생성한 짧은 영상으로 만들었습니다. 실제 처리 결과를 보여 주며 카메라 호환성 테스트는 아닙니다. [이미지 출처](../assets/readme/README.md).

</details>

## AI 에이전트와 헤드리스 API

이 페이지는 소프트웨어를 위한 인터페이스이기도 합니다. 두 진입점 모두 화면과 같은 작업을 페이지 안의 같은 엔진으로 실행하며, 아무것도 업로드되지 않고 HTTP 엔드포인트도 없습니다.

- **헤드리스 브라우저 API: `window.picforge`.** 스크립트와 브라우저를 조작하는 에이전트가 `File` 객체를 넘기고 `Blob` 출력을 받습니다. `operations`는 사용할 수 있는 작업을 설명하고, `run()`은 작업을 실행하며(진행률과 취소 지원), `inspect()`는 카메라가 기록한 정보를 읽습니다.

  ```js
  const { outputs } = await window.picforge.run({
    operation: { type: 'compress', settings: { outputFormat: 'webp', quality: 80 } },
    inputs: [file], // File objects, for example from an <input type="file">
  });
  // outputs: [{ role, name, blob, width?, height? }]
  ```

- **WebMCP: `document.modelContext`.** 브라우저가 지원하면 PicForge는 도구 여덟 개(`picforge_list`, `picforge_configure`, `picforge_set_item`, `picforge_wait`, `picforge_inspect`, `picforge_download`, `picforge_retry`, `picforge_remove`)를 등록해 브라우저 내장 에이전트가 받은 편지함을 조작하게 합니다. 도구 호출은 JSON만 전달할 수 있고 파일은 전달할 수 없으므로, 도구는 이미 추가된 항목에 대해 동작합니다.

받은 편지함이 비어 있을 때 푸터의 **Agent API** 버튼을 누르면 페이지 안 가이드가 열립니다. 브라우저에서 두 진입점을 쓸 수 있는지 감지하고, 도구와 작업을 나열하며, 복사할 수 있는 예제를 제공합니다. 작업, 설정, 결과, 오류 코드의 전체 규약은 [docs/headless-api.md](../headless-api.md)를 참조하세요.

## 파일 처리 과정

모든 처리는 기기 안에서 이루어집니다. 계정, 미디어 업로드, 처리 서버, API 키가 필요하지 않습니다. PicForge는 원격 측정 데이터를 보내지 않으며, 브라우저는 앱과 필요한 엔진을 다운로드합니다.

| 대상 | 처리 과정 |
| --- | --- |
| 이미지 | Compat는 보통 인코딩 Worker에서 `createImageBitmap`과 OffscreenCanvas로 원본 Blob을 디코딩·리사이즈한 뒤 `@jsquash/*`로 인코딩합니다. SVG나 Worker에서 디코딩할 수 없는 파일은 메인 스레드 Canvas를 사용합니다. |
| Android | 내장 MP4 구조를 확인한 뒤, 원본 파일을 JPG와 MP4의 바이트 범위로 나눕니다. |
| iOS | Apple Live Photo 식별자, 없으면 같은 파일 이름으로 묶습니다. 결과를 검증할 수 있으면 브라우저(Safari), 그렇지 않으면 libheif로 HEIC를 디코딩하고 지원하는 색상 프로필을 sRGB로 변환한 뒤 MozJPEG로 인코딩합니다. 조건에 맞는 원본 타이밍 영상은 WebCodecs, PCM 음성은 FFmpeg를 사용합니다. 영상 미지원·실패 시와 고정 30 fps 변환은 FFmpeg를 사용합니다. |

다운로드 전까지 결과는 브라우저 메모리에 저장됩니다. **페이지를 새로고침하거나 닫으면 파일과 결과가 사라지므로 먼저 다운로드하세요.**

## 사용 전 알아두기

- **두 파일 모두 Apple 식별자가 있으면 식별자를 확인합니다.** 없는 파일은 이름으로만 짝을 맞춥니다. 출력은 공유용이며 HEIC의 HDR, 메타데이터, 보조 이미지 보관용이 아니므로 원본을 남겨 두세요. 지원하는 HEIC 색상 프로필은 sRGB로 변환하고, LUT 전용 RGB 프로필은 JPEG에 포함합니다.
- **지원 범위는 브라우저마다 다릅니다.** 이미지 디코딩과 동영상 미리 보기는 브라우저 및 코덱에 따라 달라집니다. 분리한 동영상을 재생할 수 없어도 다운로드는 가능합니다. 큰 파일은 메모리나 크기 제한에 걸릴 수 있습니다.
- **오프라인 사용에는 사전 로딩이 필요합니다.** 앱은 캐시에서 실행할 수 있지만, 변환 엔진도 미리 불러와 캐시에 저장되어 있어야 합니다. 첫 변환에는 인터넷 연결이 필요할 수 있습니다.

영어, 중국어 간체·번체, 일본어, 한국어와 밝은·어두운 테마를 지원합니다. 직접 선택하기 전에는 언어는 브라우저, 테마는 시스템 설정을 따릅니다.

## 로컬 실행

**Node.js 22.13+ (22.x) / 24+**, **pnpm 11.8.x**가 필요합니다.

고정 버전 HEIC 모듈과 WASM이 [프로젝트 정적 리소스](../heif-build.md)에 포함되어 있습니다. 일반 개발과 CI에서는 Emscripten이나 별도의 디코더 빌드가 필요하지 않습니다.

```sh
git clone https://github.com/DejavuMoe/PicForge.git
cd PicForge
pnpm install
pnpm dev
```

[127.0.0.1:5173](http://127.0.0.1:5173)을 여세요. `pnpm build`로 빌드하고 `pnpm preview`로 미리 볼 수 있습니다. 개발 및 빌드 명령은 앱에서 직접 제공할 코덱을 `/wasm/`에 준비합니다. 빌드할 때 Service Worker용 리소스 목록도 생성합니다.

## 기술 구성과 개발

| 구성 | 기술 |
| --- | --- |
| 인터페이스 | React 19, TypeScript, Vite 8, 일반 CSS, Hanken Grotesk Variable |
| 번역 | i18next(5개 언어) |
| 처리 계층 | `packages/core`: `createSession`(큐, 우선순위, 재시도, 취소)과 `runJob`(JSON 작업 → 출력 파일) |
| 미디어 처리 | Canvas, Web Workers, WebCodecs, WebAssembly, `@jsquash/*`, libheif, FFmpeg |
| 다운로드·오프라인 | JSZip, Service Worker |

`packages/app`에는 받은 편지함 UI, `packages/core`에는 프레임워크에 의존하지 않는 처리 계층(작업, 스케줄링, 모션 포토/Live Photo와 애니메이션 파이프라인), `packages/worker`에는 이미지 처리와 Worker, `packages/codecs`에는 인코더 어댑터와 설정 정의가 있습니다. 압축에는 **Compat** 엔진을 사용합니다.

변경 후에는 다음을 실행하세요.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm test:heif
pnpm test:build
pnpm build
```

개발·유지보수는 [문서 목록](../README.md), [아키텍처](../architecture.md), [헤드리스 API](../headless-api.md), [검증 가이드](../validation.md), [스크린샷 출처](../assets/readme/README.md)를 참조하세요. Playwright WebKit 통과가 실제 Safari나 iPhone 검증을 뜻하지는 않습니다.

버그 제보와 패치를 환영합니다. 브라우저, 재현 방법, 파일 형식, 관련 설정을 함께 알려 주세요. Issue나 커밋에 개인 사진을 올리지 말고, 가능하면 개인정보가 없는 샘플로 재현해 주세요.

## 라이선스

앱 코드는 [MIT](../../LICENSE) 라이선스입니다. 미디어 구성 요소에는 [GPL FFmpeg](../../packages/app/public/licenses/FFmpeg-GPL-2.0.txt), [LGPL libheif](../../packages/app/public/licenses/libheif-LGPL-3.0.txt) 등 각각의 라이선스가 적용됩니다. MotionFlow를 포함한 기여 표기는 [NOTICE.txt](../../packages/app/public/licenses/NOTICE.txt)에서 확인할 수 있습니다.

코덱 바이너리를 배포할 때는 해당 소스 코드 제공 의무도 충족해야 합니다. 앱의 MIT 라이선스가 각 구성 요소의 라이선스를 대신하지는 않습니다.
