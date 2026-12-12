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
  var initFailed = false; /* OneSignal 초기화 자체가 실패했는지 */
  var initError = '';     /* 왜 실패했는지 — 화면 안내에 짧게 같이 보여 줍니다 */

  function shortError(e) {
    try {
      if (!e) return '';
      var m = (e.name ? e.name + ': ' : '') + (e.message || String(e));
      return m.replace(/\s+/g, ' ').slice(0, 120);
    } catch (err) { return ''; }
  }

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

  /* 기기의 알림 권한과 OneSignal 구독은 다릅니다.
     권한만 허용되고 구독(PushSubscription)이 없으면 서버에서 보낸 푸시는 도착하지 않습니다. */
  function subInfo() {
    var out = { id: '', optedIn: false };
    try {
      var ps = sdk && sdk.User && sdk.User.PushSubscription;
      out.id = (ps && ps.id) || '';
      out.optedIn = !!(ps && ps.optedIn);
    } catch (e) { /* 무시 */ }
    return out;
  }

  function isSubscribed() {
    var s = subInfo();
    return !!(s.id && s.optedIn);
  }

  /* 구독 id 가 생길 때까지 잠깐 기다립니다(등록은 비동기). */
  function waitForId(tries) {
    tries = tries || 0;
    return new Promise(function (resolve) {
      if (isSubscribed()) return resolve({ ok: true, id: subInfo().id });
      if (tries >= 20) return resolve({ ok: false, reason: 'no-subscription' });
      setTimeout(function () { waitForId(tries + 1).then(resolve); }, 500);
    });
  }

  /* 브라우저 권한이 이미 허용된 상태에서 구독만 다시 살립니다(권한 창 없음). */
  function ensureSubscribed(tags) {
    return ready.then(function (OS) {
      if (!OS) return { ok: false, reason: 'sdk' };
      var ps = OS.User && OS.User.PushSubscription;
      var ask = (OS.Notifications && typeof OS.Notifications.requestPermission === 'function')
        ? OS.Notifications.requestPermission().then(function (granted) {
          return granted ? null : { ok: false, reason: 'denied' };
        })
        : Promise.resolve(null);
      return ask.then(function (stop) {
        if (stop) return stop;
        if (ps && typeof ps.optIn === 'function') {
          try { ps.optIn(); } catch (e) { /* 무시 */ }
        }
        return addTags(tags).then(function () { return waitForId(); });
      });
    }).catch(function (e) {
      return { ok: false, reason: 'error', error: String(e) };
    });
  }

  function basePath() {
    try { return new URL('./', location.href).pathname; } catch (e) { return '/'; }
  }

  if (configured) {
    window.OneSignalDeferred.push(function (OneSignal) {
      OneSignal.init({
        appId: APP_ID,
        /* Typical Site 설정에서도 서버 기본값('/', OneSignalSDKWorker.js) 대신
           하위 경로(/sharon-salon-booking/sw.js)를 쓰도록 강제합니다. */
        serviceWorkerOverrideForTypical: true,
        path: basePath(),
        serviceWorkerPath: 'sw.js',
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
        initFailed = true;
        initError = shortError(e);
        if (window.console) console.warn('[SharonPush] 초기화 실패', e);
        readyResolve(null);
      });
    });
    /* SDK 가 늦게 오거나 막힐 때를 대비한 안전장치.
       느린 모바일 회선에서 12초를 넘겨 '연결 실패'로 잘못 보이던 문제가 있어 30초로 늘렸습니다. */
    setTimeout(function () {
      if (!sdk) {
        initFailed = true;
        if (!initError) initError = 'SDK 응답 없음(30초 초과)';
      }
      readyResolve(sdk);
    }, 30000);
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
        /* 권한만으로는 푸시가 오지 않습니다. 구독이 실제로 생겼는지까지 확인합니다. */
        return ensureSubscribed(opts.tags);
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
      /* 브라우저 알림 권한만 보고 '켜짐'이라고 하면, OneSignal 구독이 없는 상태를
         켜진 것으로 잘못 보여 주게 됩니다. 실제 구독까지 확인합니다. */
      if (isSubscribed()) {
        btn.textContent = '🔔 알림 켜짐';
        btn.disabled = true;
        setNote(opts.onText || '이 기기로 알림을 받습니다.');
        addTags(opts.tags);
        return;
      }
      if (permission() === 'granted') {
        btn.textContent = '🔔 알림 받기';
        btn.disabled = false;
        setNote(sdk
          ? '알림 권한은 허용되어 있지만 이 기기가 아직 등록되지 않았어요. 버튼을 눌러 다시 연결해 주세요.'
          : (initFailed
            ? ('알림 서버(OneSignal)에 연결하지 못했어요.' + (initError ? ' [' + initError + ']' : ' 광고 차단 앱을 끄고 앱을 다시 열어 주세요.'))
            : '알림을 준비하고 있어요. 잠시 뒤 다시 확인해 주세요.'));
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
        } else if (r.reason === 'no-subscription') {
          setNote('알림 등록이 끝나지 않았어요. 앱을 완전히 닫았다 다시 열고 한 번 더 눌러 주세요.');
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

    /* 이미 알림을 허용했는데 구독이 없는 기기(권한만 있고 등록은 안 된 상태)는
       이 화면을 열 때 조용히 다시 연결해 봅니다. (권한 창은 다시 뜨지 않습니다) */
    ready.then(function (OS) {
      if (!OS || !configured) return;
      if (isIOS() && !isStandalone()) return;
      if (permission() !== 'granted' || isSubscribed()) return;
      ensureSubscribed(opts.tags).then(function (r) {
        if (r && r.ok) reflect();
        else if (r && r.reason === 'no-subscription') {
          setNote('알림 등록이 끝나지 않았어요. 앱을 완전히 닫았다 다시 열어 주세요.');
        }
      });
    });

    /* 다른 탭에서 권한을 바꾼 경우 반영 */
    try {
      if (window.Notification && 'permission' in Notification) {
        Notification.permission; /* 접근만으로는 아무 일도 하지 않음 */
      }
    } catch (e) { /* 무시 */ }
  }

  /* 바탕화면(홈 화면) 바로가기 추가 버튼 연결 */
  var deferredInstallPrompt = null;
  var installListeners = [];
  try {
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferredInstallPrompt = e;
    });
    window.addEventListener('appinstalled', function () {
      deferredInstallPrompt = null;
      installListeners.forEach(function (fn) { try { fn(); } catch (e) {} });
    });
  } catch (e) { /* 무시 */ }

  function bindInstall(btn) {
    if (!btn || isStandalone()) return;
    btn.hidden = false;
    installListeners.push(function () { btn.hidden = true; });
    if (btn.dataset.installBound) return;
    btn.dataset.installBound = '1';

    btn.addEventListener('click', function () {
      if (deferredInstallPrompt && typeof deferredInstallPrompt.prompt === 'function') {
        var p = deferredInstallPrompt;
        deferredInstallPrompt = null;
        try {
          p.prompt();
          if (p.userChoice && typeof p.userChoice.then === 'function') {
            p.userChoice.then(function (res) {
              if (res && res.outcome === 'accepted') btn.hidden = true;
            }).catch(function () {});
          }
        } catch (e) { /* 무시 */ }
        return;
      }
      if (isIOS()) {
        alert('아이폰에서는 사파리 아래 [공유] 버튼 → [홈 화면에 추가]를 눌러 주세요.');
      } else {
        alert('브라우저 오른쪽 위(⋮) 또는 아래(☰) 메뉴에서 [홈 화면에 추가] 또는 [앱 설치]를 눌러 주세요.');
      }
    });
  }

  window.SharonPush = {
    configured: configured,
    ready: ready,
    bind: bind,
    bindInstall: bindInstall,
    enable: enable,
    subscriptionId: subscriptionId,
    isSubscribed: isSubscribed,
    subInfo: subInfo,
    initFailed: function () { return initFailed; },
    initError: function () { return initError; },
    permission: permission,
    isIOS: isIOS,
    isStandalone: isStandalone
  };
})();
