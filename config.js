/* ============================================================
   샤론미용실 예약 — 배포 설정 파일
   ------------------------------------------------------------
   API_URL 이 비어 있으면 화면은 "데모 모드"로 동작합니다.
   (실제 예약이 저장되지 않고, 이 브라우저 안에서만 연습됩니다.)

   구글 Apps Script 웹앱을 배포한 뒤, 아래 따옴표 안에
   /exec 로 끝나는 주소를 붙여넣고 저장하면 바로 실제 예약 모드가 됩니다.

   예) API_URL: "https://script.google.com/macros/s/AKfycb..../exec"

   ※ 이 파일에는 관리자 PIN, 구글 시트 ID, 이메일 주소 같은
     비밀 정보를 절대 적지 마세요. (공개 저장소에 올라갑니다)
     OneSignal 의 REST API Key 도 여기에 넣지 마세요.
     여기에는 공개용 App ID 만 들어갑니다.
   ============================================================ */
window.SHARON_CONFIG = {
  API_URL: "https://script.google.com/macros/s/AKfycbzG2-JWCjtZKhFY3c3O62Eu6Q6rxd_ZN9zfwK6RPoP7OOjUYnNGHefgvIW9Bf3a2akxFw/exec",
  SALON_NAME: "샤론미용실",
  SALON_PHONE: "063-246-6912",
  SALON_PHONE_TEL: "0632466912",
  SALON_ADDRESS: "전북 전주시 덕진구 인후3길 10-2",

  /* OneSignal 웹 푸시 — 공개해도 되는 App ID 만.
     OneSignal 가입 후 Settings → Keys & IDs 에서 App ID 를 복사해 넣으세요.
     (REST API Key 는 절대 여기에 넣지 않습니다. Apps Script 스크립트 속성에만) */
  ONESIGNAL_APP_ID: "c5bd5ea8-7d0c-4e88-8633-03353889e669"
};
