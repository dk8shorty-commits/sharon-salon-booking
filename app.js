/* ============================================================
   샤론미용실 예약 — 손님 화면
   ============================================================ */
(function () {
  'use strict';

  var CFG = window.SHARON_CONFIG || {};
  var API_URL = String(CFG.API_URL || '').trim();
  var IS_DEMO = !API_URL;
  var WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  var LS_MY = 'sharon_my_v1';
  var LS_SRC = 'sharon_source_v1';
  var LS_INSTALL = 'sharon_install_banner_v1';
  var LEAD_MIN = 30; /* 지금부터 30분 뒤 시간부터 예약 가능 */

  var st = {
    gender: null,
    service: null,
    date: null,
    time: null,          /* 분 단위 */
    view: null,          /* 달력에 보이는 달의 1일 */
    settings: { open_time: '08:00', close_time: '19:00', closed_weekdays: [3], slot_min: 30, cancel_limit_hours: 24 },
    services: [],
    holidays: [],
    month: {},           /* 'YYYY-MM-DD' -> [{time, duration_min}] */
    monthKey: '',
    source: '',          /* 유입 경로 (?src=qr 등) */
    lookupPhone: '',
    busy: false
  };

  /* ---------------- 작은 도우미 ---------------- */

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toMin(hhmm) { var p = String(hhmm || '0:0').split(':'); return (+p[0]) * 60 + (+p[1] || 0); }
  function fromMin(m) { return pad(Math.floor(m / 60)) + ':' + pad(m % 60); }
  function fmtTime(m) {
    var h = Math.floor(m / 60), mm = m % 60, ap = h < 12 ? '오전' : '오후', hh = h % 12;
    if (hh === 0) hh = 12;
    return ap + ' ' + hh + ':' + pad(mm);
  }
  function dateKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseKey(k) { var p = String(k).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function todayKey() { return dateKey(new Date()); }
  function monthKeyOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
  function fmtDateKo(k, withYear) {
    var d = parseKey(k);
    return (withYear ? d.getFullYear() + '년 ' : '') + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + WEEK[d.getDay()] + ')';
  }
  function won(n) { return Number(n || 0).toLocaleString('ko-KR') + '원'; }
  function durText(m) {
    m = Number(m || 0);
    if (m >= 60) { var h = Math.floor(m / 60), r = m % 60; return r ? h + '시간 ' + r + '분' : h + '시간'; }
    return m + '분';
  }
  function nowMin() { var d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
  function digits(v) { return String(v || '').replace(/\D/g, ''); }
  function escLines(s) { return esc(s).replace(/\n/g, '<br>'); }

  /* 유입 경로 — 매장 QR(?src=qr)처럼 붙여 들어온 값을 기억해 예약에 같이 보냅니다.
     홈 화면에 추가한 아이콘으로 열면 주소에 ?src 가 없으므로 최근 60일 값을 이어 씁니다. */
  function readSource() {
    var fromUrl = '';
    try {
      var q = new URLSearchParams(location.search).get('src') || '';
      fromUrl = String(q).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 20);
    } catch (e) { fromUrl = ''; }

    if (fromUrl) {
      try { localStorage.setItem(LS_SRC, JSON.stringify({ src: fromUrl, at: Date.now() })); } catch (e) { /* 무시 */ }
      return fromUrl;
    }

    try {
      var saved = JSON.parse(localStorage.getItem(LS_SRC) || 'null');
      if (saved && saved.src && Date.now() - Number(saved.at || 0) < 60 * 86400000) return String(saved.src);
    } catch (e) { /* 무시 */ }
    return '';
  }

  function sourceLabel(src) {
    var s = String(src || '').trim().toLowerCase();
    if (!s) return '';
    if (s === 'qr') return 'QR';
    if (s === 'insta' || s === 'instagram') return '인스타';
    if (s === 'kakao' || s === 'kakaotalk') return '카카오';
    if (s === 'naver' || s === 'blog') return '네이버';
    if (s === 'link') return '링크';
    return s;
  }

  function cancelPolicyText() {
    var h = Number(st.settings.cancel_limit_hours) || 0;
    if (h <= 0) return '예약 시간 전까지는 언제든 직접 취소할 수 있습니다.';
    if (h % 24 === 0) return '예약 취소는 방문 ' + (h / 24) + '일 전(' + h + '시간 전)까지 직접 하실 수 있습니다.';
    return '예약 취소는 방문 ' + h + '시간 전까지 직접 하실 수 있습니다.';
  }

  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.hidden = true; }, 2600);
  }

  /* ---------------- 서버 통신 ---------------- */

  function api(action, payload) {
    var body = Object.assign({ action: action }, payload || {});
    var req;
    if (IS_DEMO) {
      req = new Promise(function (resolve, reject) {
        setTimeout(function () {
          try { resolve(window.SharonDemo.handle(body.action, body)); }
          catch (e) { reject(e); }
        }, 160);
      });
    } else {
      req = fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        redirect: 'follow',
        body: JSON.stringify(body)
      }).then(function (r) {
        if (!r.ok) throw new Error('서버에 연결하지 못했어요. (' + r.status + ')');
        return r.json();
      });
    }
    return req.then(function (d) {
      if (!d || d.ok !== true) {
        var err = new Error((d && d.message) || '요청을 처리하지 못했어요.');
        err.code = d && d.error;
        throw err;
      }
      return d;
    });
  }

  /* ---------------- 단계 이동 ---------------- */

  function showStep(n) {
    [1, 2, 3, 4, 5].forEach(function (i) {
      var el = $('step' + i);
      if (el) el.hidden = i !== n;
    });
    var items = document.querySelectorAll('#stepper li');
    for (var i = 0; i < items.length; i++) {
      var s = +items[i].getAttribute('data-step');
      items[i].className = s < Math.min(n, 5) ? 'done' : (s === n ? 'on' : '');
    }
    if (n === 5) {
      for (var j = 0; j < items.length; j++) items[j].className = 'done';
    }
    $('bottomPhone').parentNode.hidden = false;
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  /* ---------------- 초기화 ---------------- */

  function init() {
    if (CFG.SALON_NAME) $('brandName').textContent = CFG.SALON_NAME;
    if (CFG.SALON_ADDRESS) $('brandAddr').textContent = CFG.SALON_ADDRESS;
    if (CFG.SALON_PHONE_TEL) {
      var tel = 'tel:' + digits(CFG.SALON_PHONE_TEL);
      $('topPhone').href = tel;
      $('bottomPhone').href = tel;
    }
    if (IS_DEMO) $('demoBadge').hidden = false;
    st.source = readSource();

    bindEvents();
    setupInstallBanner();
    setupPush();
    if (window.SharonPush && window.SharonPush.bindInstall) {
      window.SharonPush.bindInstall($('installAppBtn'));
    }
    registerServiceWorker();

    api('config').then(function (d) {
      applyConfig(d);
      $('loading').hidden = true;
      showStep(1);
    }).catch(function (e) {
      $('loading').innerHTML = '<b>예약 화면을 불러오지 못했어요.</b><br>' +
        esc(e.message || '') + '<br><br>잠시 후 다시 열어보시거나 미용실로 전화 주세요.';
    });
  }

  function applyConfig(d) {
    if (d.settings) {
      st.settings = {
        open_time: d.settings.open_time || '08:00',
        close_time: d.settings.close_time || '19:00',
        closed_weekdays: (d.settings.closed_weekdays || []).map(Number),
        slot_min: Number(d.settings.slot_min) || 30,
        cancel_limit_hours: d.settings.cancel_limit_hours == null ? 24 : Number(d.settings.cancel_limit_hours),
        confirm_message: String(d.settings.confirm_message || '')
      };
    }
    st.services = (d.services || []).filter(function (s) { return s.active !== false; });
    st.holidays = (d.holidays || []).map(function (h) { return String(h.date); });

    var policy = cancelPolicyText();
    if ($('policyNote1')) $('policyNote1').textContent = policy;
    if ($('policyNote4')) $('policyNote4').textContent = policy;
  }

  function bindEvents() {
    var genders = document.querySelectorAll('.gender');
    for (var i = 0; i < genders.length; i++) {
      genders[i].addEventListener('click', function () {
        chooseGender(this.getAttribute('data-gender'));
      });
    }

    var backs = document.querySelectorAll('[data-back]');
    for (var j = 0; j < backs.length; j++) {
      backs[j].addEventListener('click', function () {
        showStep(+this.getAttribute('data-back'));
      });
    }

    $('prevMonth').addEventListener('click', function () { shiftMonth(-1); });
    $('nextMonth').addEventListener('click', function () { shiftMonth(1); });

    $('toStep4').addEventListener('click', function () {
      if (st.time == null) return;
      renderSummary();
      showStep(4);
    });

    var form = $('bookForm');
    form.addEventListener('submit', submitBooking);

    var phone = $('cPhone');
    phone.addEventListener('input', function () {
      var pos = phone.value.length;
      var d = digits(phone.value).slice(0, 11);
      phone.value = hyphen(d);
      if (pos > phone.value.length) phone.setSelectionRange(phone.value.length, phone.value.length);
    });

    ['openLookup', 'openLookup2', 'openLookup3'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('click', openLookup);
    });
    $('lkClose').addEventListener('click', closeLookup);
    $('lookupSheet').addEventListener('click', function (e) {
      if (e.target === this) closeLookup();
    });
    $('lkSubmit').addEventListener('click', doLookup);
    $('lkQuery').addEventListener('keydown', function (e) { if (e.key === 'Enter') doLookup(); });
    $('lkResult').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-cancel]');
      if (btn) cancelBooking(btn.getAttribute('data-cancel'), btn);
    });
    $('lkPhone').addEventListener('input', function () {
      this.value = hyphen(digits(this.value).slice(0, 11));
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !$('lookupSheet').hidden) closeLookup();
    });

    $('restart').addEventListener('click', function () {
      st.gender = null; st.service = null; st.date = null; st.time = null;
      var cards = document.querySelectorAll('.choice');
      for (var k = 0; k < cards.length; k++) cards[k].classList.remove('sel');
      showStep(1);
    });
  }

  function hyphen(d) {
    if (!d) return '';
    if (d.indexOf('02') === 0) {
      if (d.length <= 2) return d;
      if (d.length <= 5) return d.slice(0, 2) + '-' + d.slice(2);
      if (d.length <= 9) return d.slice(0, 2) + '-' + d.slice(2, 5) + '-' + d.slice(5);
      return d.slice(0, 2) + '-' + d.slice(2, 5) + '-' + d.slice(5, 9) + (d.length > 9 ? d.slice(9) : '');
    }
    if (d.length <= 3) return d;
    if (d.length <= 7) return d.slice(0, 3) + '-' + d.slice(3);
    return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
  }

  /* ---------------- 1 → 2단계 ---------------- */

  function chooseGender(g) {
    st.gender = g;
    var cards = document.querySelectorAll('.choice');
    for (var i = 0; i < cards.length; i++) {
      cards[i].classList.toggle('sel', cards[i].getAttribute('data-gender') === g);
    }
    $('genderHint').textContent = g + ' ' + (g === '남자' ? '시술' : '시술') + '입니다. 가격과 걸리는 시간을 보고 골라주세요.';
    renderServices();
    showStep(2);
  }

  function renderServices() {
    var list = st.services.filter(function (s) { return s.gender === st.gender; })
      .sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });

    if (!list.length) {
      $('svcList').innerHTML = '<div class="slot-empty">등록된 시술이 없습니다.<br>미용실로 전화해 주세요.</div>';
      return;
    }

    $('svcList').innerHTML = list.map(function (s) {
      return '<button type="button" class="svc" data-id="' + esc(s.service_id) + '">' +
        '<span class="svc-main">' +
        '<span class="svc-name">' + esc(s.name) + '</span>' +
        '<span class="svc-meta">약 ' + durText(s.duration_min) + '</span>' +
        '</span>' +
        '<span class="svc-price">' + won(s.price) + '</span>' +
        '</button>';
    }).join('');

    var btns = $('svcList').querySelectorAll('.svc');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () {
        var id = this.getAttribute('data-id');
        var svc = st.services.filter(function (s) { return String(s.service_id) === id; })[0];
        if (svc) chooseService(svc);
      });
    }
  }

  function chooseService(svc) {
    st.service = svc;
    st.date = null;
    st.time = null;
    $('svcSummary').textContent = svc.name + ' · ' + won(svc.price) + ' · 약 ' + durText(svc.duration_min);
    $('slotArea').hidden = true;
    $('nextbar').hidden = true;

    var now = new Date();
    st.view = new Date(now.getFullYear(), now.getMonth(), 1);
    showStep(3);
    loadMonth(monthKeyOf(st.view), true);
  }

  /* ---------------- 3단계 · 달력 ---------------- */

  function shiftMonth(delta) {
    var n = new Date(st.view.getFullYear(), st.view.getMonth() + delta, 1);
    var thisMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    if (n < thisMonth) return;
    if (n > new Date(new Date().getFullYear(), new Date().getMonth() + 3, 1)) return;
    st.view = n;
    loadMonth(monthKeyOf(n));
  }

  function loadMonth(key, firstTime) {
    $('calGrid').innerHTML = '<div class="slot-empty" style="grid-column:1/-1">불러오는 중…</div>';
    var need = (key !== st.monthKey) || firstTime;
    var task = need ? api('month', { month: key }) : Promise.resolve(null);

    task.then(function (d) {
      if (d) {
        st.monthKey = key;
        st.month = {};
        (d.days || []).forEach(function (b) {
          if (!st.month[b.date]) st.month[b.date] = [];
          st.month[b.date].push({ time: b.time, duration_min: Number(b.duration_min) || 30 });
        });
      }
      renderCalendar();
      if (st.date) renderSlots();
    }).catch(function (e) {
      $('calGrid').innerHTML = '<div class="slot-empty" style="grid-column:1/-1">' + esc(e.message) + '</div>';
    });
  }

  function dayState(key) {
    var d = parseKey(key), t = todayKey();
    if (key < t) return 'past';
    if (st.settings.closed_weekdays.indexOf(d.getDay()) !== -1) return 'closed';
    if (st.holidays.indexOf(key) !== -1) return 'closed';
    if (st.service) {
      var slots = slotsFor(key);
      var open = slots.some(function (s) { return !s.disabled; });
      if (!open) return 'full';
    }
    return 'open';
  }

  function renderCalendar() {
    var title = $('calTitle');
    title.textContent = st.view.getFullYear() + '년 ' + (st.view.getMonth() + 1) + '월';

    var first = new Date(st.view.getFullYear(), st.view.getMonth(), 1);
    var days = new Date(st.view.getFullYear(), st.view.getMonth() + 1, 0).getDate();
    var startPad = first.getDay();
    var html = '';
    var i;

    for (i = 0; i < startPad; i++) html += '<button type="button" class="day empty" tabindex="-1" aria-hidden="true"></button>';

    for (i = 1; i <= days; i++) {
      var dt = new Date(st.view.getFullYear(), st.view.getMonth(), i);
      var key = dateKey(dt);
      var state = dayState(key);
      var cls = 'day';
      if (dt.getDay() === 0) cls += ' sun';
      if (dt.getDay() === 6) cls += ' sat';
      if (key === todayKey()) cls += ' today';
      if (key === st.date) cls += ' sel';

      var tag = '';
      var disabled = false;
      if (state === 'closed') { cls += ' closed'; tag = '휴무'; disabled = true; }
      else if (state === 'full') { cls += ' full'; tag = '마감'; disabled = true; }
      else if (state === 'past') { cls += ' closed'; disabled = true; }

      html += '<button type="button" class="' + cls + '" data-date="' + key + '" role="gridcell"' +
        (disabled ? ' disabled' : '') +
        ' aria-label="' + fmtDateKo(key) + (tag ? ' ' + tag : '') + '">' +
        '<span class="d-num">' + i + '</span>' +
        (tag ? '<span class="d-tag">' + tag + '</span>' : '') +
        '</button>';
    }

    var grid = $('calGrid');
    grid.innerHTML = html;

    var cells = grid.querySelectorAll('.day[data-date]');
    for (i = 0; i < cells.length; i++) {
      cells[i].addEventListener('click', function () {
        selectDate(this.getAttribute('data-date'));
      });
    }

    var thisMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    $('prevMonth').disabled = st.view <= thisMonth;
    $('nextMonth').disabled = st.view >= new Date(new Date().getFullYear(), new Date().getMonth() + 3, 1);
  }

  function selectDate(key) {
    st.date = key;
    st.time = null;
    $('toStep4').disabled = true;
    renderCalendar();
    renderSlots();
    $('slotArea').hidden = false;
    $('nextbar').hidden = false;
    var area = $('slotArea');
    if (area.scrollIntoView) {
      setTimeout(function () { area.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
    }
  }

  function slotsFor(key) {
    var s = st.settings;
    var open = toMin(s.open_time), close = toMin(s.close_time), step = s.slot_min || 30;
    var dur = st.service ? Number(st.service.duration_min) : step;
    var booked = st.month[key] || [];
    var isToday = key === todayKey();
    var cutoff = nowMin() + LEAD_MIN;
    var out = [];

    for (var m = open; m + dur <= close; m += step) {
      var item = { min: m, label: fmtTime(m), disabled: false, reason: '' };
      if (isToday && m < cutoff) { item.disabled = true; item.reason = '지난 시간'; }
      if (!item.disabled) {
        for (var i = 0; i < booked.length; i++) {
          var bs = toMin(booked[i].time), be = bs + Number(booked[i].duration_min);
          if (m < be && bs < m + dur) { item.disabled = true; item.reason = '예약됨'; break; }
        }
      }
      out.push(item);
    }
    return out;
  }

  function renderSlots() {
    if (!st.date) return;
    var slots = slotsFor(st.date);
    $('slotTitle').textContent = fmtDateKo(st.date, true) + ' 시간 선택';
    $('slotHint').textContent = '지금부터 ' + LEAD_MIN + '분 뒤 시간부터 예약할 수 있어요. 빗금 친 시간은 예약이 어렵습니다.';

    if (!slots.length) {
      $('slotGrid').innerHTML = '<div class="slot-empty">이 날은 예약할 수 있는 시간이 없습니다.<br>다른 날짜를 골라주세요.</div>';
      return;
    }

    $('slotGrid').innerHTML = slots.map(function (s) {
      var sel = st.time === s.min ? ' sel' : '';
      return '<button type="button" class="slot' + sel + '" data-min="' + s.min + '"' +
        (s.disabled ? ' disabled aria-label="' + esc(s.label) + ' ' + esc(s.reason) + '"' : '') + '>' +
        esc(s.label) + '</button>';
    }).join('');

    var btns = $('slotGrid').querySelectorAll('.slot');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () {
        st.time = +this.getAttribute('data-min');
        var all = $('slotGrid').querySelectorAll('.slot');
        for (var j = 0; j < all.length; j++) all[j].classList.remove('sel');
        this.classList.add('sel');
        $('toStep4').disabled = false;
        $('toStep4').textContent = fmtTime(st.time) + '로 예약하기';
      });
    }
  }

  /* ---------------- 4단계 ---------------- */

  function renderSummary() {
    if (!st.service || !st.date || st.time == null) return;
    $('summary').innerHTML =
      row('시술', st.service.name) +
      row('날짜', fmtDateKo(st.date, true)) +
      row('시간', fmtTime(st.time) + ' (약 ' + durText(st.service.duration_min) + ')') +
      row('금액', won(st.service.price));
  }

  function row(k, v) {
    return '<div class="summary-row"><span class="k">' + esc(k) + '</span><b>' + esc(v) + '</b></div>';
  }

  function submitBooking(e) {
    e.preventDefault();
    if (st.busy) return;

    var errEl = $('formError');
    errEl.hidden = true;

    var name = $('cName').value.trim();
    var phone = digits($('cPhone').value);
    var memo = $('cMemo').value.trim();
    var consent = $('cConsent').checked;

    if (!name) return showFormError('이름을 입력해 주세요.');
    if (phone.length < 9) return showFormError('연락처를 정확히 입력해 주세요. (예: 010-1234-5678)');
    if (!consent) return showFormError('개인정보 수집·이용에 동의해 주세요.');

    st.busy = true;
    var btn = $('submitBtn');
    btn.disabled = true;
    btn.textContent = '보내는 중…';

    api('create', {
      customer_name: name,
      phone: phone,
      gender: st.gender,
      service_id: st.service.service_id,
      date: st.date,
      time: fromMin(st.time),
      memo: memo,
      consent: true,
      push_id: currentPushId(),
      source: st.source
    }).then(function (d) {
      var r = d.reservation || {};
      var my = { phone: phone, name: name, reservation_id: r.reservation_id || '', at: Date.now() };
      try { localStorage.setItem(LS_MY, JSON.stringify(my)); } catch (err) { /* 무시 */ }
      showDone(r);
    }).catch(function (err) {
      if (err.code === 'SLOT_TAKEN' || err.code === 'PAST_TIME' || err.code === 'BAD_TIME') {
        showFormError(err.message);
        st.time = null;
        $('toStep4').disabled = true;
        $('toStep4').textContent = '예약자 정보 입력하기';
        showStep(3);
        loadMonth(st.monthKey, true);
        toast(err.message);
      } else {
        showFormError(err.message || '예약을 보내지 못했어요. 잠시 후 다시 시도해 주세요.');
      }
    }).then(function () {
      st.busy = false;
      btn.disabled = false;
      btn.textContent = '예약 요청 보내기';
    });
  }

  function showFormError(msg) {
    var el = $('formError');
    el.textContent = msg;
    el.hidden = false;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function showDone(r) {
    $('doneId').textContent = r.reservation_id || '—';
    $('doneStatus').textContent = '확인 대기';
    $('doneInfo').innerHTML =
      row('시술', r.service_name || (st.service && st.service.name) || '') +
      row('날짜', fmtDateKo(r.date || st.date, true)) +
      row('시간', (r.time ? fmtTime(toMin(r.time)) : fmtTime(st.time)) ) +
      row('금액', won(r.price || (st.service && st.service.price)));
    showStep(5);
  }

  /* ---------------- 내 예약 확인 ---------------- */

  function openLookup() {
    $('lkError').hidden = true;
    $('lkResult').innerHTML = '';
    var my = readMy();
    if (my && my.phone) {
      $('lkPhone').value = hyphen(String(my.phone));
      if (my.reservation_id) $('lkQuery').value = my.reservation_id;
    }
    $('lookupSheet').hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeLookup() {
    $('lookupSheet').hidden = true;
    document.body.style.overflow = '';
  }

  function doLookup() {
    var phone = digits($('lkPhone').value);
    var q = $('lkQuery').value.trim();
    var errEl = $('lkError');
    errEl.hidden = true;

    if (phone.length < 9) { errEl.textContent = '전화번호를 정확히 입력해 주세요.'; errEl.hidden = false; return; }
    if (!q) { errEl.textContent = '예약번호 또는 이름을 입력해 주세요.'; errEl.hidden = false; return; }

    var btn = $('lkSubmit');
    btn.disabled = true;
    btn.textContent = '조회 중…';
    $('lkResult').innerHTML = '';

    st.lookupPhone = phone;

    api('lookup', { phone: phone, query: q }).then(function (d) {
      var list = d.reservations || [];
      if ($('lkPolicy')) $('lkPolicy').textContent = d.cancel_policy || cancelPolicyText();

      if (!list.length) {
        $('lkResult').innerHTML = '<div class="lk-empty">일치하는 예약을 찾지 못했어요.<br>' +
          '전화번호와 예약번호(또는 이름)를 다시 확인해 주세요.</div>';
        return;
      }
      $('lkResult').innerHTML = list.map(function (r) {
        var pill = statusPill(r.status);
        var src = sourceLabel(r.source);
        var notice = r.notice
          ? '<div class="confirm-notice"><b>사장님 안내</b><span>' + escLines(r.notice) + '</span></div>'
          : '';

        var cancelArea = '';
        if (r.status !== '취소') {
          if (r.can_cancel) {
            cancelArea = '<div class="lk-cancel">' +
              '<button type="button" class="cancel-btn" data-cancel="' + esc(r.reservation_id) + '">예약 취소</button>' +
              (r.cancel_until ? '<span class="cancel-until">' + esc(r.cancel_until) + '까지 취소할 수 있어요</span>' : '') +
              '</div>';
          } else if (r.cancel_reason) {
            cancelArea = '<p class="cancel-closed">' + esc(r.cancel_reason) + '</p>';
          }
        }

        return '<div class="lk-card">' +
          '<div class="lk-top"><span class="lk-when">' + fmtDateKo(r.date) + ' ' + fmtTime(toMin(r.time)) + '</span>' + pill + '</div>' +
          '<div class="lk-what">' + esc(r.service_name) + ' · ' + won(r.price) + '</div>' +
          '<div class="lk-id">예약번호 ' + esc(r.reservation_id) + (src ? ' · ' + esc(src) + '로 예약' : '') + '</div>' +
          notice + cancelArea +
          '</div>';
      }).join('');
    }).catch(function (err) {
      errEl.textContent = err.message || '조회하지 못했어요.';
      errEl.hidden = false;
    }).then(function () {
      btn.disabled = false;
      btn.textContent = '조회하기';
    });
  }

  function statusPill(status) {
    var s = String(status || '');
    if (s === '확정') return '<span class="status-pill confirm">확정</span>';
    if (s === '취소') return '<span class="status-pill cancel">취소</span>';
    return '<span class="status-pill wait">확인 대기</span>';
  }

  /* 손님 셀프 취소 — 서버가 한 번 더 규칙을 확인하고 상태를 바꿉니다. */
  function cancelBooking(id, btn) {
    if (!id) return;
    var ok = window.confirm('이 예약을 취소할까요?\n취소하면 되돌릴 수 없고, 다시 예약하셔야 합니다.');
    if (!ok) return;

    if (btn) { btn.disabled = true; btn.textContent = '취소 중…'; }
    var errEl = $('lkError');
    errEl.hidden = true;

    api('cancel', { phone: st.lookupPhone || digits($('lkPhone').value), reservation_id: id }).then(function () {
      toast('예약을 취소했습니다.');
      doLookup();
    }).catch(function (err) {
      toast(err.message || '취소하지 못했어요.');
      doLookup();
    });
  }

  /* ---------------- 아이폰 홈 화면 추가 안내 ---------------- */

  function setupInstallBanner() {
    var el = $('installBanner');
    if (!el) return;

    var ua = navigator.userAgent || '';
    var isIOS = /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var standalone = false;
    try {
      standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
        navigator.standalone === true;
    } catch (e) { standalone = false; }

    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(LS_INSTALL) || 'null'); } catch (e) { saved = null; }

    var hidden = false;
    if (saved && saved.mode === 'never') hidden = true;
    if (saved && saved.mode === 'later' && Date.now() - Number(saved.at || 0) < 7 * 86400000) hidden = true;

    if (!isIOS || standalone || hidden) { el.hidden = true; return; }

    el.hidden = false;

    function save(mode) {
      try { localStorage.setItem(LS_INSTALL, JSON.stringify({ mode: mode, at: Date.now() })); } catch (e) { /* 무시 */ }
    }

    $('installClose').addEventListener('click', function () { el.hidden = true; save('later'); });
    $('installNever').addEventListener('click', function () { el.hidden = true; save('never'); });
  }

  /* ---------------- 웹 푸시 알림 ---------------- */

  function currentPushId() {
    try {
      return (window.SharonPush && window.SharonPush.subscriptionId()) || '';
    } catch (e) { return ''; }
  }

  function setupPush() {
    if (!window.SharonPush) return;

    window.SharonPush.bind($('pushBtn'), $('pushNote'), {});

    /* 예약을 마친 뒤 알림을 켜면, 그 예약에 알림 대상을 연결합니다. */
    window.SharonPush.bind($('pushBtn2'), $('pushNote2'), {
      note: '아래 버튼을 누르면 이 예약의 확정·취소 소식을 알림으로 받아요.',
      onText: '이 예약의 확정·취소 소식을 알림으로 받습니다.',
      onEnabled: linkPushToLast
    });
  }

  function linkPushToLast() {
    var my = readMy();
    var pushId = currentPushId();
    if (!my || !my.reservation_id || !my.phone || !pushId) return;

    api('push.attach', {
      phone: my.phone,
      reservation_id: my.reservation_id,
      push_id: pushId
    }).then(function () {
      toast('이 예약 소식을 알림으로 받을 수 있어요.');
    }).catch(function () { /* 알림 연결은 실패해도 예약에는 영향 없음 */ });
  }

  function readMy() {
    try { return JSON.parse(localStorage.getItem(LS_MY) || 'null'); }
    catch (e) { return null; }
  }

  /* ---------------- 서비스 워커 ---------------- */

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'https:' && location.hostname !== 'localhost') return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { /* 오프라인 캐시는 없어도 동작 */ });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
