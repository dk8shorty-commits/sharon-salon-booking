/* ============================================================
   샤론미용실 — 매장 비치용 QR 인쇄물
   ------------------------------------------------------------
   · QR 은 사이트에 함께 넣은 qrcode-generator(vendor/qrcode.min.js)로
     이 브라우저 안에서 직접 만듭니다. 외부 QR API 를 쓰지 않습니다.
     → 인터넷이 느리거나 QR 업체가 사라져도 인쇄 화면은 그대로 뜹니다.
   · QR 에 담기는 주소는 config.js 의 배포 주소 + ?src=qr 입니다.
   ============================================================ */
(function () {
  'use strict';

  var CFG = window.SHARON_CONFIG || {};
  var SITE = 'https://dk8shorty-commits.github.io/sharon-salon-booking/';
  var QR_URL = SITE + '?src=qr';

  var SIZE_PLAN = {
    90: { count: 1, cols: 1 },
    60: { count: 4, cols: 2 },
    40: { count: 9, cols: 3 }
  };

  function $(id) { return document.getElementById(id); }

  /* 판형별 안내 문구 */
  var HINTS = {
    a4: 'A4 1장 · 매장 입구나 계산대에 붙여 주세요.',
    tent: 'A4 1장에 4개 · 가운데 점선을 접으면 앞뒤로 2면이 됩니다.',
    sticker: '점선을 따라 자르면 원형 스티커가 됩니다.'
  };

  /* ---------------- 매장 정보 채우기 ---------------- */

  function fillSalonInfo() {
    var name = String(CFG.SALON_NAME || '샤론미용실');
    var tel = String(CFG.SALON_PHONE || '063-246-6912');
    var addr = String(CFG.SALON_ADDRESS || '전북 전주시 덕진구 인후3길 10-2');

    Array.prototype.forEach.call(document.querySelectorAll('[data-salname]'), function (el) {
      el.textContent = name;
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-tel]'), function (el) {
      el.textContent = tel;
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-addr]'), function (el) {
      el.textContent = addr;
    });

    if ($('qrUrl')) $('qrUrl').textContent = QR_URL;
  }

  /* ---------------- QR 그리기 ---------------- */

  function makeQrSvg() {
    if (typeof window.qrcode !== 'function') return '';

    var qr = window.qrcode(0, 'M'); /* 0 = 버전 자동, M = 오류 복원(중간) */
    qr.addData(QR_URL);
    qr.make();

    /* scalable:true → 크기는 CSS(mm)로 정하고, 인쇄에서도 또렷한 벡터로 나갑니다. */
    return qr.createSvgTag({
      cellSize: 4,
      margin: 0,
      scalable: true,
      alt: '샤론미용실 예약 QR',
      title: '샤론미용실 예약'
    });
  }

  function paintQr(el, svg) {
    if (!el) return;
    el.innerHTML = svg;
    el.setAttribute('data-ready', svg ? '1' : '0');
  }

  function renderAllQr() {
    var svg = makeQrSvg();
    Array.prototype.forEach.call(document.querySelectorAll('[data-qr]'), function (el) {
      paintQr(el, svg);
    });

    if (!svg) {
      /* 아주 드문 경우(스크립트 차단) — 인쇄는 되지만 QR 이 비어 보이므로 알려 줍니다. */
      var note = document.querySelector('.toolbar-note');
      if (note) note.insertAdjacentHTML('afterbegin', '<b>QR을 그리지 못했습니다. 페이지를 새로 고쳐 주세요.</b><br>');
    }
  }

  /* ---------------- 테이블 텐트 (A4 한 장에 4개) ---------------- */

  function renderTents() {
    var grid = $('tentGrid');
    if (!grid) return;

    var first = grid.querySelector('.tent');
    if (!first) return;

    var tpl = first.cloneNode(true);
    var svg = makeQrSvg();

    grid.innerHTML = '';
    for (var i = 0; i < 4; i++) {
      var node = tpl.cloneNode(true);
      Array.prototype.forEach.call(node.querySelectorAll('[data-qr]'), function (el) {
        paintQr(el, svg);
      });
      grid.appendChild(node);
    }
  }

  /* ---------------- 원형 스티커 만들기 ---------------- */

  function renderStickers(size) {
    var grid = $('stickerGrid');
    if (!grid) return;

    var plan = SIZE_PLAN[size] || SIZE_PLAN[60];
    var svg = makeQrSvg();
    var html = '';

    for (var i = 0; i < plan.count; i++) {
      html += '<div class="sticker" data-size="' + size + '" ' +
        'style="width:' + size + 'mm;height:' + size + 'mm">' +
        '<div class="qr" data-qr></div>' +
        '<div class="sticker-name">' + esc(String(CFG.SALON_NAME || '샤론미용실')) + '</div>' +
        '<div class="sticker-line">QR로 30초 예약</div>' +
        '</div>';
    }

    grid.style.gridTemplateColumns = 'repeat(' + plan.cols + ', auto)';
    grid.innerHTML = html;

    Array.prototype.forEach.call(grid.querySelectorAll('[data-qr]'), function (el) {
      paintQr(el, svg);
    });
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ---------------- 판형 전환 ---------------- */

  function setLayout(name) {
    if (!HINTS[name]) name = 'a4';
    document.body.setAttribute('data-layout', name);

    Array.prototype.forEach.call(document.querySelectorAll('[data-layout-btn]'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-layout-btn') === name);
    });

    ['a4', 'tent', 'sticker'].forEach(function (n) {
      var sheet = document.querySelector('.sheet-' + n);
      if (sheet) sheet.hidden = n !== name;
    });

    if ($('sizeField')) $('sizeField').hidden = name !== 'sticker';
    if ($('sheetHint')) $('sheetHint').textContent = HINTS[name];

    if (name === 'sticker') renderStickers($('stickerSize') ? $('stickerSize').value : '60');
    if (name === 'tent') renderTents();

    /* 주소창에 판형을 남겨 두면 새로 고쳐도 같은 화면으로 돌아옵니다. */
    try {
      var u = new URL(location.href);
      u.searchParams.set('layout', name);
      history.replaceState(null, '', u.toString());
    } catch (e) { /* 무시 */ }
  }

  /* ---------------- 시작 ---------------- */

  function init() {
    fillSalonInfo();
    renderAllQr();

    var fromUrl = '';
    try { fromUrl = new URLSearchParams(location.search).get('layout') || ''; } catch (e) { fromUrl = ''; }

    setLayout(HINTS[fromUrl] ? fromUrl : 'a4');

    Array.prototype.forEach.call(document.querySelectorAll('[data-layout-btn]'), function (b) {
      b.addEventListener('click', function () { setLayout(this.getAttribute('data-layout-btn')); });
    });

    if ($('stickerSize')) {
      $('stickerSize').addEventListener('change', function () { renderStickers(this.value); });
    }

    if ($('printBtn')) {
      $('printBtn').addEventListener('click', function () { window.print(); });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  /* 테스트에서 확인할 수 있도록 QR 주소를 노출합니다. */
  window.SharonPoster = { qrUrl: QR_URL, setLayout: setLayout, sizePlan: SIZE_PLAN };
})();
