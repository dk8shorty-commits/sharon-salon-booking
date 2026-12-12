/* ============================================================
   샤론미용실 예약 — 사장님(관리) 화면
   PIN 인증 전에는 예약 데이터를 전혀 불러오지 않습니다.
   ============================================================ */
(function () {
  'use strict';

  var CFG = window.SHARON_CONFIG || {};
  var API_URL = String(CFG.API_URL || '').trim();
  var IS_DEMO = !API_URL;
  var WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  var TS = 'sharon_admin_token';

  /* 로그인 7일 유지 — 토큰을 localStorage 에 둡니다.
     (시크릿 모드처럼 localStorage 저장이 막힌 브라우저에서는 sessionStorage 로 대신합니다) */
  function tokenSet(v) {
    try { localStorage.setItem(TS, v); return; } catch (e) { /* 무시 */ }
    try { sessionStorage.setItem(TS, v); } catch (e) { /* 무시 */ }
  }
  function tokenGet() {
    try { var v = localStorage.getItem(TS); if (v) return v; } catch (e) { /* 무시 */ }
    try { return sessionStorage.getItem(TS) || ''; } catch (e) { /* 무시 */ }
    return '';
  }
  function tokenClear() {
    try { localStorage.removeItem(TS); } catch (e) { /* 무시 */ }
    try { sessionStorage.removeItem(TS); } catch (e) { /* 무시 */ }
  }

  var st = {
    token: '',
    pin: '',
    busy: false,
    filter: '확인대기',
    dateFilter: '',
    tab: 'res',
    gender: '남자',
    reservations: [],
    services: [],
    settings: { open_time: '08:00', close_time: '19:00', closed_weekdays: [3], slot_min: 30, cancel_limit_hours: 24, confirm_message: '' },
    holidays: [],
    closed: [3]
  };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toMin(hhmm) { var p = String(hhmm || '0:0').split(':'); return (+p[0]) * 60 + (+p[1] || 0); }
  function fmtTime(t) {
    var m = /^\d{1,2}:\d{2}$/.test(String(t)) ? toMin(t) : Number(t) || 0;
    var h = Math.floor(m / 60), mm = m % 60, ap = h < 12 ? '오전' : '오후', hh = h % 12;
    if (hh === 0) hh = 12;
    return ap + ' ' + hh + ':' + pad(mm);
  }
  function fmtDateKo(k) {
    if (!k) return '';
    var p = String(k).split('-');
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + WEEK[d.getDay()] + ')';
  }
  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function won(n) { return Number(n || 0).toLocaleString('ko-KR') + '원'; }
  function durText(m) {
    m = Number(m || 0);
    if (m >= 60) { var h = Math.floor(m / 60), r = m % 60; return r ? h + '시간 ' + r + '분' : h + '시간'; }
    return m + '분';
  }
  function digits(v) { return String(v || '').replace(/\D/g, ''); }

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

  function limitLabel(h) {
    h = Number(h) || 0;
    if (h === 0) return '방문 전까지 언제든';
    if (h % 24 === 0) return h / 24 + '일 전 (' + h + '시간)';
    return h + '시간 전';
  }

  function cancelPolicyText() {
    var h = Number(st.settings.cancel_limit_hours) || 0;
    if (h <= 0) return '손님은 예약 시간 전까지 언제든 직접 취소할 수 있습니다.';
    if (h % 24 === 0) return '손님은 방문 ' + (h / 24) + '일 전(' + h + '시간 전)까지 직접 취소할 수 있습니다.';
    return '손님은 방문 ' + h + '시간 전까지 직접 취소할 수 있습니다.';
  }

  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.hidden = true; }, 2400);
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
        }, 140);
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
        err.data = d;
        throw err;
      }
      return d;
    });
  }

  function admin(action, payload) {
    return api(action, Object.assign({ token: st.token }, payload || {}));
  }

  /* ---------------- PIN 화면 ---------------- */

  function showPin(msg) {
    $('adminApp').hidden = true;
    $('bootScreen').hidden = true;
    $('pinScreen').hidden = false;
    $('pinMsg').textContent = msg || '';
    st.pin = '';
    updateDots();
    if (!lockTimer) setKeypadEnabled(true);
  }

  function updateDots() {
    var dots = $('pinDots').children;
    for (var i = 0; i < dots.length; i++) dots[i].className = i < st.pin.length ? 'on' : '';
  }

  function pressKey(k) {
    if (lockTimer) return;
    if (k === 'clear') { st.pin = ''; updateDots(); $('pinMsg').textContent = ''; return; }
    if (k === 'close') { location.href = './index.html'; return; }
    if (st.pin.length >= 4) return;
    st.pin += k;
    updateDots();
    if (st.pin.length === 4) setTimeout(submitPin, 120);
  }

  function setKeypadEnabled(on) {
    var btns = document.querySelectorAll('#keypad button');
    for (var i = 0; i < btns.length; i++) btns[i].disabled = !on;
  }

  var lockTimer = null;

  function submitPin() {
    if (st.busy) return;
    st.busy = true;
    setKeypadEnabled(false);
    $('pinMsg').textContent = '';

    api('admin.login', { pin: st.pin }).then(function (d) {
      st.token = d.token || '';
      tokenSet(st.token);
      st.pin = '';
      updateDots();
      enterAdmin();
    }).catch(function (err) {
      st.pin = '';
      updateDots();
      if (err.code === 'LOCKED' && err.data && err.data.retry_after_sec) {
        startLock(Number(err.data.retry_after_sec) || 300);
      } else if (err.code === 'BAD_PIN') {
        var left = err.data && err.data.attempts_left;
        $('pinMsg').textContent = 'PIN이 맞지 않습니다.' + (left ? ' ' + left + '번 더 틀리면 잠깁니다.' : '');
        setKeypadEnabled(true);
      } else if (err.code === 'NO_PIN_CONFIGURED') {
        $('pinMsg').textContent = '관리자 PIN이 아직 설정되지 않았습니다.';
      } else {
        $('pinMsg').textContent = err.message || '로그인하지 못했어요.';
        setKeypadEnabled(true);
      }
    }).then(function () {
      st.busy = false;
      if (!lockTimer && $('adminApp').hidden) setKeypadEnabled(true);
    });
  }

  function startLock(sec) {
    var until = Date.now() + sec * 1000;
    setKeypadEnabled(false);
    clearInterval(lockTimer);
    lockTimer = setInterval(function () {
      var left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      if (left <= 0) {
        clearInterval(lockTimer); lockTimer = null;
        setKeypadEnabled(true);
        $('pinMsg').textContent = '다시 입력할 수 있습니다.';
        return;
      }
      var m = Math.floor(left / 60), s = left % 60;
      $('pinMsg').textContent = 'PIN을 5번 틀려 잠겼습니다. ' + m + '분 ' + pad(s) + '초 뒤에 다시 시도해 주세요.';
    }, 500);
  }

  /* ---------------- 관리 화면 진입 ---------------- */

  function enterAdmin() {
    $('pinScreen').hidden = true;
    $('bootScreen').hidden = true;
    $('adminApp').hidden = false;
    $('todayLine').textContent = '오늘 ' + fmtDateKo(todayKey());
    bindAdminPush(); /* PIN 인증 후에만 관리자 알림을 켈 수 있습니다. */
    loadData().then(function () {
      if (st.holidays.length === 0 && IS_DEMO) { /* 데모: 그대로 */ }
    });
  }

  var adminPushBound = false;

  function bindAdminPush() {
    if (adminPushBound || !window.SharonPush) return;
    adminPushBound = true;
    if (window.SharonPush.bindInstall) {
      window.SharonPush.bindInstall($('installAppBtn'));
    }
    window.SharonPush.bind($('adminPushBtn'), $('adminPushNote'), {
      tags: { role: 'admin' },
      note: '알림을 켜면 새 예약이 들어올 때 바로 알려드려요.',
      onText: '새 예약이 들어오면 이 기기로 알려드립니다.'
    });
  }

  function loadData() {
    return admin('admin.data').then(function (d) {
      st.reservations = d.reservations || [];
      st.services = d.services || [];
      st.settings = d.settings || st.settings;
      st.holidays = d.holidays || [];
      st.closed = (st.settings.closed_weekdays || []).map(Number);
      renderAll();
    }).catch(function (err) {
      if (err.code === 'TOKEN_EXPIRED' || err.code === 'UNAUTHORIZED') {
        st.token = '';
        tokenClear();
        showPin('다시 로그인해 주세요.');
      } else {
        $('resList').innerHTML = '<div class="empty">' + esc(err.message) + '</div>';
      }
    });
  }

  function renderAll() {
    renderReservations();
    renderSettings();
    renderHolidays();
    renderServices();
  }

  /* ---------------- 예약 관리 ---------------- */

  function sortReservations(list) {
    var today = todayKey();
    var upcoming = list.filter(function (r) { return r.date >= today; })
      .sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); });
    var past = list.filter(function (r) { return r.date < today; })
      .sort(function (a, b) { return (b.date + b.time).localeCompare(a.date + a.time); });
    return { upcoming: upcoming, past: past };
  }

  function renderReservations() {
    var base = st.dateFilter
      ? st.reservations.filter(function (r) { return r.date === st.dateFilter; })
      : st.reservations.slice();

    var counts = { '확인대기': 0, '확정': 0, '취소': 0, '전체': base.length };
    base.forEach(function (r) {
      if (counts[r.status] != null) counts[r.status]++;
    });
    var cntEls = document.querySelectorAll('.cnt');
    for (var i = 0; i < cntEls.length; i++) {
      var key = cntEls[i].getAttribute('data-cnt');
      cntEls[i].textContent = key === '전체' ? counts['전체'] : (counts[key] || 0);
    }

    renderSourceStats();

    var list = st.filter === '전체' ? base.slice()
      : base.filter(function (r) { return r.status === st.filter; });
    var s = sortReservations(list);

    var html = '';
    if (st.filter === '취소' && list.length) {
      html += '<div class="purge-bar"><button type="button" class="btn-s del" id="purgeCancelledBtn">🗑️ 취소된 예약 ' + list.length + '건 모두 삭제</button></div>';
    }
    if (!s.upcoming.length && !s.past.length) {
      html += '<div class="empty">' + (st.filter === '확인대기' ? '확인 대기 중인 예약이 없습니다.' : '해당하는 예약이 없습니다.') + '</div>';
    } else {
      if (s.upcoming.length) html += s.upcoming.map(card).join('');
      if (s.past.length) {
        html += '<div class="section-h">지난 예약</div>' + s.past.map(card).join('');
      }
    }
    $('resList').innerHTML = html;
    bindCardButtons();
  }

  /* 유입 경로별 건수 — QR 포스터를 붙인 뒤 몇 건이 들어오는지 바로 보입니다. */
  function renderSourceStats() {
    var el = $('srcStats');
    if (!el) return;
    if (!st.reservations.length) { el.innerHTML = ''; return; }

    var counts = {};
    st.reservations.forEach(function (r) {
      var k = r.source ? sourceLabel(r.source) : '직접';
      counts[k] = (counts[k] || 0) + 1;
    });

    var keys = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
    el.innerHTML = '<b>유입 경로</b>' + keys.map(function (k) {
      return '<span class="src-pill">' + esc(k) + ' ' + counts[k] + '</span>';
    }).join('');
  }

  function card(r) {
    var cls = r.status === '확정' ? 'confirm' : (r.status === '취소' ? 'cancel' : 'wait');
    var pill = r.status === '확정' ? '<span class="status-pill confirm">확정</span>'
      : (r.status === '취소' ? '<span class="status-pill cancel">취소</span>'
        : '<span class="status-pill wait">확인 대기</span>');
    var actions = '<a class="btn-s call" href="tel:' + esc(digits(r.phone)) + '">📞 전화</a>';
    if (r.status !== '확정') actions += '<button type="button" class="btn-s ok" data-act="confirm" data-id="' + esc(r.reservation_id) + '">확정</button>';
    if (r.status !== '취소') actions += '<button type="button" class="btn-s no" data-act="cancel" data-id="' + esc(r.reservation_id) + '">취소</button>';
    if (r.status === '취소') actions += '<button type="button" class="btn-s del" data-act="delete" data-id="' + esc(r.reservation_id) + '">🗑️ 삭제</button>';

    var src = r.source ? '<span class="src-badge">' + esc(sourceLabel(r.source)) + '</span>' : '';
    var who = r.status === '취소' && r.cancelled_by === '손님' ? '<span class="cancel-tag">손님 직접 취소</span>' : '';

    return '<article class="res-card ' + cls + '">' +
      '<div class="res-top"><div class="res-when">' + fmtDateKo(r.date) + '<small>' + fmtTime(r.time) + '</small></div>' + pill + '</div>' +
      '<div class="res-who"><b>' + esc(r.customer_name) + '</b> · ' + esc(r.gender) + src + who + '</div>' +
      '<div class="res-meta">' + esc(r.service_name) + ' · ' + won(r.price) + ' · 약 ' + durText(r.duration_min) +
      ' · ' + esc(r.reservation_id) + '</div>' +
      (r.memo ? '<div class="res-meta">요청: ' + esc(r.memo) + '</div>' : '') +
      '<div class="res-actions">' + actions + '</div>' +
      '</article>';
  }

  function bindCardButtons() {
    var btns = $('resList').querySelectorAll('button[data-act]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () {
        var act = this.getAttribute('data-act');
        var id = this.getAttribute('data-id');
        if (act === 'delete') {
          if (!confirm('이 취소된 예약을 목록에서 완전히 삭제할까요?')) return;
          var btn = this; btn.disabled = true;
          admin('admin.reservation.delete', { reservation_id: id }).then(function () {
            toast('삭제했습니다.');
            return loadData();
          }).catch(function (err) {
            toast(err.code === 'UNKNOWN_ACTION' ? 'Apps Script(Code.gs) 재배포가 필요해요.' : (err.message || '삭제하지 못했어요.'));
            btn.disabled = false;
          });
          return;
        }
        var status = act === 'confirm' ? '확정' : '취소';
        if (status === '취소' && !confirm('이 예약을 취소로 바꿀까요?\n손님께 취소로 안내됩니다.')) return;
        this.disabled = true;
        admin('admin.status', { reservation_id: id, status: status }).then(function () {
          toast(status + '으로 바꿨습니다.');
          return loadData();
        }).catch(function (err) {
          toast(err.message || '변경하지 못했어요.');
          loadData();
        });
      });
    }
    var purgeBtn = $('purgeCancelledBtn');
    if (purgeBtn) {
      purgeBtn.addEventListener('click', function () {
        var msg = st.dateFilter
          ? (fmtDateKo(st.dateFilter) + '의 취소된 예약을 모두 삭제할까요?')
          : '취소된 예약을 모두 삭제할까요?';
        if (!confirm(msg)) return;
        purgeBtn.disabled = true;
        admin('admin.reservation.purgeCancelled', { date: st.dateFilter }).then(function (res) {
          toast((res.deleted || 0) + '건 삭제했습니다.');
          return loadData();
        }).catch(function (err) {
          toast(err.code === 'UNKNOWN_ACTION' ? 'Apps Script(Code.gs) 재배포가 필요해요.' : (err.message || '삭제하지 못했어요.'));
          purgeBtn.disabled = false;
        });
      });
    }
  }

  /* ---------------- 영업·휴무 ---------------- */

  function renderSettings() {
    fillTimes($('openTime'), st.settings.open_time);
    fillTimes($('closeTime'), st.settings.close_time);

    var wds = document.querySelectorAll('#weekRow .wd');
    for (var i = 0; i < wds.length; i++) {
      var dow = Number(wds[i].getAttribute('data-dow'));
      wds[i].classList.toggle('on', st.closed.indexOf(dow) !== -1);
    }

    renderNoticeSettings();
  }

  /* 안내·취소 탭 */
  function renderNoticeSettings() {
    var msgEl = $('confirmMessage');
    if (msgEl && !msgEl._editing) {
      msgEl.value = String(st.settings.confirm_message || '');
      updateMsgCount();
    }

    var sel = $('cancelLimit');
    if (sel) {
      var cur = Number(st.settings.cancel_limit_hours);
      if (isNaN(cur)) cur = 24;
      var opts = [0, 1, 2, 3, 6, 12, 24, 48, 72, 168];
      if (opts.indexOf(cur) === -1) opts.push(cur);
      opts.sort(function (a, b) { return a - b; });
      sel.innerHTML = opts.map(function (h) {
        return '<option value="' + h + '"' + (h === cur ? ' selected' : '') + '>' + limitLabel(h) + '</option>';
      }).join('');
    }

    if ($('cancelPreview')) $('cancelPreview').textContent = cancelPolicyText();
  }

  function updateMsgCount() {
    if ($('msgCount')) $('msgCount').textContent = String(($('confirmMessage').value || '').length);
  }

  function fillTimes(sel, value) {
    var html = '';
    for (var m = 0; m < 24 * 60; m += 30) {
      var t = pad(Math.floor(m / 60)) + ':' + pad(m % 60);
      html += '<option value="' + t + '"' + (t === value ? ' selected' : '') + '>' + fmtTime(m) + '</option>';
    }
    html += '<option value="24:00"' + (value === '24:00' ? ' selected' : '') + '>오후 12:00</option>';
    sel.innerHTML = html;
  }

  function renderHolidays() {
    var list = st.holidays.slice().sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    if (!list.length) {
      $('holidayList').innerHTML = '<p class="hint" style="margin-top:12px">등록된 추가 휴무일이 없습니다.</p>';
      return;
    }
    $('holidayList').innerHTML = list.map(function (h) {
      return '<div class="hol-row">' +
        '<div><span class="hol-date">' + esc(String(h.date)) + '</span>' +
        (h.reason ? '<span class="hol-reason">' + esc(h.reason) + '</span>' : '') + '</div>' +
        '<button type="button" class="hol-del" data-date="' + esc(h.date) + '">삭제</button>' +
        '</div>';
    }).join('');

    var btns = $('holidayList').querySelectorAll('.hol-del');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () {
        var date = this.getAttribute('data-date');
        if (!confirm(date + ' 휴무일을 삭제할까요?')) return;
        this.disabled = true;
        admin('admin.holiday.remove', { date: date }).then(function () {
          toast('휴무일을 삭제했습니다.');
          return loadData();
        }).catch(function (err) { toast(err.message); });
      });
    }
  }

  /* ---------------- 시술·가격 ---------------- */

  var DURS = [15, 30, 45, 60, 90, 120, 150, 180, 210, 240];

  function durOptions(value) {
    return DURS.map(function (d) {
      return '<option value="' + d + '"' + (Number(value) === d ? ' selected' : '') + '>' + durText(d) + '</option>';
    }).join('');
  }

  function renderServices() {
    var list = st.services.filter(function (s) { return s.gender === st.gender; })
      .sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });

    if (!list.length) {
      $('svcEditList').innerHTML = '<div class="empty">등록된 시술이 없습니다. 아래에서 추가해 주세요.</div>';
    } else {
      $('svcEditList').innerHTML = list.map(function (s) {
        return '<div class="svc-edit' + (s.active === false ? ' off' : '') + '" data-id="' + esc(s.service_id) + '">' +
          '<div class="row-name">' +
          '<div><label class="mini">시술 이름</label><input type="text" data-f="name" value="' + esc(s.name) + '" maxlength="20"></div>' +
          '<div><label class="mini">가격(원)</label><input type="number" data-f="price" value="' + esc(s.price) + '" min="0" step="1000" inputmode="numeric"></div>' +
          '</div>' +
          '<div class="row">' +
          '<div><label class="mini">소요시간</label><select data-f="duration_min">' + durOptions(s.duration_min) + '</select></div>' +
          '<div><label class="mini">상태</label>' +
          '<select data-f="active"><option value="1"' + (s.active !== false ? ' selected' : '') + '>사용 중</option>' +
          '<option value="0"' + (s.active === false ? ' selected' : '') + '>숨김</option></select></div>' +
          '</div>' +
          '<div class="actions">' +
          '<button type="button" class="btn-s ok" data-act="save">저장</button>' +
          '<button type="button" class="btn-s no" data-act="del">' + (s.active === false ? '숨김' : '삭제') + '</button>' +
          '</div>' +
          '</div>';
      }).join('');
    }

    $('newDur').innerHTML = durOptions(60);

    var cards = $('svcEditList').querySelectorAll('.svc-edit');
    for (var i = 0; i < cards.length; i++) {
      (function (card) {
        var save = card.querySelector('[data-act="save"]');
        var del = card.querySelector('[data-act="del"]');
        save.addEventListener('click', function () {
          saveService(card);
        });
        del.addEventListener('click', function () {
          if (!confirm('이 시술을 예약 화면에서 숨길까요?\n지난 예약 기록은 그대로 남습니다.')) return;
          admin('admin.service.delete', { service_id: card.getAttribute('data-id') }).then(function () {
            toast('시술을 숨겼습니다.');
            return loadData();
          }).catch(function (err) { toast(err.message); });
        });
      })(cards[i]);
    }
  }

  function saveService(card) {
    var name = card.querySelector('[data-f="name"]').value.trim();
    var price = Number(card.querySelector('[data-f="price"]').value);
    var dur = Number(card.querySelector('[data-f="duration_min"]').value);
    var active = card.querySelector('[data-f="active"]').value === '1';
    if (!name) { toast('시술 이름을 입력해 주세요.'); return; }
    if (!(price >= 0) || isNaN(price)) { toast('가격을 확인해 주세요.'); return; }
    admin('admin.service.save', {
      service_id: card.getAttribute('data-id'),
      gender: st.gender,
      name: name,
      price: price,
      duration_min: dur,
      active: active
    }).then(function () {
      toast('저장했습니다.');
      return loadData();
    }).catch(function (err) { toast(err.message); });
  }

  /* ---------------- 이벤트 ---------------- */

  function bind() {
    var keys = document.querySelectorAll('#keypad button');
    for (var i = 0; i < keys.length; i++) {
      keys[i].addEventListener('click', function () {
        pressKey(this.getAttribute('data-key'));
      });
    }
    document.addEventListener('keydown', function (e) {
      if ($('pinScreen').hidden) return;
      if (/^[0-9]$/.test(e.key)) pressKey(e.key);
      else if (e.key === 'Backspace') pressKey('clear');
    });

    var tabs = document.querySelectorAll('.tab');
    for (var j = 0; j < tabs.length; j++) {
      tabs[j].addEventListener('click', function () {
        st.tab = this.getAttribute('data-tab');
        for (var k = 0; k < tabs.length; k++) tabs[k].classList.toggle('on', tabs[k] === this);
        ['res', 'hours', 'svc', 'notice'].forEach(function (t) {
          $('panel-' + t).hidden = t !== st.tab;
        });
        window.scrollTo({ top: 0 });
      });
    }

    var chips = document.querySelectorAll('#resChips .chip');
    for (var c = 0; c < chips.length; c++) {
      chips[c].addEventListener('click', function () {
        st.filter = this.getAttribute('data-filter');
        for (var k = 0; k < chips.length; k++) chips[k].classList.toggle('on', chips[k] === this);
        renderReservations();
      });
    }

    function syncDateButtons() {
      var today = todayKey();
      $('resDateToday').classList.toggle('on', st.dateFilter === today);
      $('resDateAll').classList.toggle('on', !st.dateFilter);
    }
    $('resDateFilter').addEventListener('change', function () {
      st.dateFilter = this.value || '';
      syncDateButtons();
      renderReservations();
    });
    $('resDateToday').addEventListener('click', function () {
      var today = todayKey();
      st.dateFilter = today;
      $('resDateFilter').value = today;
      syncDateButtons();
      renderReservations();
    });
    $('resDateAll').addEventListener('click', function () {
      st.dateFilter = '';
      $('resDateFilter').value = '';
      syncDateButtons();
      renderReservations();
    });

    $('saveHours').addEventListener('click', function () {
      var open = $('openTime').value, close = $('closeTime').value;
      if (toMin(close) <= toMin(open)) { toast('종료 시간이 시작보다 늦어야 합니다.'); return; }
      var btn = this; btn.disabled = true;
      admin('admin.settings', { open_time: open, close_time: close }).then(function () {
        toast('영업시간을 저장했습니다.');
        return loadData();
      }).catch(function (err) { toast(err.message); }).then(function () { btn.disabled = false; });
    });

    $('saveClosed').addEventListener('click', function () {
      var btn = this; btn.disabled = true;
      admin('admin.settings', { closed_weekdays: st.closed.slice() }).then(function () {
        toast('휴무 요일을 저장했습니다.');
        return loadData();
      }).catch(function (err) { toast(err.message); }).then(function () { btn.disabled = false; });
    });

    var wds = document.querySelectorAll('#weekRow .wd');
    for (var w = 0; w < wds.length; w++) {
      wds[w].addEventListener('click', function () {
        var dow = Number(this.getAttribute('data-dow'));
        var idx = st.closed.indexOf(dow);
        if (idx === -1) st.closed.push(dow); else st.closed.splice(idx, 1);
        this.classList.toggle('on');
      });
    }

    $('addHoliday').addEventListener('click', function () {
      var date = $('holDate').value;
      if (!date) { toast('날짜를 선택해 주세요.'); return; }
      var btn = this; btn.disabled = true;
      admin('admin.holiday.add', { date: date, reason: $('holReason').value.trim() }).then(function () {
        toast(fmtDateKo(date) + ' 휴무일로 등록했습니다.');
        $('holDate').value = ''; $('holReason').value = '';
        return loadData();
      }).catch(function (err) { toast(err.message); }).then(function () { btn.disabled = false; });
    });

    var segBtns = document.querySelectorAll('#svcGender button');
    for (var s = 0; s < segBtns.length; s++) {
      segBtns[s].addEventListener('click', function () {
        st.gender = this.getAttribute('data-gender');
        for (var k = 0; k < segBtns.length; k++) segBtns[k].classList.toggle('on', segBtns[k] === this);
        renderServices();
      });
    }

    $('addSvc').addEventListener('click', function () {
      var name = $('newName').value.trim();
      var price = Number($('newPrice').value);
      var dur = Number($('newDur').value);
      if (!name) { toast('시술 이름을 입력해 주세요.'); return; }
      if (!(price >= 0) || isNaN(price)) { toast('가격을 입력해 주세요.'); return; }
      var btn = this; btn.disabled = true;
      admin('admin.service.save', {
        gender: st.gender, name: name, price: price, duration_min: dur, active: true
      }).then(function () {
        toast('시술을 추가했습니다.');
        $('newName').value = ''; $('newPrice').value = '';
        return loadData();
      }).catch(function (err) { toast(err.message); }).then(function () { btn.disabled = false; });
    });

    $('lockBtn').addEventListener('click', doLogout);
    $('logoutBtn').addEventListener('click', doLogout);

    /* 안내·취소 탭 */
    var msgEl = $('confirmMessage');
    if (msgEl) {
      msgEl.addEventListener('input', function () {
        this._editing = true;
        updateMsgCount();
      });
    }

    if ($('saveMessage')) {
      $('saveMessage').addEventListener('click', function () {
        var btn = this;
        var text = $('confirmMessage').value;
        btn.disabled = true;
        admin('admin.settings', { confirm_message: text }).then(function (d) {
          if (d && d.settings) st.settings = d.settings;
          $('confirmMessage')._editing = false;
          toast('확정 안내 문구를 저장했습니다.');
          return loadData();
        }).catch(function (err) { toast(err.message || '저장하지 못했어요.'); })
          .then(function () { btn.disabled = false; });
      });
    }

    if ($('saveCancel')) {
      $('saveCancel').addEventListener('click', function () {
        var btn = this;
        var h = Number($('cancelLimit').value);
        btn.disabled = true;
        admin('admin.settings', { cancel_limit_hours: h }).then(function (d) {
          if (d && d.settings) st.settings = d.settings;
          toast('취소 규정을 저장했습니다.');
          return loadData();
        }).catch(function (err) { toast(err.message || '저장하지 못했어요.'); })
          .then(function () { btn.disabled = false; });
      });
    }
  }

  function doLogout() {
    if (st.token) admin('admin.logout').catch(function () { /* 무시 */ });
    st.token = '';
    tokenClear();
    st.pin = '';
    $('adminApp').hidden = true;
    showPin('잠갔습니다. 다시 이용하려면 PIN을 입력해 주세요.');
  }

  /* ---------------- 시작 ---------------- */

  function init() {
    bind();

    if (IS_DEMO) {
      $('pinFoot').innerHTML = '데모 모드입니다. PIN은 <b>0000</b>을 입력해 보세요.<br>(실제 배포 후에는 서버에서 확인합니다)';
    } else {
      $('pinFoot').textContent = 'PIN을 5번 틀리면 5분 동안 잠깁니다.';
    }

    /* 예전 버전이 sessionStorage 에 남긴 토큰도 tokenGet() 이 그대로 읽습니다. */
    var saved = tokenGet();

    if (saved) {
      st.token = saved;
      admin('admin.data').then(function (d) {
        st.reservations = d.reservations || [];
        st.services = d.services || [];
        st.settings = d.settings || st.settings;
        st.holidays = d.holidays || [];
        st.closed = (st.settings.closed_weekdays || []).map(Number);
        $('bootScreen').hidden = true;
        $('adminApp').hidden = false;
        $('pinScreen').hidden = true;
        $('todayLine').textContent = '오늘 ' + fmtDateKo(todayKey());
        bindAdminPush();
        renderAll();
      }).catch(function () {
        st.token = '';
        tokenClear();
        showPin('');
      });
    } else {
      showPin('');
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
