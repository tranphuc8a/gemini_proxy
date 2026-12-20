/* insights.js — "báo cáo thông minh": tự rút ra nhận xét từ sổ, KHÔNG cần mạng hay AI.

     analyze(doc, per, today) → {
       summary, cmp, baseline, savingsRate, forecast, moves, anomalies, bigDays, subscriptions,
       merchants, noSpend, budgets, score, highlights, figures }

   - highlights: danh sách câu nhận xét đã xếp theo mức quan trọng (cảnh báo trước), giao diện chỉ việc vẽ.
   - figures: bản tóm tắt bằng TÊN (không id, không số dư tài khoản) — thứ duy nhất được gửi đi nếu
     người dùng bấm "AI viết nhận xét" (POST /ai/spending/report).

   Mọi con số là số nguyên đồng lấy từ ledger.effects (phần CỦA TÔI trong khoản chia), nên khớp với
   các bảng khác của trang Báo cáo. Thuần: không DOM, không storage; `today` do người gọi đưa vào. */
(function (root) {
  "use strict";
  var QL = root.QL || (root.QL = {});

  var BASE_PERIODS = 3;           // so với trung bình 3 kỳ liền trước
  var MOVE_MIN = 100000;          // thay đổi nhỏ hơn 100k không đáng nhắc
  var MOVE_PCT = 25;              // …hoặc dưới 25%
  var ANOMALY_FACTOR = 3;         // gấp 3 lần mức thường của danh mục
  var ANOMALY_MIN = 200000;
  var SUB_MONTHS = 3;             // lặp ≥ 3 tháng liền thì coi là định kỳ

  function fmt(n) { return QL.money.format(n); }
  function pct(x, y) { return y ? Math.round((x - y) * 1000 / y) / 10 : null; }
  function pctText(p) { return String(Math.abs(p)).replace(".", ",") + "%"; }
  function median(list) {
    if (!list.length) return 0;
    var a = list.slice().sort(function (x, y) { return x - y; }), m = a.length >> 1;
    return a.length % 2 ? a[m] : Math.round((a[m - 1] + a[m]) / 2);
  }
  function catName(doc, id) { var c = QL.model.find(doc.categories, id); return c ? c.name : (id ? "(đã xoá)" : "Chưa phân loại"); }

  /** Trung bình của `n` kỳ liền trước (chỉ tính những kỳ đã có dữ liệu trong sổ). */
  function baseline(doc, per, today, n) {
    var L = QL.ledger, D = QL.dates;
    if (per.kind === "all") return null;
    var first = L.firstDate(doc), used = 0, expense = 0, income = 0, byCategory = {}, p = per;
    for (var i = 0; i < n; i++) {
      p = D.shift(p, -1);
      if (!first || p.to < first) break;
      var s = L.periodSummary(doc, p, today);
      used++; expense += s.expense; income += s.income;
      Object.keys(s.byCategory).forEach(function (c) { byCategory[c] = (byCategory[c] || 0) + s.byCategory[c]; });
    }
    if (!used) return null;
    Object.keys(byCategory).forEach(function (c) { byCategory[c] = Math.round(byCategory[c] / used); });
    return { periods: used, expense: Math.round(expense / used), income: Math.round(income / used), byCategory: byCategory };
  }

  /** Kỳ đang diễn ra: ước lượng chi tới cuối kỳ theo nhịp hiện tại. */
  function forecast(sum, per, today) {
    var D = QL.dates;
    if (per.kind === "all" || today < per.from || today >= per.to) return null;
    var total = D.diffDays(per.from, per.to) + 1, elapsed = D.diffDays(per.from, today) + 1;
    if (elapsed < 3 || !sum.expense) return null;                       // quá ít ngày thì đoán chỉ gây nhiễu
    return { elapsed: elapsed, total: total, left: total - elapsed, expense: Math.round(sum.expense / elapsed * total) };
  }

  /** Danh mục tăng / giảm mạnh so với mức thường (trung bình 3 kỳ; không có thì kỳ trước). */
  function moves(doc, sum, base, cmp) {
    var ref = base ? base.byCategory : (cmp ? cmp.previous.byCategory : null), out = [];
    if (!ref) return out;
    var ids = {};
    Object.keys(sum.byCategory).forEach(function (c) { ids[c] = 1; });
    Object.keys(ref).forEach(function (c) { ids[c] = 1; });
    Object.keys(ids).forEach(function (c) {
      var now = sum.byCategory[c] || 0, was = ref[c] || 0, delta = now - was, p = pct(now, was);
      if (Math.abs(delta) < MOVE_MIN) return;
      if (p !== null && Math.abs(p) < MOVE_PCT) return;
      out.push({ categoryId: c, name: catName(doc, c), amount: now, base: was, delta: delta, pct: p });
    });
    return out.sort(function (a, b) { return Math.abs(b.delta) - Math.abs(a.delta); });
  }

  /** Khoản chi lớn bất thường: gấp ≥ 3 lần mức giữa (median) của cùng danh mục trong 180 ngày trước kỳ. */
  function anomalies(doc, per, today) {
    var L = QL.ledger, D = QL.dates, me = (doc.settings && doc.settings.meId) || "p_me";
    var since = D.addDays(per.kind === "all" ? today : per.from, -180), hist = {}, inPer = [];
    doc.transactions.forEach(function (tx) {
      var sp = L.effects(tx, me).spend;
      if (!sp) return;
      var c = tx.categoryId || "";
      if (tx.date >= per.from && tx.date <= per.to) inPer.push({ tx: tx, amount: sp, categoryId: c });
      else if (tx.date >= since && tx.date < per.from) (hist[c] || (hist[c] = [])).push(sp);
    });
    var out = [];
    inPer.forEach(function (x) {
      var h = hist[x.categoryId] || [];
      if (h.length < 5) return;                                          // chưa đủ lịch sử để gọi là "bất thường"
      var med = median(h);
      if (x.amount >= ANOMALY_MIN && med > 0 && x.amount >= med * ANOMALY_FACTOR) {
        out.push({ tx: x.tx, amount: x.amount, usual: med, times: Math.round(x.amount / med * 10) / 10, name: catName(doc, x.categoryId) });
      }
    });
    return out.sort(function (a, b) { return b.amount - a.amount; }).slice(0, 5);
  }

  /** Ngày chi vọt: hơn 2,5 lần mức trung bình ngày của kỳ (và ≥ 300k). */
  function bigDays(sum) {
    var out = [];
    Object.keys(sum.byDay).forEach(function (d) {
      if (sum.byDay[d] >= 300000 && sum.avgPerDay > 0 && sum.byDay[d] >= sum.avgPerDay * 2.5) out.push({ date: d, amount: sum.byDay[d] });
    });
    return out.sort(function (a, b) { return b.amount - a.amount; }).slice(0, 3);
  }

  /**
   * Khoản lặp hằng tháng chưa có trong mục Định kỳ: cùng ghi chú (bỏ dấu), số tiền xê dịch ≤ 10%,
   * xuất hiện ở ≥ 3 tháng LIỀN nhau tính tới tháng gần nhất. Gợi ý tạo quy tắc định kỳ.
   */
  function subscriptions(doc, today) {
    var L = QL.ledger, D = QL.dates, T = QL.text, me = (doc.settings && doc.settings.meId) || "p_me";
    var since = D.addMonths(D.startOfMonth(today), -6), groups = {};
    var ruled = {};
    doc.recurring.forEach(function (r) { ruled[T.fold(r.note || r.name || "")] = true; });
    doc.transactions.forEach(function (tx) {
      if (tx.type !== "expense" || tx.recurringId || tx.date < since || !tx.note) return;
      var sp = L.effects(tx, me).spend, key = T.fold(tx.note).replace(/[^a-z0-9]+/g, " ").trim();
      if (!sp || key.length < 3 || ruled[key]) return;
      (groups[key] || (groups[key] = [])).push({ tx: tx, amount: sp, month: D.monthKey(tx.date) });
    });
    var out = [];
    Object.keys(groups).forEach(function (key) {
      var list = groups[key], months = {};
      list.forEach(function (x) { (months[x.month] || (months[x.month] = [])).push(x); });
      var keys = Object.keys(months).sort();
      if (keys.length < SUB_MONTHS || list.length > keys.length * 2) return;    // quá nhiều lần mỗi tháng = thói quen (cơm, cà phê), không phải hoá đơn
      var run = 1, best = 1;
      for (var i = 1; i < keys.length; i++) {
        run = D.monthKey(D.addMonths(keys[i - 1] + "-01", 1)) === keys[i] ? run + 1 : 1;
        if (run > best) best = run;
      }
      if (best < SUB_MONTHS) return;
      var amounts = list.map(function (x) { return x.amount; }), med = median(amounts);
      if (med < 20000 || amounts.some(function (a) { return Math.abs(a - med) > med * 0.1; })) return;
      // Mới nhất theo NGÀY (thứ tự lưu trong sổ không bảo đảm gì): làm mốc "đã ghi tới đâu" cho quy tắc định kỳ được tạo từ gợi ý.
      var last = list.reduce(function (a, b) { return b.tx.date > a.tx.date ? b : a; }).tx;
      out.push({ note: last.note, amount: med, months: keys.length, categoryId: last.categoryId, accountId: last.accountId, day: +last.date.slice(8), lastDate: last.date });
    });
    return out.sort(function (a, b) { return b.amount - a.amount; }).slice(0, 5);
  }

  /** Nơi / món chi nhiều nhất (gộp theo ghi chú bỏ dấu). */
  function merchants(doc, per) {
    var L = QL.ledger, T = QL.text, me = (doc.settings && doc.settings.meId) || "p_me", by = {};
    doc.transactions.forEach(function (tx) {
      if (tx.date < per.from || tx.date > per.to || !tx.note) return;
      var sp = L.effects(tx, me).spend;
      if (!sp) return;
      var key = T.fold(tx.note).replace(/[^a-z0-9]+/g, " ").trim();
      if (!key) return;
      var g = by[key] || (by[key] = { note: tx.note, amount: 0, count: 0 });
      g.amount += sp; g.count++;
    });
    return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.amount - a.amount; }).slice(0, 5);
  }

  /** Số ngày không tiêu đồng nào trong phần đã qua của kỳ + chuỗi dài nhất. */
  function noSpend(sum, per, today) {
    var D = QL.dates;
    if (per.kind === "all" || per.kind === "year") return null;
    var end = per.to < today ? per.to : today, days = 0, best = 0, run = 0;
    if (end < per.from) return null;
    for (var d = per.from, n = 0; d <= end && n < 400; d = D.addDays(d, 1), n++) {
      if (sum.byDay[d]) run = 0; else { days++; run++; if (run > best) best = run; }
    }
    return { days: days, streak: best };
  }

  /** Ngân sách của tháng chứa kỳ, kèm dự báo cuối tháng theo nhịp hiện tại. */
  function budgets(doc, per, today) {
    var L = QL.ledger, D = QL.dates;
    if (per.kind !== "month" || !doc.budgets.length) return [];
    var inMonth = today >= per.from && today <= per.to;
    var total = D.diffDays(per.from, per.to) + 1, elapsed = inMonth ? D.diffDays(per.from, today) + 1 : total;
    return L.budgetProgress(doc, per.from, today).map(function (b) {
      var projected = inMonth && elapsed >= 3 ? Math.round(b.spent / elapsed * total) : b.spent;
      var hitDay = null;
      if (inMonth && b.status !== "over" && projected > b.amount && b.spent > 0) {
        var day = Math.ceil(b.amount / (b.spent / elapsed));
        hitDay = D.addDays(per.from, Math.min(total, day) - 1);
      }
      return { name: b.name, categoryId: b.categoryId, amount: b.amount, spent: b.spent, pct: b.pct, status: b.status, perDay: b.perDay, projected: projected, hitDay: hitDay };
    });
  }

  /**
   * Điểm 0–100, cộng từ ba phần GIẢI THÍCH ĐƯỢC (không phải hộp đen):
   *   Tiết kiệm 40 — để dành ≥ 20% thu nhập là đủ điểm; âm là 0.
   *   Ngân sách 30 — tỷ lệ hạn mức chưa vượt (chưa đặt hạn mức: 15, kèm lời nhắc).
   *   Ổn định 30 — chi không vượt mức thường của 3 kỳ trước; vượt 50% là 0.
   * Phần nào không có dữ liệu (không có thu nhập, chưa có kỳ trước) thì bỏ ra và chia lại thang.
   */
  function score(sum, base, bud, rate) {
    var parts = [];
    if (sum.income > 0) parts.push({ id: "save", label: "Tiết kiệm", max: 40, value: Math.round(40 * Math.max(0, Math.min(1, rate / 20))), note: rate >= 0 ? "Để dành " + pctText(rate) + " thu nhập (đủ điểm từ 20%)" : "Chi nhiều hơn thu " + pctText(rate) });
    if (bud.length) {
      var ok = bud.filter(function (b) { return b.status !== "over"; }).length;
      parts.push({ id: "budget", label: "Ngân sách", max: 30, value: Math.round(30 * ok / bud.length), note: ok + "/" + bud.length + " hạn mức chưa vượt" });
    } else parts.push({ id: "budget", label: "Ngân sách", max: 30, value: 15, note: "Chưa đặt hạn mức — đặt ở mục Kế hoạch để chấm chính xác hơn" });
    if (base && base.expense > 0) {
      var over = (sum.projected - base.expense) / base.expense;
      parts.push({ id: "steady", label: "Ổn định", max: 30, value: Math.round(30 * Math.max(0, Math.min(1, 1 - over / 0.5))), note: over <= 0 ? "Chi không vượt mức thường" : "Chi cao hơn mức thường " + pctText(Math.round(over * 1000) / 10) });
    }
    var got = 0, max = 0;
    parts.forEach(function (p) { got += p.value; max += p.max; });
    var value = max ? Math.round(got * 100 / max) : null;
    return { value: value, parts: parts, label: value === null ? "" : (value >= 80 ? "Rất tốt" : value >= 60 ? "Ổn" : value >= 40 ? "Cần chú ý" : "Đáng lo") };
  }

  function analyze(doc, per, today) {
    var L = QL.ledger, D = QL.dates;
    var sum = L.periodSummary(doc, per, today), cmp = L.compareWithPrevious(doc, per, today);
    var base = baseline(doc, per, today, BASE_PERIODS), fc = forecast(sum, per, today);
    var rate = sum.income > 0 ? Math.round((sum.income - sum.expense) * 1000 / sum.income) / 10 : null;
    sum.projected = fc ? fc.expense : sum.expense;
    var mv = moves(doc, sum, base, cmp), an = anomalies(doc, per, today), bd = bigDays(sum);
    var subs = per.kind === "all" || (today >= per.from && today <= per.to) ? subscriptions(doc, today) : [];
    var mer = merchants(doc, per), ns = noSpend(sum, per, today), bud = budgets(doc, per, today);
    var sc = score(sum, base, bud, rate === null ? 0 : rate);

    /* ---- câu nhận xét, cảnh báo trước ---- */
    var H = [];
    function add(kind, icon, title, detail, extra) { var h = { kind: kind, icon: icon, title: title, detail: detail }; if (extra) for (var k in extra) h[k] = extra[k]; H.push(h); }
    if (!sum.count) { /* kỳ trống: không bịa nhận xét */ }
    else {
      if (rate !== null && rate < 0) add("warn", "⚠️", "Chi nhiều hơn thu", "Kỳ này chi " + fmt(sum.expense) + " nhưng chỉ thu " + fmt(sum.income) + " — âm " + fmt(sum.expense - sum.income) + ".");
      bud.forEach(function (b) {
        if (b.status === "over") add("warn", "🚨", "Vượt hạn mức " + b.name, "Đã chi " + fmt(b.spent) + " trên hạn mức " + fmt(b.amount) + " (vượt " + fmt(b.spent - b.amount) + ").", { act: "plans" });
        else if (b.hitDay) add("warn", "⏳", b.name + " sắp chạm hạn mức", "Với nhịp hiện tại sẽ hết " + fmt(b.amount) + " vào khoảng " + D.dayLabel(b.hitDay) + "; dự kiến cuối tháng " + fmt(b.projected) + "." + (b.perDay ? " Muốn giữ hạn mức: tối đa " + fmt(b.perDay) + "/ngày." : ""), { act: "plans" });
      });
      // Trong nhóm "thông tin", gợi ý LÀM ĐƯỢC NGAY (thêm khoản định kỳ) đứng trước các điều chỉ để biết — danh sách cắt ở 8 mục.
      subs.slice(0, 2).forEach(function (s) {
        add("info", "🔁", "“" + s.note + "” lặp lại hằng tháng", "Khoảng " + fmt(s.amount) + " mỗi tháng, " + s.months + " tháng gần đây. Thêm vào mục Định kỳ để được nhắc và không quên ghi.", { act: "recurring", sub: s });
      });
      if (fc && base && fc.expense > base.expense * 1.15) add("warn", "📈", "Đang chi nhanh hơn thường lệ", "Sau " + fc.elapsed + "/" + fc.total + " ngày đã chi " + fmt(sum.expense) + "; theo nhịp này cuối kỳ khoảng " + fmt(fc.expense) + ", cao hơn mức thường " + fmt(base.expense) + ".");
      else if (fc) add("info", "🔮", "Dự báo cuối kỳ", "Theo nhịp hiện tại, cuối kỳ chi khoảng " + fmt(fc.expense) + (base ? " (mức thường " + fmt(base.expense) + ")" : "") + ".");
      mv.slice(0, 3).forEach(function (m) {
        var ref = base ? "trung bình " + base.periods + " kỳ trước" : "kỳ trước";
        if (m.delta > 0) add("warn", "🔺", m.name + " tăng " + (m.pct === null ? "mới xuất hiện" : pctText(m.pct)), fmt(m.amount) + " so với " + fmt(m.base) + " (" + ref + ") — nhiều hơn " + fmt(m.delta) + ".", { categoryId: m.categoryId });
        else add("good", "🔻", m.name + " giảm " + pctText(m.pct), fmt(m.amount) + " so với " + fmt(m.base) + " (" + ref + ") — bớt được " + fmt(-m.delta) + ".", { categoryId: m.categoryId });
      });
      an.slice(0, 2).forEach(function (a) {
        add("info", "🔎", "Khoản lớn bất thường: " + (a.tx.note || a.name), fmt(a.amount) + " ngày " + D.dayLabel(a.tx.date) + " — gấp " + String(a.times).replace(".", ",") + " lần mức thường của " + a.name + " (" + fmt(a.usual) + ").", { txId: a.tx.id });
      });
      if (bd.length) add("info", "📅", "Ngày chi nhiều nhất: " + D.dayLabel(bd[0].date), fmt(bd[0].amount) + " — gấp " + String(Math.round(bd[0].amount / sum.avgPerDay * 10) / 10).replace(".", ",") + " lần trung bình ngày (" + fmt(sum.avgPerDay) + ").");
      if (rate !== null && rate >= 20) add("good", "🌱", "Để dành được " + pctText(rate) + " thu nhập", "Còn lại " + fmt(sum.income - sum.expense) + " sau khi chi — vượt mốc 20% thường được khuyên.");
      else if (rate !== null && rate >= 0 && rate < 10) add("info", "💡", "Mới để dành " + pctText(rate) + " thu nhập", "Còn lại " + fmt(sum.income - sum.expense) + ". Mốc thường được khuyên là 20%.");
      // Kỳ còn dang dở mà so với cả kỳ trước thì lúc nào cũng "giảm": chỉ khen khi kỳ đã khép.
      if (cmp && today > per.to && cmp.expensePct !== null && cmp.expensePct <= -10 && !mv.length) add("good", "👏", "Chi giảm " + pctText(cmp.expensePct) + " so với kỳ trước", "Từ " + fmt(cmp.previous.expense) + " xuống " + fmt(sum.expense) + ".");
      if (ns && ns.days >= 3) add("good", "🧘", ns.days + " ngày không tiêu đồng nào", "Chuỗi dài nhất: " + ns.streak + " ngày liền.");
      var wk = sum.groupDays.weekdays ? sum.groups.weekdays / sum.groupDays.weekdays : 0, we = (sum.groupDays.saturday + sum.groupDays.sunday) ? (sum.groups.saturday + sum.groups.sunday) / (sum.groupDays.saturday + sum.groupDays.sunday) : 0;
      if (wk > 0 && we >= wk * 1.6 && we - wk >= 50000) add("info", "🎉", "Cuối tuần chi gấp " + String(Math.round(we / wk * 10) / 10).replace(".", ",") + " lần ngày thường", "Trung bình " + fmt(Math.round(we)) + "/ngày cuối tuần so với " + fmt(Math.round(wk)) + "/ngày thường.");
      if (sum.categories.length && sum.categories[0].pct >= 50) add("info", "🥧", catName(doc, sum.categories[0].categoryId) + " chiếm " + pctText(sum.categories[0].pct) + " tổng chi", fmt(sum.categories[0].amount) + " trên " + fmt(sum.expense) + ".", { categoryId: sum.categories[0].categoryId });
    }
    var order = { warn: 0, good: 1, info: 2 };
    H = H.map(function (h, i) { h.i = i; return h; }).sort(function (a, b) { return order[a.kind] - order[b.kind] || a.i - b.i; }).slice(0, 8);

    return {
      summary: sum, cmp: cmp, baseline: base, savingsRate: rate, forecast: fc, moves: mv, anomalies: an, bigDays: bd,
      subscriptions: subs, merchants: mer, noSpend: ns, budgets: bud, score: sc, highlights: H,
      figures: figures(doc, per, today, { sum: sum, cmp: cmp, base: base, rate: rate, fc: fc, an: an, bd: bd, subs: subs, mer: mer, bud: bud, sc: sc })
    };
  }

  /** Bản tóm tắt gửi cho AI: chỉ tên + số của KỲ này, ghi chú cắt ngắn, tối đa vài chục dòng. */
  function figures(doc, per, today, x) {
    var D = QL.dates, s = x.sum;
    function cut(t) { return String(t || "").replace(/\s+/g, " ").trim().slice(0, 60); }
    var out = {
      ky: per.label, tuNgay: per.kind === "all" ? null : per.from, denNgay: per.kind === "all" ? null : per.to, homNay: today,
      thu: s.income, chi: s.expense, chenhLech: s.net, tyLeTietKiemPhanTram: x.rate, chiTrungBinhNgay: s.avgPerDay, soGiaoDich: s.count,
      kyTruoc: x.cmp ? { thu: x.cmp.previous.income, chi: x.cmp.previous.expense } : null,
      trungBinhCacKyTruoc: x.base ? { soKy: x.base.periods, thu: x.base.income, chi: x.base.expense } : null,
      duBaoChiCuoiKy: x.fc ? x.fc.expense : null,
      danhMucChi: s.categories.slice(0, 10).map(function (r) {
        return { ten: catName(doc, r.categoryId), soTien: r.amount, phanTram: r.pct, kyTruoc: x.cmp ? (x.cmp.previous.byCategory[r.categoryId] || 0) : null, thuongLe: x.base ? (x.base.byCategory[r.categoryId] || 0) : null };
      }),
      danhMucThu: s.incomeCategories.slice(0, 5).map(function (r) { return { ten: catName(doc, r.categoryId), soTien: r.amount }; }),
      khoanChiLonNhat: QL.ledger.topExpenses(doc, per, 5).map(function (t) { return { ngay: t.tx.date, ghiChu: cut(t.tx.note), danhMuc: catName(doc, t.tx.categoryId), soTien: t.amount }; }),
      khoanBatThuong: x.an.map(function (a) { return { ngay: a.tx.date, ghiChu: cut(a.tx.note), danhMuc: a.name, soTien: a.amount, mucThuong: a.usual }; }),
      chiTheoThu: D.WD.map(function (l, i) { return { thu: l, soTien: s.byWeekday[i] }; }),
      ngayChiNhieu: x.bd.map(function (d) { return { ngay: d.date, soTien: d.amount }; }),
      chiNhieuNhatTheoGhiChu: x.mer.map(function (m) { return { ghiChu: cut(m.note), soTien: m.amount, soLan: m.count }; }),
      nganSach: x.bud.map(function (b) { return { ten: b.name, hanMuc: b.amount, daChi: b.spent, duBaoCuoiThang: b.projected }; }),
      khoanLapHangThang: x.subs.map(function (u) { return { ghiChu: cut(u.note), soTien: u.amount, soThang: u.months }; }),
      diemSucKhoe: x.sc.value
    };
    return out;
  }

  /** Các đoạn văn bản thuần của báo cáo (cho nút "Sao chép tóm tắt"). */
  function toText(a, per) {
    var s = a.summary, lines = ["Báo cáo " + per.label,
      "Chi: " + fmt(s.expense) + " · Thu: " + fmt(s.income) + " · Chênh lệch: " + (s.net < 0 ? "−" : "") + fmt(Math.abs(s.net)),
      "Chi trung bình/ngày: " + fmt(s.avgPerDay) + (a.score.value !== null ? " · Điểm sức khoẻ chi tiêu: " + a.score.value + "/100 (" + a.score.label + ")" : "")];
    if (a.highlights.length) { lines.push("", "Điểm nổi bật:"); a.highlights.forEach(function (h) { lines.push("· " + h.title + " — " + h.detail); }); }
    return lines;
  }

  QL.insights = { analyze: analyze, baseline: baseline, forecast: forecast, moves: moves, anomalies: anomalies, bigDays: bigDays,
    subscriptions: subscriptions, merchants: merchants, noSpend: noSpend, budgets: budgets, score: score, figures: figures, toText: toText, median: median };
  if (typeof module !== "undefined" && module.exports) module.exports = QL.insights;
})(typeof globalThis !== "undefined" ? globalThis : this);
