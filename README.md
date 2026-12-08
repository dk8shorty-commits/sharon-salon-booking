# 샤론미용실 예약 (Sharon Salon Booking)

샤론미용실(전북 전주시 덕진구 인후3길 10-2 / 063-246-6912)의 예약용 PWA입니다.

- **손님 화면** `index.html` — 성별 → 시술 → 날짜·시간 → 예약자 정보 → 예약번호 발급
- **사장님 화면** `manage.html` — PIN 잠금, 예약 확정/취소, 영업시간·휴무일, 시술·가격 관리
- **알림** OneSignal 웹 푸시 — 새 예약은 사장님께, 확정/취소는 그 손님께만
- **백엔드** Google 스프레드시트 + Apps Script (별도 비공개 보관)

## 처음 설정

`config.js` 의 `API_URL` 에 Apps Script 웹앱 주소(`/exec`)를 넣으면 실제 예약 모드로 동작합니다.
비어 있으면 **데모 모드**로 동작해 화면 흐름만 연습할 수 있습니다. (이 브라우저에만 저장)

```js
window.SHARON_CONFIG = {
  API_URL: "https://script.google.com/macros/s/AKfycb...../exec",
  ONESIGNAL_APP_ID: "여기에 OneSignal App ID",
  ...
};
```

`ONESIGNAL_APP_ID` 는 공개해도 되는 값입니다. **REST API Key 는 절대로 이 파일에 넣지 마세요.**
알림 권한은 사용자가 `🔔 알림 받기` 버튼을 눌렀을 때만 요청합니다 (자동 팝업 없음).

## 파일

| 파일 | 역할 |
|---|---|
| `index.html`, `app.js` | 손님 예약 화면 (내 예약 확인 · 셀프 취소 포함) |
| `manage.html`, `manage.js` | 사장님 관리 화면 (PIN) — 예약·영업·시술·안내/취소 설정 |
| `poster.html`, `poster.js`, `poster.css` | 매장 비치용 QR 인쇄물 (A4 포스터 · 테이블 텐트 · 원형 스티커) |
| `vendor/qrcode.min.js` | QR 생성 라이브러리 (MIT, qrcode-generator 1.4.4) — 외부 API 없이 인쇄 |
| `styles.css` | 공용 디자인 |
| `config.js` | 매장 정보 + API 주소 + OneSignal App ID |
| `push.js` | 웹 푸시 버튼·권한 처리 (OneSignal v16) |
| `demo.js` | 데모 모드용 임시 저장소 |
| `manifest.json`, `manifest-manage.json` | 홈 화면에 추가 (PWA) |
| `sw.js` | 오프라인 캐시 + OneSignal 푸시 워커 |
| `icons/` | 앱 아이콘 |

## P1 기능 메모 (2026-12-09)

- **QR 유입 경로** — `poster.html` 의 QR 은 `?src=qr` 로 열립니다. 예약 저장 시 `예약` 시트 `source` 열에 `qr` 이 기록되고, 사장님 화면 예약 카드와 ‘유입 경로’ 요약에 표시됩니다.
- **손님 셀프 취소** — ‘내 예약 확인’에서 직접 취소. 기준은 `설정` 시트 `cancel_limit_hours`(기본 24시간)이며, 사장님 화면 **안내·취소** 탭에서도 바꿀 수 있습니다. 누가 취소했는지는 `cancelled_by` 열(손님/사장님)에 남습니다.
- **확정 안내 문구** — `설정` 시트 `confirm_message`(주차·입구 등). 확정된 예약을 손님이 조회할 때와 확정 알림에 함께 나갑니다.


## 보안 메모

- 공개 파일에는 관리자 PIN, 시트 ID, 이메일, 손님 정보, OneSignal REST API Key 가 들어 있지 않습니다.
- 관리자 화면은 주소를 알아도 **서버 PIN 검증 전에는 아무 데이터도 받지 않습니다.**
- 손님 예약 조회는 **전화번호 + 예약번호(또는 이름)** 가 모두 맞아야 보입니다.

## GitHub Pages

- 사이트: <https://dk8shorty-commits.github.io/sharon-salon-booking/>
- 게시 브랜치: **`gh-pages`** / `/(root)` (Settings → Pages)
- `main` 은 원본 보관용입니다. **수정한 내용은 `main` 과 `gh-pages` 두 브랜치에 모두 올려야 사이트에 반영됩니다.**
  (`git push origin main` 후 `git push origin main:gh-pages`)
- 저장소 Settings → Pages 에서 Branch 를 `main` 으로 바꾸면 `gh-pages` 없이 `main` 푸시만으로 반영됩니다.
