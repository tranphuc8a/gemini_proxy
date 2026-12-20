/* batch.js — "Nhập hàng loạt": dán văn bản dài / thả ảnh hoá đơn, ảnh chụp màn hình ngân hàng, sao kê →
   một bảng xem trước các khoản thu chi → chọn, sửa danh mục / tài khoản → lưu một lần (hoàn tác được).

   Hai cách đọc:
     · "Phân tích trên máy" — parser.parseLines, từng dòng, không cần mạng (chỉ văn bản).
     · "✨ Đọc bằng AI" — văn bản được cắt thành nhiều phần (parser.chunkText), mỗi ảnh là một phần; gọi
       POST /ai/spending LẦN LƯỢT từng phần, kết quả hiện dần, dừng / đọc tiếp được, phần lỗi thử lại được.

   Không gì được lưu trước khi người dùng bấm "Nhập": mọi khoản đi qua parser.fromAi → model.validateTx như
   khi gõ tay. Ảnh được thu nhỏ trên máy (cạnh dài ≤ 1800 px, JPEG) trước khi gửi; không lưu ảnh ở đâu cả.
   Chỉ chạy trong trình duyệt. Gắn vào QL.dialogs.importText (dialogs.js nạp trước). */
(function (root) {
  "use strict";
  var QL = root.QL || (root.QL = {});
  var U = QL.ui, esc = QL.text.esc, M = QL.money, D = QL.dates, L = QL.ledger, Mo = QL.model, V = QL.views;
  var fmt = function (n) { return M.format(n); };

  var MAX_IMAGES = 20;                 // một lô
  var MAX_FILE_BYTES = 25 * 1024 * 1024;
  var MAX_TEXT = 200000;               // ký tự trong ô văn bản (≈ 50 lần gọi AI) — hơn nữa thì nên chia lô
  var SIDES = [1800, 1400, 1000];      // thử lần lượt tới khi ảnh đủ nhẹ
  var MAX_B64 = 3600000;               // < giới hạn 3 MB của máy chủ sau khi giải mã
  var RATE_RETRIES = 4;

  function A() { return QL.app; }

  /* ------------------------------------------------------------------ ảnh */
  function loadBitmap(file) {
    if (root.createImageBitmap) return root.createImageBitmap(file).catch(function () { return viaImg(file); });
    return viaImg(file);
  }
  function viaImg(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("Không đọc được ảnh")); };
      img.src = url;
    });
  }
  /** Tệp ảnh → {name, mime, data (base64), url (để xem thu nhỏ)}; thu nhỏ dần tới khi đủ nhẹ để gửi. */
  function prepareImage(file) {
    if (file.size > MAX_FILE_BYTES) return Promise.reject(new Error("Ảnh quá lớn (hơn 25 MB)"));
    return loadBitmap(file).then(function (bmp) {
      var w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight;
      if (!w || !h) throw new Error("Không đọc được ảnh");
      for (var i = 0; i < SIDES.length; i++) {
        var k = Math.min(1, SIDES[i] / Math.max(w, h)), cv = document.createElement("canvas");
        cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
        var g = cv.getContext("2d");
        g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);        // PNG nền trong suốt → nền trắng
        g.drawImage(bmp, 0, 0, cv.width, cv.height);
        var url = cv.toDataURL("image/jpeg", i ? 0.78 : 0.86), data = url.slice(url.indexOf(",") + 1);
        if (data.length <= MAX_B64 || i === SIDES.length - 1) {
          if (bmp.close) bmp.close();
          if (data.length > MAX_B64) throw new Error("Ảnh vẫn quá nặng sau khi thu nhỏ");
          return { name: file.name || "ảnh", mime: "image/jpeg", data: data, url: url };
        }
      }
      throw new Error("Không xử lý được ảnh");
    });
  }

  /* ------------------------------------------------------------- hộp thoại */
  function open(o) {
    o = o || {};
    var app = A(), c = app.ctx();
    var accs = c.doc.accounts.filter(function (a) { return !a.archived && a.kind !== "savings"; }).map(function (a) { return { id: a.id, label: a.name }; });
    var d = U.dialog("Nhập hàng loạt",
      '<p class="muted small">Dán ghi chú, tin nhắn biến động số dư, sao kê — hoặc thả <b>ảnh hoá đơn / ảnh chụp màn hình ngân hàng</b>. Mọi khoản hiện ra để bạn xem lại rồi mới lưu.</p>' +
      '<button type="button" class="drop" id="bi-drop"><span class="big" aria-hidden="true">📎</span><span><b>Thả ảnh hoặc tệp .txt vào đây</b>, dán bằng <kbd>Ctrl</kbd>+<kbd>V</kbd>, hoặc bấm để chọn (tối đa ' + MAX_IMAGES + ' ảnh)</span></button>' +
      '<input type="file" id="bi-file" multiple accept="image/*,.txt,.csv,text/plain" hidden>' +
      '<div class="thumbs" id="bi-thumbs" hidden></div>' +
      '<label class="sr" for="bi-text">Văn bản</label><textarea id="bi-text" rows="6" maxlength="' + MAX_TEXT + '" placeholder="27/2: vé xe buýt tháng 3: 280K&#10;hôm qua cafe 45k, Phúc trả tiền điện 900k chia 3&#10;TK 1903… -150,000VND luc 12:30 05/10. ND: GRAB. SD: 2,350,000VND" spellcheck="false"></textarea>' +
      '<p class="small muted" id="bi-count" role="status"></p>' +
      '<div class="row wrap"><button type="button" class="btn" data-parse>Phân tích trên máy</button><button type="button" class="btn primary" data-ai>✨ Đọc bằng AI</button><button type="button" class="btn danger" data-stop hidden>Dừng</button><button type="button" class="btn" data-retry hidden>Thử lại phần lỗi</button></div>' +
      '<div id="bi-ai" class="stack gap-s"><p class="hint" id="bi-state" role="status" aria-live="polite"></p><div class="bar" id="bi-prog" hidden><i style="width:0%"></i></div></div>' +
      '<p class="hint">Với ✨ AI, văn bản / ảnh này cùng TÊN danh mục, tài khoản, người và nhóm được gửi tới Gemini qua máy chủ; số dư và giao dịch cũ thì không. Ảnh được thu nhỏ trên máy trước khi gửi và không được lưu lại.</p>' +
      '<div id="bi-tools" class="bi-tools" hidden><div class="row wrap gap-s"><button type="button" class="btn sm" data-all>Chọn tất cả</button><button type="button" class="btn sm" data-none>Bỏ chọn</button>' +
      '<label class="sr" for="bi-acc">Tài khoản cho các khoản đã chọn</label><select id="bi-acc" style="width:auto;flex:1;min-width:150px">' + U.options(accs, "", "Tài khoản cho khoản đã chọn…") + '</select></div>' +
      '<p class="small" id="bi-sum" role="status"></p></div>' +
      '<div id="bi-out" class="stack gap-s"></div>',
      '<button type="button" class="btn" data-close>Đóng</button><button type="button" class="btn primary" data-do disabled>Nhập</button>',
      { wide: true, focus: "#bi-text", // Chỉ hỏi lại khi đóng sẽ làm mất thứ TỐN CÔNG: kết quả AI (lượt gọi đã dùng). Đọc trên máy thì bấm lại là có.
        dirty: function () { return !saved && (running || (jobs.length > 0 && rows.some(function (r) { return r.status === "ok"; }))); }, dirtyText: "Các khoản đã đọc (và lượt AI đã dùng) sẽ mất nếu đóng mà chưa nhập." });

    var el = d.el, q = function (s) { return el.querySelector(s); };
    var textEl = q("#bi-text"), stateEl = q("#bi-state"), aiBox = q("#bi-ai"), prog = q("#bi-prog"), fileEl = q("#bi-file");
    var images = [], rows = [], carry = { made: {}, people: [] }, jobs = [], sig = "", running = false, stopping = false, saved = false;

    function state(text, cls) { stateEl.className = "hint" + (cls ? " " + cls : ""); stateEl.textContent = text || ""; }
    function nameOf(id) { var p = carry.people.filter(function (x) { return x.id === id; })[0]; return id === c.me ? "bạn" : (p ? p.name : V.personName(app.ctx(), id)); }
    function groupName(id) { var g = Mo.find(app.ctx().doc.groups || [], id); return g ? g.name : "(đã xoá)"; }
    function chunks() { return QL.parser.chunkText(textEl.value); }
    function count() {
      var t = textEl.value, n = chunks().length + images.length, lines = t.split(/\n/).filter(function (l) { return l.trim(); }).length;
      q("#bi-count").textContent = (t.trim() ? t.length + " ký tự · " + lines + " dòng" : "Chưa có văn bản") + (images.length ? " · " + images.length + " ảnh" : "") + (n > 1 ? " → " + n + " lượt đọc AI" : "");
    }

    /* ---- ảnh / tệp ---- */
    function drawThumbs() {
      var box = q("#bi-thumbs");
      box.hidden = !images.length;
      box.innerHTML = images.map(function (im, i) {
        return '<div class="thumb' + (im.state ? " " + im.state : "") + '"><img src="' + esc(im.url) + '" alt="' + esc(im.name) + '"><span class="st" aria-hidden="true">' + ({ done: "✓", fail: "!", busy: "…" }[im.state] || "") + "</span>" +
          '<button type="button" data-rm="' + i + '" aria-label="Bỏ ảnh ' + esc(im.name) + '"' + (running ? " disabled" : "") + ">✕</button></div>";
      }).join("");
    }
    function addFiles(list) {
      var files = Array.prototype.slice.call(list || []), texts = [], pics = [], skipped = 0;
      files.forEach(function (f) {
        if (/^image\//.test(f.type)) pics.push(f);
        else if (/^text\//.test(f.type) || /\.(txt|csv)$/i.test(f.name || "")) texts.push(f);
        else skipped++;
      });
      texts.forEach(function (f) {
        var r = new FileReader();
        r.onload = function () { textEl.value = (textEl.value ? textEl.value.replace(/\s+$/, "") + "\n" : "") + String(r.result || "").slice(0, MAX_TEXT - textEl.value.length); count(); };
        r.readAsText(f);
      });
      var room = MAX_IMAGES - images.length, take = pics.slice(0, Math.max(0, room));
      if (pics.length > take.length) U.toast("Mỗi lô tối đa " + MAX_IMAGES + " ảnh — đã bỏ " + (pics.length - take.length) + " ảnh");
      if (skipped) U.toast("Bỏ qua " + skipped + " tệp không phải ảnh hay văn bản");
      if (!take.length) return;
      state("Đang chuẩn bị " + take.length + " ảnh…");
      Promise.all(take.map(function (f) { return prepareImage(f).then(null, function (e) { return { error: e.message, name: f.name }; }); })).then(function (out) {
        var bad = out.filter(function (x) { return x.error; });
        out.forEach(function (x) { if (!x.error) images.push(x); });
        state(bad.length ? "Không dùng được: " + bad.map(function (x) { return (x.name || "ảnh") + " (" + x.error + ")"; }).join(", ") : "", bad.length ? "err" : "");
        drawThumbs(); count();
      });
    }
    q("#bi-drop").addEventListener("click", function () { fileEl.click(); });
    fileEl.addEventListener("change", function () { addFiles(fileEl.files); fileEl.value = ""; });
    ["dragenter", "dragover"].forEach(function (ev) { el.addEventListener(ev, function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") !== -1) { e.preventDefault(); q("#bi-drop").classList.add("over"); } }); });
    ["dragleave", "drop"].forEach(function (ev) { el.addEventListener(ev, function () { q("#bi-drop").classList.remove("over"); }); });
    el.addEventListener("drop", function (e) { if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) { e.preventDefault(); addFiles(e.dataTransfer.files); } });
    el.addEventListener("paste", function (e) {
      var files = e.clipboardData && e.clipboardData.files;
      if (files && files.length && Array.prototype.some.call(files, function (f) { return /^image\//.test(f.type); })) { e.preventDefault(); addFiles(files); }
    });
    textEl.addEventListener("input", count);

    /* ---- bảng xem trước ---- */
    function catOptions(tx) {
      var kind = tx.type === "income" ? "income" : "expense";
      return app.ctx().doc.categories.filter(function (x) { return x.kind === kind && (!x.archived || x.id === tx.categoryId); }).map(function (x) { return { id: x.id, label: x.icon + " " + x.name }; });
    }
    function rowHtml(r, i) {
      if (r.status !== "ok") {
        return '<div class="bi-row off"><span class="bi-x" aria-hidden="true">' + (r.status === "skip" ? "–" : "?") + '</span><div class="mid"><div class="l1 muted">' + (r.status === "skip" ? "Bỏ qua" : "Chưa hiểu") + " — " + esc(r.reason) + '</div><div class="l2 muted small">' + esc(r.line) + "</div></div></div>";
      }
      var tx = r.tx, who = "";
      if (tx.split) who = " · " + esc(nameOf(tx.split.paidBy)) + " trả, chia " + Object.keys(tx.split.shares).length + (tx.groupId ? " (nhóm " + esc(groupName(tx.groupId)) + ")" : "");
      var flags = (r.dup ? ' <span class="badge warn">đã có trong sổ</span>' : "") + (r.inBatch ? ' <span class="badge warn">trùng trong lô</span>' : "") +
        (r.ai && r.confidence !== null && r.confidence < 0.6 ? ' <span class="badge warn">nên kiểm lại</span>' : "");
      return '<div class="bi-row"><input type="checkbox" data-i="' + i + '"' + (r.on ? " checked" : "") + ' aria-label="Nhập khoản ' + esc(tx.note || r.line) + '">' +
        '<div class="mid"><div class="l1"><span class="num">' + esc(D.dm(tx.date)) + '</span> · <b class="num ' + (tx.type === "income" ? "thu" : "chi") + '">' + (tx.type === "income" ? "+" : "−") + fmt(tx.amount) + "</b>" + (tx.note ? " · " + esc(tx.note) : "") + who + flags + "</div>" +
        '<div class="l2 muted small">' + esc(r.line) + (r.reason ? " — " + esc(r.reason) : "") + "</div></div>" +
        '<select data-cat="' + i + '" aria-label="Danh mục">' + U.options(catOptions(tx), tx.categoryId) + "</select></div>";
    }
    function render() {
      var out = "", last = null, okBy = {};
      rows.forEach(function (r) { if (r.status === "ok") okBy[r.src] = (okBy[r.src] || 0) + 1; });
      rows.forEach(function (r, i) {
        if (r.src !== last) { last = r.src; out += '<h4 class="bi-src">' + esc(r.src || "Văn bản") + ' <span class="badge">' + (okBy[r.src] || 0) + " khoản</span></h4>"; }
        out += rowHtml(r, i);
      });
      q("#bi-out").innerHTML = out || (jobs.length || rows.length ? '<p class="muted">Không tìm thấy khoản thu chi nào.</p>' : "");
      q("#bi-tools").hidden = !rows.some(function (r) { return r.status === "ok"; });
      upd();
    }
    /** Thêm các dòng vừa đọc: đánh dấu trùng với sổ và trùng trong lô MỘT lần (lựa chọn của người dùng sau đó được giữ). */
    function addRows(list, src) {
      var cur = app.ctx().doc;
      list.forEach(function (r) { r.src = src; if (r.status === "ok") { r.dup = L.findDuplicate(cur, r.tx) !== null; r.on = !r.dup; } rows.push(r); });
      QL.parser.markBatchDuplicates(rows);
      list.forEach(function (r) { if (r.inBatch) r.on = false; });
    }
    function chosen() { return rows.filter(function (r) { return r.on && r.status === "ok"; }); }
    function neededPeople(list) {
      var need = {};
      list.forEach(function (r) { (r.needs || []).forEach(function (id) { need[id] = true; }); });
      return carry.people.filter(function (p) { return need[p.id]; });
    }
    function upd() {
      var on = chosen(), b = q("[data-do]"), add = neededPeople(on), e = 0, i = 0;
      on.forEach(function (r) { if (r.tx.type === "income") i += r.tx.amount; else e += r.tx.amount; });
      b.disabled = !on.length || running; b.textContent = on.length ? "Nhập " + on.length + " khoản" : "Nhập";
      var all = rows.filter(function (r) { return r.status === "ok"; }).length;
      q("#bi-sum").innerHTML = "Đã chọn <b>" + on.length + "</b>/" + all + " khoản" + (e ? ' · chi <span class="chi num">−' + fmt(e) + "</span>" : "") + (i ? ' · thu <span class="thu num">+' + fmt(i) + "</span>" : "") +
        (add.length ? " · sẽ thêm người mới: <b>" + esc(add.map(function (p) { return p.name; }).join(", ")) + "</b>" : "");
    }
    function setRunning(on) {
      running = on;
      q("[data-ai]").disabled = on; q("[data-parse]").disabled = on; textEl.readOnly = on; q("#bi-drop").disabled = on;
      q("[data-stop]").hidden = !on; q("[data-stop]").disabled = false;
      q("#bi-out").setAttribute("aria-busy", String(on));
      drawThumbs(); upd();
    }
    function progress() {
      var done = jobs.filter(function (j) { return j.state === "done" || j.state === "fail"; }).length, left = jobs.length - done, failed = jobs.filter(function (j) { return j.state === "fail"; }).length;
      prog.hidden = !jobs.length || (!running && !left);
      prog.firstChild.style.width = (jobs.length ? Math.round(done * 100 / jobs.length) : 0) + "%";
      q("[data-ai]").textContent = !running && left && done ? "✨ Đọc tiếp (" + left + " phần còn lại)" : "✨ Đọc bằng AI";
      q("[data-retry]").hidden = running || !failed;
      return { done: done, left: left, failed: failed };
    }

    /* ---- ✨ AI ---- */
    function codeForm() {
      if (aiBox.querySelector("form")) { aiBox.querySelector("form input").focus(); return; }
      var f = document.createElement("form");
      f.className = "row wrap gap-s";
      f.innerHTML = '<label class="sr" for="bi-code">Mã truy cập AI</label><input type="password" id="bi-code" autocomplete="off" maxlength="200" placeholder="Mã truy cập AI" style="flex:1;min-width:180px"><button type="submit" class="btn">Mở khoá</button>';
      f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        QL.ai.unlock(f.querySelector("input").value).then(function () { f.remove(); runAi(); }, function (err) { state(err.message, "err"); f.querySelector("input").select(); });
      });
      aiBox.appendChild(f);
      f.querySelector("input").focus();
    }
    function wait(seconds, label) {
      return new Promise(function (resolve) {
        var left = seconds;
        (function tick() {
          if (stopping || left <= 0) { resolve(); return; }
          state(label + " — chờ " + left + " giây rồi đọc tiếp…");
          left--; setTimeout(tick, 1000);
        })();
      });
    }
    /** Đọc một phần; trả "ok" | "fail" | "halt" (dừng cả lô: mất mạng, hết hạn mức, cần mã). */
    function runJob(job, n, total, tries) {
      var cur = app.ctx();
      job.state = "busy"; if (job.image) job.image.state = "busy";
      drawThumbs();
      state("Đang đọc " + n + "/" + total + ": " + job.label + "…");
      return QL.ai.parse(job.text || "", cur.doc, cur.today, job.image ? [{ mime: job.image.mime, data: job.image.data }] : undefined).then(function (res) {
        var out = QL.parser.fromAi(res, app.ctx().doc, cur.today, carry);
        addRows(out.rows, job.label);
        job.state = "done"; job.found = out.rows.filter(function (r) { return r.status === "ok"; }).length;
        if (job.image) job.image.state = "done";
        render();
        return "ok";
      }, function (err) {
        var code = err.code || "";
        if (code === "ai_rate_limited" && tries < RATE_RETRIES && !stopping) {
          var m = /(\d+)\s*giây/.exec(err.message || ""), secs = Math.min(70, Math.max(5, m ? +m[1] + 1 : 20));
          job.state = "";
          return wait(secs, "Máy chủ giới hạn tốc độ hỏi AI").then(function () { return stopping ? "halt" : runJob(job, n, total, tries + 1); });
        }
        job.state = ""; if (job.image) job.image.state = "";
        if (code === "ai_code_required" || code === "ai_code_invalid") { state("Mã truy cập AI không còn dùng được — nhập lại rồi bấm đọc tiếp.", "err"); codeForm(); return "halt"; }
        if (code === "network" || code === "no_server" || err.status === 429 || err.status === 403 || err.status === 401 || err.status === 503) { job.error = err.message; return "halt"; }
        job.state = "fail"; job.error = err.message || "Không đọc được";
        if (job.image) job.image.state = "fail";
        return "fail";
      });
    }
    function runAi(retryFailed) {
      if (running) return;
      var parts = chunks(), nowSig = textEl.value + "\u0000" + images.map(function (im) { return im.data.length + ":" + im.name; }).join("|");
      if (!parts.length && !images.length) { state("Hãy dán văn bản hoặc thêm ảnh trước.", "err"); textEl.focus(); return; }
      if (nowSig !== sig || !jobs.length) {                               // đầu vào đổi → lô mới
        sig = nowSig; rows = []; carry = { made: {}, people: [] };
        images.forEach(function (im) { im.state = ""; });
        jobs = parts.map(function (t, i) { return { label: "Văn bản" + (parts.length > 1 ? " · phần " + (i + 1) + "/" + parts.length : ""), text: t, state: "" }; })
          .concat(images.map(function (im) { return { label: "Ảnh: " + im.name, image: im, state: "" }; }));
        render();
      } else if (retryFailed) jobs.forEach(function (j) { if (j.state === "fail") { j.state = ""; j.error = ""; } });
      stopping = false; setRunning(true); state("Đang kiểm tra quyền dùng AI…");
      QL.ai.status().then(function (s) {
        var why = QL.ai.blocker(s);
        if (why === "code") { state("Cần mã truy cập AI của máy chủ này.", "err"); codeForm(); return; }
        if (why) { state(why, "err"); return; }
        var todo = jobs.filter(function (j) { return j.state !== "done" && j.state !== "fail"; }), base = jobs.length - todo.length, halted = "";
        return todo.reduce(function (p, job, k) {
          return p.then(function () {
            if (stopping || halted) return;
            return runJob(job, base + k + 1, jobs.length, 0).then(function (r) { progress(); if (r === "halt") halted = job.error || "halt"; });
          });
        }, Promise.resolve()).then(function () {
          var pr = progress(), found = rows.filter(function (r) { return r.status === "ok"; }).length;
          var failNote = pr.failed ? " " + pr.failed + " phần lỗi: " + jobs.filter(function (j) { return j.state === "fail"; }).map(function (j) { return j.label + " (" + j.error + ")"; }).join("; ") + "." : "";
          if (halted && halted !== "halt") state("Dừng ở phần " + (pr.done + 1) + "/" + jobs.length + ": " + halted + " Các khoản đã đọc vẫn ở dưới; bấm đọc tiếp khi sẵn sàng." + failNote, "err");
          else if (halted) { /* codeForm đã nói rõ */ }
          else if (stopping) state("Đã dừng — đọc xong " + pr.done + "/" + jobs.length + " phần, " + found + " khoản." + failNote, pr.failed ? "err" : "");
          else state(found ? "AI đọc được " + found + " khoản từ " + jobs.length + " phần — xem lại, bỏ chọn khoản sai rồi bấm Nhập." + failNote : "AI không thấy khoản thu/chi nào." + failNote, pr.failed ? "err" : (found ? "ok" : ""));
        });
      }).catch(function (err) {
        if (err.code === "ai_code_required" || err.code === "ai_code_invalid") { state("Mã truy cập AI không còn dùng được — nhập lại.", "err"); codeForm(); return; }
        state(err.message || "Không gọi được AI", "err");
      }).then(function () { setRunning(false); progress(); render(); });
    }

    q("[data-parse]").addEventListener("click", function () {
      var cur = app.ctx();
      rows = []; jobs = []; sig = ""; carry = { made: {}, people: [] };
      addRows(QL.parser.parseLines(textEl.value, { today: cur.today, doc: cur.doc }), "Văn bản (đọc trên máy)");
      state(images.length ? "Ảnh chỉ đọc được bằng ✨ AI — nút này chỉ đọc phần văn bản." : "");
      progress(); render();
    });
    q("[data-ai]").addEventListener("click", function () { runAi(false); });
    q("[data-retry]").addEventListener("click", function () { runAi(true); });
    q("[data-stop]").addEventListener("click", function () { stopping = true; q("[data-stop]").disabled = true; state("Đang dừng sau phần này…"); });
    q("[data-all]").addEventListener("click", function () { rows.forEach(function (r) { if (r.status === "ok") r.on = true; }); render(); });
    q("[data-none]").addEventListener("click", function () { rows.forEach(function (r) { r.on = false; }); render(); });
    el.addEventListener("click", function (e) {
      var rm = e.target.closest && e.target.closest("[data-rm]");
      if (rm && !running) { images.splice(+rm.dataset.rm, 1); drawThumbs(); count(); }
    });
    el.addEventListener("change", function (e) {
      var t = e.target, ds = t.dataset || {};
      if (ds.i !== undefined) { rows[+ds.i].on = t.checked; upd(); }
      else if (ds.cat !== undefined) { rows[+ds.cat].tx.categoryId = t.value; }
      else if (t.id === "bi-acc" && t.value) {
        var n = 0;
        chosen().forEach(function (r) { if (r.tx.accountId !== null) { r.tx.accountId = t.value; n++; } });   // khoản người khác trả thì không có tài khoản
        U.toast("Đã đặt tài khoản cho " + n + " khoản đã chọn");
        t.value = "";
      }
    });
    q("[data-do]").addEventListener("click", function () {
      var list = chosen(); if (!list.length || running) return;
      var people = neededPeople(list), txs = list.map(function (r) { return Object.assign({ id: Mo.uid("t") }, r.tx); });
      // Sổ có thể đã đổi trong lúc xem (đồng bộ, hộp khác): kiểm lại trên sổ hiện tại trước khi ghi.
      var check = people.reduce(function (x, p) { return Mo.upsert(x, "people", { id: p.id, name: p.name, archived: false }); }, app.ctx().doc);
      for (var k = 0; k < txs.length; k++) { var errs = Mo.validateTx(txs[k], check); if (errs.length) { U.toast("“" + (list[k].tx.note || list[k].line).slice(0, 40) + "”: " + errs[0], { ms: 6000 }); return; } }
      app.apply(function (dd) {
        var x = dd;
        people.forEach(function (p) { if (!Mo.find(x.people, p.id)) x = Mo.upsert(x, "people", { id: p.id, name: p.name, archived: false }); });
        txs.forEach(function (t) { x = Mo.upsert(x, "transactions", t); });
        return x;
      }, "Đã nhập " + txs.length + " khoản" + (people.length ? " · thêm " + people.length + " người" : ""), function (dd) {
        var x = dd;
        txs.forEach(function (t) { x = Mo.remove(x, "transactions", t.id); });
        people.forEach(function (p) { x = Mo.remove(x, "people", p.id); });
        return x;
      });
      saved = true;
      d.close(true);
    });

    count(); progress();
    if (QL.ai && QL.ai.hasServer()) {
      QL.ai.status(true).then(function (s) {
        var why = QL.ai.blocker(s);
        if (!stateEl.textContent) state(!why ? "✨ AI sẵn sàng." : why === "code" ? "✨ AI cần mã truy cập của máy chủ (nhập khi bấm nút)." : why, why && why !== "code" ? "err" : "");
      }, function (err) { state(err.message, "err"); });
    } else state("✨ AI cần máy chủ — đang mở file trực tiếp. Điền “Địa chỉ máy chủ” ở Cài đặt để dùng. “Phân tích trên máy” vẫn chạy.");
    if (o.files) addFiles(o.files);
    return d;
  }

  QL.batch = { open: open, prepareImage: prepareImage, MAX_IMAGES: MAX_IMAGES };
  if (QL.dialogs) QL.dialogs.importText = open;
})(typeof globalThis !== "undefined" ? globalThis : this);
