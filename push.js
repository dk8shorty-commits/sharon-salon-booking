/* ============================================================
   샤론미용실 예약 — 웹 푸시(OneSignal) 도우미
   ------------------------------------------------------------
   · 알림 권한은 절대 자동으로 요청하지 않습니다.
     사용자가 '🔔 알림 받기' 버튼을 눌렀을 때만 요청합니다.
   · ONESIGNAL_APP_ID 가 비어 있으면 버튼만 비활성으로 두고
     나머지 예약 기능은 그대로 동작합니다.
   ============================================================ */
(function () {
  'use strict';

  var CFG = window.SHARON_CONFIG || {};
  var APP_ID = String(CFG.ONESIGNAL_APP_ID || '').trim();
  var configured = !!APP_ID;
  var sdk = null;
  var grantedFlag = false;

  var readyResolve;
  var ready = new Promise(function (res) { readyResolve = res; });

  /* OneSignal v16 은 이 큐를 읽어서 초기화합니다. */
  window.OneSignalDeferred = window.OneSignalDeferred || [];

  function isIOS() {
    var ua = navigator.userAgent || '';
    return /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function isStandalone() {
    try {
      return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
        navigator.standalone === true;
    } catch (e) { return false; }
  }

  function permission() {
    try { return (window.Notification && window.Notification.permission) || 'default'; }
    catch (e) { return 'default'; }
  }

  function isGranted() {
    if (grantedFlag) return true;
    try {
      if (sdk && sdk.Notifications && sdk.Notifications.permission === true) return true;
    } catch (e) { /* 무시 */ }
    return permission() === 'granted';
  }

  function basePath() {
    try { return new URL('./', location.href).pathname; } catch (e) { return '/'; }
  }

  if (configured) {
    window.OneSignalDeferred.push(function (OneSignal) {
      OneSignal.init({
        appId: APP_ID,
        /* 우리 사이트의 서비스 워커(sw.js)에 OneSignal 스크립트를 합쳐 씁니다. */
        serviceWorkerPath: basePath() + 'sw.js',
        serviceWorkerParam: { scope: basePath() },
        allowLocalhostAsSecureOrigin: true,
        notifyButton: { enable: false },
        promptOptions: {
          slidedown: { enabled: false, prompts: [] },
          native: { enabled: false }
        }
      }).then(function () {
        sdk = OneSignal;
        readyResolve(OneSignal);
      }).catch(function (e) {
        if (window.console) console.warn('[SharonPush] 초기화 실패', e);
        readyResolve(null);
      });
    });
    /* SDK 가 광고 차단 등으로 안 올 때를 대비한 안전장치 */
    setTimeout(function () { readyResolve(sdk); }, 12000);
  } else {
    readyResolve(null);
  }

  function subscriptionId() {
    try {
      return (sdk && sdk.User && sdk.User.PushSubscription && sdk.User.PushSubscription.id) || '';
    } catch (e) { return ''; }
  }

  function addTags(tags) {
    if (!tags) return Promise.resolve();
    return ready.then(function (OS) {
      if (!OS) return;
      try { return OS.User.addTags(tags); } catch (e) { return; }
    }).catch(function () {});
  }

  /* 권한 요청 — 반드시 사용자의 탭(제스처) 안에서 호출해야 합니다. */
  function enable(opts) {
    opts = opts || {};
    if (!configured) return Promise.resolve({ ok: false, reason: 'unconfigured' });
    if (isIOS() && !isStandalone()) return Promise.resolve({ ok: false, reason: 'ios-install' });

    function ask(OS) {
      if (!OS) return { ok: false, reason: 'sdk' };
      return OS.Notifications.requestPermission().then(function (granted) {
        if (!granted) return { ok: false, reason: 'denied' };
        grantedFlag = true;
        return addTags(opts.tags).then(function () {
          return { ok: true, id: subscriptionId() };
        });
      }).catch(function (e) {
        return { ok: false, reason: 'error', error: String(e) };
      });
    }

    if (sdk) return Promise.resolve(ask(sdk));
    return ready.then(ask);
  }

  /**
   * 버튼과 안내 문구를 연결합니다.
   *  bind(btn, note, { tags, note, onText, onEnabled })
   */
  function bind(btn, note, opts) {
    if (!btn) return;
    opts = opts || {};

    function setNote(t) { if (note) note.textContent = t; }

    function reflect() {
      if (!configured) {
        btn.textContent = '🔔 알림 받기';
        btn.disabled = true;
        setNote('알림 기능은 아직 연결 전이에요. (앱 설정 후 사용할 수 있습니다)');
        return;
      }
      if (isIOS() && !isStandalone()) {
        btn.textContent = '🔔 알림 받기';
        btn.disabled = false;
        setNote('아이폰은 공유 → [홈 화면에 추가] 후 앱으로 열어야 알림을 켤 수 있어요. (iOS 16.4 이상)');
        return;
      }
      if (isGranted()) {
        btn.textContent = '🔔 알림 켜짐';
        btn.disabled = true;
        setNote(opts.onText || '이 기기로 알림을 받습니다.');
        addTags(opts.tags);
        return;
      }
      btn.textContent = '🔔 알림 받기';
      btn.disabled = false;
      setNote(permission() === 'denied'
        ? '브라우저에서 알림이 막혀 있어요. 주소창 옆 자물쇠 → 알림 → 허용으로 바꿔 주세요.'
        : (opts.note || '알림을 허용하면 예약 소식을 바로 받아요. 허용하지 않아도 예약은 그대로 진행됩니다.'));
    }

    btn.addEventListener('click', function () {
      if (isIOS() && !isStandalone()) {
        alert('아이폰은 먼저 이 화면을 [홈 화면에 추가]한 뒤,\n추가된 앱에서 알림을 켜 주세요.\n\n사파리 아래 공유 버튼 → 홈 화면에 추가\n(iOS 16.4 이상)');
        return;
      }
      if (btn.disabled) return;
      btn.disabled = true;
      btn.textContent = '알림 설정 중…';

      enable(opts).then(function (r) {
        if (r.ok) {
          reflect();
          if (opts.onEnabled) opts.onEnabled(r.id);
          return;
        }
        if (r.reason === 'denied') {
          setNote('알림이 꺼져 있어요. 예약은 그대로 진행됩니다.');
          btn.textContent = '🔔 알림 받기';
          btn.disabled = false;
        } else if (r.reason === 'unconfigured' || r.reason === 'sdk') {
          setNote('알림을 켜지 못했어요. 잠시 후 다시 시도해 주세요.');
          btn.textContent = '🔔 알림 받기';
          btn.disabled = false;
        } else {
          setNote('알림을 켜지 못했어요. 잠시 후 다시 시도해 주세요.');
          btn.textContent = '🔔 알림 받기';
          btn.disabled = false;
        }
      });
    });

    reflect();

    /* 다른 탭에서 권한을 바꾼 경우 반영 */
    try {
      if (window.Notification && 'permission' in Notification) {
        Notification.permission; /* 접근만으로는 아무 일도 하지 않음 */
      }
    } catch (e) { /* 무시 */ }
  }

  window.SharonPush = {
    configured: configured,
    ready: ready,
    bind: bind,
    enable: enable,
    subscriptionId: subscriptionId,
    permission: permission,
    isIOS: isIOS,
    isStandalone: isStandalone
  };
})();
