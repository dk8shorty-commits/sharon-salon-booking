/* ============================================================
   샤론미용실 예약 — 데모 저장소
   ------------------------------------------------------------
   API_URL 이 비어 있을 때(데모 모드) 실제 서버 대신
   이 브라우저의 localStorage 에만 데이터를 저장합니다.
   실제 손님 정보가 아닌 연습용 데이터입니다.
   ============================================================ */
window.SharonDemo = (function () {
  'use strict';

  var K = {
    svc: 'sharon_demo_services_v1',
    cfg: 'sharon_demo_settings_v1',
    hol: 'sharon_demo_holidays_v1',
    res: 'sharon_demo_res_v1'
  };

  var SEED_SERVICES = [
    { service_id: 'M-01', gender: '남자', name: '커트', price: 15000, duration_min: 30, active: true, sort_order: 1 },
    { service_id: 'M-02', gender: '남자', name: '펌', price: 60000, duration_min: 120, active: true, sort_order: 2 },
    { service_id: 'M-03', gender: '남자', name: '염색', price: 45000, duration_min: 90, active: true, sort_order: 3 },
    { service_id: 'M-04', gender: '남자', name: '클리닉', price: 30000, duration_min: 60, active: true, sort_order: 4 },
    { service_id: 'W-01', gender: '여자', name: '커트', price: 20000, duration_min: 30, active: true, sort_order: 1 },
    { service_id: 'W-02', gender: '여자', name: '펌', price: 80000, duration_min: 150, active: true, sort_order: 2 },
    { service_id: 'W-03', gender: '여자', name: '염색', price: 60000, duration_min: 90, active: true, sort_order: 3 },
    { service_id: 'W-04', gender: '여자', name: '클리닉', price: 40000, duration_min: 60, active: true, sort_order: 4 },
    { service_id: 'W-05', gender: '여자', name: '매직', price: 100000, duration_min: 180, active: true, sort_order: 5 }
  ];

  var DEFAULT_CFG = {
    open_time: '08:00', close_time: '19:00', closed_weekdays: [3], slot_min: 30,
    cancel_limit_hours: 24,
    confirm_message: '주차 : 건물 뒤편 주차장을 이용해 주세요.\n입구 : 1층 정문으로 들어오시면 됩니다.\n예약 시간 5분 전에 도착하시면 바로 시작할 수 있어요.'
  };

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dateKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function addDays(n) { var d = new Date(); d.setDate(d.getDate() + n); return dateKey(d); }

  function read(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 저장 공간 부족 무시 */ }
  }

  function seed() {
    if (!localStorage.getItem(K.svc)) write(K.svc, SEED_SERVICES.slice());
    if (!localStorage.getItem(K.cfg)) write(K.cfg, DEFAULT_CFG);
    if (!localStorage.getItem(K.hol)) write(K.hol, []);
    if (!localStorage.getItem(K.res)) {
      write(K.res, [
        { reservation_id: 'S' + addDays(1).replace(/-/g, '').slice(2) + '-301', created_at: addDays(-1) + ' 09:12:00',
          customer_name: '김영희', phone: '01011112222', gender: '여자', service_id: 'W-02', service_name: '펌',
          price: 80000, duration_min: 120, date: addDays(1), time: '10:00', status: '확정', memo: '', source: 'qr' },
        { reservation_id: 'S' + addDays(2).replace(/-/g, '').slice(2) + '-302', created_at: addDays(-1) + ' 15:40:00',
          customer_name: '박순자', phone: '01033334444', gender: '여자', service_id: 'W-03', service_name: '염색',
          price: 60000, duration_min: 90, date: addDays(2), time: '14:00', status: '확인대기', memo: '' },
        { reservation_id: 'S' + addDays(5).replace(/-/g, '').slice(2) + '-303', created_at: addDays(-2) + ' 11:05:00',
          customer_name: '이만수', phone: '01055556666', gender: '남자', service_id: 'M-01', service_name: '커트',
          price: 15000, duration_min: 30, date: addDays(5), time: '11:00', status: '확정', memo: '', source: 'qr' }
      ]);
    }
  }

  function services() { return read(K.svc, SEED_SERVICES.slice()); }
  function settings() {
    var saved = read(K.cfg, {});
    return Object.assign({}, DEFAULT_CFG, saved || {});
  }
  function holidays() { return read(K.hol, []); }
  function reservations() { return read(K.res, []); }

  function fail(error, message) { return { ok: false, error: error, message: message }; }

  function toMin(t) { var p = String(t || '0:0').split(':'); return (+p[0]) * 60 + (+p[1] || 0); }

  /* ---------- 유입 경로·취소 규정 (실제 서버 Code.gs 와 같은 규칙) ---------- */

  function normSource(v) {
    return String(v == null ? '' : v).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 20);
  }

  function dayNumber(key) {
    var p = String(key || '').split('-');
    var y = +p[0], m = +p[1], d = +p[2];
    if (!y || !m || !d) return NaN;
    return Math.round(Date.UTC(y, m - 1, d) / 86400000);
  }

  function minutesUntil(date, time) {
    var now = new Date();
    var today = dateKey(now);
    return (dayNumber(date) - dayNumber(today)) * 1440 + toMin(time) - (now.getHours() * 60 + now.getMinutes());
  }

  function deadlineText(absMin) {
    var day = Math.floor(absMin / 1440);
    var min = absMin - day * 1440;
    var dt = new Date(day * 86400000);
    var days = ['일', '월', '화', '수', '목', '금', '토'];
    var h = Math.floor(min / 60), mm = min % 60;
    var ap = h < 12 ? '오전' : '오후';
    var hh = h % 12; if (hh === 0) hh = 12;
    return (dt.getUTCMonth() + 1) + '월 ' + dt.getUTCDate() + '일(' + days[dt.getUTCDay()] + ') ' + ap + ' ' + hh + ':' + pad(mm);
  }

  function cancelState(r, cfg) {
    if (r.status === '취소') return { can: false, code: 'ALREADY_CANCELLED', reason: '이미 취소된 예약입니다.' };
    var mins = minutesUntil(r.date, r.time);
    if (!(mins > 0)) return { can: false, code: 'PAST_RESERVATION', reason: '지난 예약은 취소할 수 없습니다.' };
    var limit = Number(cfg.cancel_limit_hours) || 0;
    if (limit > 0 && mins < limit * 60) {
      return {
        can: false,
        code: 'TOO_LATE',
        reason: '취소는 방문 ' + limit + '시간 전까지만 가능합니다. 급하시면 미용실로 전화해 주세요.'
      };
    }
    return { can: true, code: '', until: deadlineText(dayNumber(r.date) * 1440 + toMin(r.time) - limit * 60) };
  }

  function cancelPolicy(cfg) {
    var h = Number(cfg.cancel_limit_hours) || 0;
    if (h <= 0) return '예약 시간 전까지는 언제든 직접 취소할 수 있습니다.';
    if (h % 24 === 0) return '방문 ' + (h / 24) + '일 전(' + h + '시간 전)까지 직접 취소할 수 있습니다. 이후에는 미용실로 전화해 주세요.';
    return '방문 ' + h + '시간 전까지 직접 취소할 수 있습니다. 이후에는 미용실로 전화해 주세요.';
  }

  function activeOn(list, date, time, duration) {
    var s = toMin(time), e = s + Number(duration);
    return list.filter(function (r) {
      if (r.date !== date) return false;
      if (r.status === '취소') return false;
      var rs = toMin(r.time), re = rs + Number(r.duration_min);
      return s < re && rs < e;
    });
  }

  function daysInMonth(key) {
    var p = key.split('-');
    return new Date(+p[0], +p[1], 0).getDate();
  }

  function handle(action, p) {
    p = p || {};
    seed();

    if (action === 'config') {
      return {
        ok: true,
        settings: settings(),
        services: services().filter(function (s) { return s.active; }),
        holidays: holidays(),
        server_time: dateKey(new Date()) + ' ' + new Date().toTimeString().slice(0, 5)
      };
    }

    if (action === 'month') {
      var month = String(p.month || dateKey(new Date()).slice(0, 7));
      var n = daysInMonth(month), out = [], i, dk;
      for (i = 1; i <= n; i++) {
        dk = month + '-' + pad(i);
        reservations().forEach(function (r) {
          if (r.date === dk && r.status !== '취소') {
            out.push({ date: dk, time: r.time, duration_min: r.duration_min });
          }
        });
      }
      return { ok: true, month: month, days: out };
    }

    if (action === 'create') {
      var name = String(p.customer_name || '').trim();
      var phone = String(p.phone || '').replace(/\D/g, '');
      var svc = services().filter(function (s) { return s.service_id === p.service_id && s.active; })[0];
      if (!svc) return fail('SERVICE_NOT_FOUND', '시술 정보를 찾을 수 없습니다.');
      if (name.length < 1) return fail('BAD_NAME', '이름을 입력해 주세요.');
      if (phone.length < 9) return fail('BAD_PHONE', '연락처를 확인해 주세요.');
      if (p.consent !== true) return fail('NO_CONSENT', '개인정보 수집·이용에 동의해 주세요.');
      if (!p.date || !/^\d{4}-\d{2}-\d{2}$/.test(p.date)) return fail('BAD_DATE', '날짜를 선택해 주세요.');
      var cfg = settings();
      var dow = new Date(p.date.replace(/-/g, '/')).getDay();
      if (cfg.closed_weekdays.indexOf(dow) !== -1) return fail('CLOSED_DAY', '정기 휴무일입니다.');
      if (holidays().some(function (h) { return h.date === p.date; })) return fail('HOLIDAY', '휴무일입니다.');
      if (activeOn(reservations(), p.date, p.time, svc.duration_min).length) {
        return fail('SLOT_TAKEN', '방금 그 시간이 예약되었습니다. 다른 시간을 선택해 주세요.');
      }
      var all = reservations();
      var id = 'S' + p.date.replace(/-/g, '').slice(2) + '-' + (100 + Math.floor(Math.random() * 900));
      while (all.some(function (r) { return r.reservation_id === id; })) {
        id = 'S' + p.date.replace(/-/g, '').slice(2) + '-' + (100 + Math.floor(Math.random() * 900));
      }
      var row = {
        reservation_id: id,
        created_at: dateKey(new Date()) + ' ' + new Date().toTimeString().slice(0, 8),
        customer_name: name,
        phone: phone,
        gender: svc.gender,
        service_id: svc.service_id,
        service_name: svc.name,
        price: svc.price,
        duration_min: svc.duration_min,
        date: p.date,
        time: p.time,
        status: '확인대기',
        memo: String(p.memo || '').trim(),
        source: normSource(p.source),
        cancelled_by: ''
      };
      all.push(row);
      write(K.res, all);
      return { ok: true, reservation: row };
    }

    if (action === 'lookup') {
      var ph = String(p.phone || '').replace(/\D/g, '');
      var q = String(p.query || '').trim();
      if (ph.length < 9) return fail('BAD_PHONE', '전화번호를 정확히 입력해 주세요.');
      if (!q) return fail('NEED_QUERY', '예약번호 또는 이름을 입력해 주세요.');
      var found = reservations().filter(function (r) {
        return String(r.phone).replace(/\D/g, '') === ph &&
          (r.reservation_id.toUpperCase() === q.toUpperCase() || r.customer_name === q);
      }).sort(function (a, b) {
        return (b.date + b.time).localeCompare(a.date + a.time);
      });
      var cfgNow = settings();
      return {
        ok: true,
        cancel_limit_hours: Number(cfgNow.cancel_limit_hours) || 0,
        cancel_policy: cancelPolicy(cfgNow),
        reservations: found.map(function (r) {
          var cs = cancelState(r, cfgNow);
          return {
            reservation_id: r.reservation_id, date: r.date, time: r.time,
            service_name: r.service_name, price: r.price, status: r.status, created_at: r.created_at,
            source: r.source || '', cancelled_by: r.cancelled_by || '',
            can_cancel: cs.can, cancel_reason: cs.reason || '', cancel_until: cs.until || '',
            notice: r.status === '확정' ? String(cfgNow.confirm_message || '') : ''
          };
        })
      };
    }

    if (action === 'cancel') {
      var cPhone = String(p.phone || '').replace(/\D/g, '');
      var cId = String(p.reservation_id || '').trim();
      if (cPhone.length < 9) return fail('BAD_PHONE', '전화번호를 정확히 입력해 주세요.');
      if (!cId) return fail('NOT_FOUND', '예약을 찾을 수 없습니다.');

      var cList = reservations();
      var cHit = null;
      cList.forEach(function (r) {
        if (!cHit && r.reservation_id === cId && String(r.phone).replace(/\D/g, '') === cPhone) cHit = r;
      });
      if (!cHit) return fail('NOT_FOUND', '예약을 찾을 수 없습니다.');

      var cCfg = settings();
      var cs2 = cancelState(cHit, cCfg);
      if (!cs2.can) return fail(cs2.code || 'CANNOT_CANCEL', cs2.reason);

      cHit.status = '취소';
      cHit.cancelled_by = '손님';
      write(K.res, cList);
      return { ok: true, reservation_id: cHit.reservation_id, status: '취소', cancelled_by: '손님', cancel_policy: cancelPolicy(cCfg) };
    }

    /* ---------- 알림 연결 ---------- */

    if (action === 'push.attach') {
      var pPhone = String(p.phone || '').replace(/\D/g, '');
      var pId = String(p.push_id || '').trim();
      if (!pPhone || !pId) return fail('BAD_PUSH', '알림 정보를 확인할 수 없습니다.');
      var pList = reservations();
      var pHit = null;
      pList.forEach(function (r) {
        if (r.reservation_id === p.reservation_id && String(r.phone).replace(/\D/g, '') === pPhone) pHit = r;
      });
      if (!pHit) return fail('NOT_FOUND', '예약을 찾을 수 없습니다.');
      if (pHit.status === '취소') return fail('CANCELLED', '취소된 예약입니다.');
      pHit.onesignal_id = pId;
      write(K.res, pList);
      return { ok: true };
    }

    /* ---------- 관리자 (데모) ---------- */

    if (action === 'admin.login') {
      if (String(p.pin || '').length !== 4) return fail('BAD_PIN', 'PIN 4자리를 입력해 주세요.');
      if (String(p.pin) !== '0000') return fail('BAD_PIN', 'PIN이 맞지 않습니다. (데모 모드 PIN: 0000)');
      return { ok: true, token: 'demo-token', expires_in: 18000 };
    }

    if (action.indexOf('admin.') === 0) {
      if (p.token !== 'demo-token') return fail('TOKEN_EXPIRED', '다시 로그인해 주세요.');

      if (action === 'admin.data') {
        return { ok: true, reservations: reservations(), services: services(), settings: settings(), holidays: holidays() };
      }      if (action === 'admin.status') {
        var list = reservations(), hit = false;
        list.forEach(function (r) {
          if (r.reservation_id === p.reservation_id) {
            var prev = r.status;
            r.status = p.status;
            if (p.status === '취소' && prev !== '취소') r.cancelled_by = '사장님';
            if (p.status !== '취소') r.cancelled_by = '';
            hit = true;
          }
        });
        if (!hit) return fail('NOT_FOUND', '예약을 찾을 수 없습니다.');
        write(K.res, list);
        return { ok: true };
      }
      if (action === 'admin.settings') {
        var c = settings();
        if (p.open_time) c.open_time = p.open_time;
        if (p.close_time) c.close_time = p.close_time;
        if (Array.isArray(p.closed_weekdays)) c.closed_weekdays = p.closed_weekdays;
        if (p.slot_min != null) c.slot_min = Number(p.slot_min) || c.slot_min;
        if (p.cancel_limit_hours != null) c.cancel_limit_hours = Math.max(0, Math.min(168, Number(p.cancel_limit_hours) || 0));
        if (p.confirm_message != null) c.confirm_message = String(p.confirm_message).replace(/\r\n/g, '\n').trim().slice(0, 500);
        write(K.cfg, c);
        return { ok: true, settings: c };
      }
      if (action === 'admin.holiday.add') {
        var hs = holidays().filter(function (h) { return h.date !== p.date; });
        hs.push({ date: p.date, reason: p.reason || '' });
        hs.sort(function (a, b) { return a.date.localeCompare(b.date); });
        write(K.hol, hs);
        return { ok: true };
      }
      if (action === 'admin.holiday.remove') {
        write(K.hol, holidays().filter(function (h) { return h.date !== p.date; }));
        return { ok: true };
      }
      if (action === 'admin.service.save') {
        var svcs = services(), found = false;
        svcs.forEach(function (s) {
          if (s.service_id === p.service_id) {
            s.name = p.name; s.price = Number(p.price); s.duration_min = Number(p.duration_min);
            s.active = p.active !== false;
            found = true;
          }
        });
        if (!found) {
          var nextId = (p.gender === '남자' ? 'M-' : 'W-') + pad(svcs.filter(function (s) { return s.gender === p.gender; }).length + 10);
          svcs.push({
            service_id: nextId, gender: p.gender, name: p.name, price: Number(p.price),
            duration_min: Number(p.duration_min), active: true,
            sort_order: svcs.filter(function (s) { return s.gender === p.gender; }).length + 1
          });
        }
        write(K.svc, svcs);
        return { ok: true };
      }
      if (action === 'admin.service.delete') {
        var ss = services();
        ss.forEach(function (s) { if (s.service_id === p.service_id) s.active = false; });
        write(K.svc, ss);
        return { ok: true };
      }
      return fail('UNKNOWN_ACTION', '알 수 없는 요청입니다.');
    }

    return fail('UNKNOWN_ACTION', '알 수 없는 요청입니다.');
  }

  function reset() {
    [K.svc, K.cfg, K.hol, K.res].forEach(function (k) { localStorage.removeItem(k); });
  }

  return { handle: handle, reset: reset };
})();
