# -*- coding: utf-8 -*-
"""Tầng trình duyệt cho đợt 2026-12: bộ giao diện (skin), báo cáo thông minh + nhận xét AI, nhập hàng loạt
(văn bản dài cắt nhiều phần + ảnh), và các lỗi giao diện đã sửa.

AI luôn là giả (page.route) — không gọi Gemini thật.
"""
from __future__ import annotations

import base64
import json
import os
import struct
import tempfile
import time
import zlib

from browser_checks import Tab, snap

AI_OK = {"enabled": True, "access": "public", "allowed": True, "needs": None, "admin": False, "model": "gemini-2.5-flash",
         "limits": {"perMinute": 12, "perDay": 200}}


def _png(path: str, w: int = 900, h: int = 1400) -> None:
    """Một ảnh PNG thật (kẻ sọc) — đủ để trình duyệt giải mã và thu nhỏ."""
    row = b"".join(bytes([(x * 7) % 256, (x * 3) % 256, 200]) for x in range(w))
    raw = b"".join(b"\x00" + row for _ in range(h))

    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b""))


def _lum(rgb):
    f = lambda c: c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (f(x / 255) for x in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def nang_cap(browser, base, check, shots, out):
    print("  · đợt 2026-12: skin, báo cáo thông minh, nhập hàng loạt, lỗi giao diện đã sửa")
    themes(browser, base, check, shots, out)
    smart_report(browser, base, check, shots, out)
    batch(browser, base, check, shots, out)
    ui_fixes(browser, base, check, shots, out)


# ------------------------------------------------------------------------------------ skin
def themes(browser, base, check, shots, out):
    ctx = browser.new_context(viewport={"width": 1280, "height": 900}, service_workers="block")
    t = Tab(ctx, base)
    p, ev = t.page, t.page.evaluate
    t.open()
    ev("() => QL.app.engine.mutate(d => QL.model.addSample(d, QL.dates.today()))")
    t.go("cai-dat")
    skins = ev("() => QL.theme.SKINS.map(s => ({id: s.id, modes: s.modes || null}))")
    check(f"Cài đặt có lưới chọn {len(skins)} giao diện, mỗi ô có ảnh xem trước", p.locator(".skin").count() == len(skins) >= 20 and p.locator(".skin .pv").count() == len(skins))
    pv = ev("""() => [...document.querySelectorAll('.skin')].map(b => { const s = getComputedStyle(b.querySelector('.pv-btn')); return b.dataset.id + ':' + s.backgroundColor; })""")
    check("ô xem trước lấy màu của CHÍNH skin đó (không phải màu trang đang dùng)", len({x.split(":", 1)[1] for x in pv}) >= 15, ", ".join(pv[:6]))

    p.click('.skin[data-id="glass"]')
    p.wait_for_timeout(150)
    check("chọn Liquid Glass → <html data-skin=glass>, lưu vào cài đặt của sổ, hiện 2 thanh trượt",
          ev("() => document.documentElement.dataset.skin") == "glass" and ev("() => QL.app.engine.getDoc().settings.skin") == "glass" and p.locator("#look-glass").count() == 1 and p.locator("#look-blur").count() == 1)
    blur = ev("() => getComputedStyle(document.querySelector('.card, .list, .top')).backdropFilter")
    check("bề mặt kính có backdrop-filter", "blur" in (blur or ""), blur)
    ev("""() => { const r = document.querySelector('#look-glass'); r.value = 70; r.dispatchEvent(new Event('input', {bubbles: true})); }""")
    live = ev("() => [document.documentElement.style.getPropertyValue('--ga'), QL.app.engine.getDoc().settings.glass, document.querySelector('[data-out=glass]').textContent]")
    check("kéo thanh độ trong suốt: xem ngay (--ga = 0,3) nhưng CHƯA ghi vào sổ", live[0] == "0.3" and live[1] == 40 and live[2] == "70%", str(live))
    ev("""() => { const r = document.querySelector('#look-glass'); r.dispatchEvent(new Event('change', {bubbles: true})); }""")
    check("thả tay → ghi một lần vào sổ", ev("() => QL.app.engine.getDoc().settings.glass") == 70)
    snap(t, shots, out, "40-skin-glass")

    p.reload(wait_until="load")
    early = ev("() => document.documentElement.dataset.skin + '/' + document.documentElement.style.getPropertyValue('--ga')")
    check("mở lại trang: skin được áp NGAY từ bản nhớ nhỏ (không nháy giao diện mặc định)", early == "glass/0.3", early)
    p.wait_for_selector("#view > *")

    ev("() => QL.app.engine.mutate(d => QL.model.setSettings(d, {skin: 'oled', theme: 'light'}))")
    check("skin chỉ có bản tối (Đen tuyệt đối) ép chế độ tối dù đang chọn Sáng", ev("() => document.documentElement.dataset.mode") == "dark")
    ev("() => QL.app.engine.mutate(d => QL.model.setSettings(d, {skin: 'default', theme: 'system', accent: '#ffe600'}))")
    acc = ev("() => [getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), getComputedStyle(document.documentElement).getPropertyValue('--on-accent').trim()]")
    check("màu nhấn tự chọn: áp vào --accent, chữ trên nó tự đổi sang màu đọc được", acc == ["#ffe600", "#0b1220"], str(acc))
    ev("() => QL.app.engine.mutate(d => QL.model.setSettings(d, {accent: ''}))")

    # mọi skin × chế độ: vẽ được 3 trang chính, không tràn ngang, chữ chính đủ tương phản trên thẻ (đo màu thật đã tính)
    bad = []
    for s in skins:
        for mode in (s["modes"] or ["light", "dark"]):
            ev("([skin, mode]) => QL.app.engine.mutate(d => QL.model.setSettings(d, {skin, theme: mode}))", [s["id"], mode])
            for route in ("tong-quan", "bao-cao"):
                t.go(route)
                m = ev("""() => {
                    const card = document.querySelector('.card'), cs = getComputedStyle(card), body = getComputedStyle(document.body);
                    const num = c => (c.match(/[\\d.]+/g) || []).map(Number);
                    const probe = document.createElement('i'); probe.style.color = 'var(--bg)'; document.body.appendChild(probe);     // nền có thể là dải màu: lấy màu gốc --bg
                    const under = num(getComputedStyle(probe).color); probe.remove();
                    return {over: document.documentElement.scrollWidth - innerWidth, text: num(cs.color), surf: num(cs.backgroundColor), bg: under,
                            mode: document.documentElement.dataset.mode};
                }""")
                surf = m["surf"] + [1] * (4 - len(m["surf"]))
                a = surf[3]
                under = m["bg"][:3] if len(m["bg"]) >= 3 else [255, 255, 255]
                solid = [surf[i] * a + under[i] * (1 - a) for i in range(3)]
                l1, l2 = sorted((_lum(m["text"][:3]), _lum(solid)), reverse=True)
                ratio = (l1 + 0.05) / (l2 + 0.05)
                if m["over"] > 1 or ratio < 4.5 or m["mode"] != mode:
                    bad.append(f"{s['id']}/{mode}/{route}: tràn {m['over']}px, tương phản {ratio:.2f}, mode {m['mode']}")
    check(f"mọi skin × chế độ ({sum(len(s['modes'] or [1, 2]) for s in skins)} bản) vẽ Tổng quan + Báo cáo: không tràn ngang, chữ trên thẻ ≥ 4,5:1", not bad, "; ".join(bad[:6]))
    ev("() => QL.app.engine.mutate(d => QL.model.setSettings(d, {skin: 'dev', theme: 'dark', density: 'compact'}))")
    t.go("tong-quan")
    snap(t, shots, out, "41-skin-dev-toi")
    check("skin Developer dùng chữ đơn cách; mật độ Gọn hạ chiều cao nút", "mono" in ev("() => getComputedStyle(document.body).fontFamily").lower() and ev("() => getComputedStyle(document.documentElement).getPropertyValue('--tap').trim()") == "36px")
    check("skin: không lỗi console", not t.errors, "; ".join(t.errors))
    ctx.close()

    # điện thoại 360px: lưới skin và mọi skin không tràn
    ctx = browser.new_context(viewport={"width": 360, "height": 740}, service_workers="block")
    t = Tab(ctx, base)
    p, ev = t.page, t.page.evaluate
    t.open()
    ev("() => QL.app.engine.mutate(d => QL.model.addSample(d, QL.dates.today()))")
    bad = []
    for sid in ("glass", "material", "blueprint", "contrast", "dev", "paper"):
        ev("(skin) => QL.app.engine.mutate(d => QL.model.setSettings(d, {skin}))", sid)
        for route in ("tong-quan", "bao-cao", "cai-dat"):
            t.go(route)
            over = ev("() => document.documentElement.scrollWidth - innerWidth")
            if over > 1:
                bad.append(f"{sid}/{route}: {over}px")
    check("điện thoại 360 px: 6 skin tiêu biểu × 3 trang không tràn ngang (kể cả hàng số của Báo cáo)", not bad, "; ".join(bad))
    snap(t, shots, out, "42-skin-360")
    ctx.close()


# ------------------------------------------------------------------------- báo cáo thông minh
def smart_report(browser, base, check, shots, out):
    ctx = browser.new_context(viewport={"width": 1280, "height": 900}, service_workers="block")
    t = Tab(ctx, base)
    p, ev = t.page, t.page.evaluate
    t.open()
    ev("() => QL.app.engine.mutate(d => QL.model.addSample(d, QL.dates.today()))")
    t.go("tong-quan")
    check("Tổng quan có thẻ 'Điểm nổi bật' rút gọn (≤ 3 nhận xét) dẫn sang Báo cáo", p.locator(".smart").count() == 1 and 1 <= p.locator(".smart .ins").count() <= 3 and p.locator('.smart a[href="#/bao-cao"]').count() == 1)
    t.go("bao-cao")
    txt = t.text()
    check("Báo cáo: điểm sức khoẻ chi tiêu + các phần cộng điểm có giải thích", p.locator(".score svg").count() == 1 and "Tiết kiệm" in txt and "Ngân sách" in txt and p.locator(".score-parts li").count() >= 2)
    check("Báo cáo: nhận xét tự tính (cảnh báo xếp trước), có cột 'So thường lệ' và bảng theo ghi chú", p.locator(".smart .ins").count() >= 2 and "So thường lệ" in txt and "Chi nhiều nhất theo ghi chú" in txt,
          txt[:200].replace("\n", " | "))
    kinds = ev("() => [...document.querySelectorAll('.smart .ins')].map(e => e.className.split(' ')[1])")
    check("nhận xét: cảnh báo đứng trước điều tốt và thông tin", kinds == sorted(kinds, key=lambda k: {"warn": 0, "good": 1, "info": 2}[k]), str(kinds))
    snap(t, shots, out, "43-bao-cao-thong-minh")

    # xem khoản của một danh mục từ báo cáo
    p.click(".tbl button.link")
    p.wait_for_timeout(200)
    check("bấm một danh mục trong báo cáo → sang Giao dịch đã lọc đúng danh mục và kỳ đó", ev("() => location.hash") == "#/giao-dich" and bool(ev("() => QL.app.ctx().ui.filters.categoryId")))

    # AI viết nhận xét (giả)
    seen = {}
    report = {"headline": "<img src=x onerror=window.__xss=1> Chi ăn uống cao", "summary": "Bạn chi nhiều hơn thường lệ.",
              "insights": [{"kind": "warn", "title": "Ăn uống", "detail": "Cao hơn mức thường."}, {"kind": "good", "title": "Để dành tốt", "detail": "<b>đậm</b>"}],
              "actions": ["Đặt hạn mức ăn uống"], "answer": "Nên cắt mua sắm."}

    def reply(route, status, body):
        route.fulfill(status=status, content_type="application/json", body=json.dumps(body, ensure_ascii=False))

    def on_report(route):
        seen["body"] = route.request.post_data_json
        seen["n"] = seen.get("n", 0) + 1
        reply(route, 200, report)

    p.route("**/ai/status", lambda route: reply(route, 200, AI_OK))
    p.route("**/ai/spending/report", on_report)
    t.go("bao-cao")
    p.click('[data-act="ai-report"]')
    p.wait_for_selector(".ai-out")
    body = seen.get("body") or {}
    flat = json.dumps(body, ensure_ascii=False)
    check("AI viết nhận xét: chỉ gửi SỐ LIỆU TỔNG HỢP (tên + số) — không id, không số dư, không danh sách giao dịch",
          set(body) == {"period", "figures", "question"} and body["figures"]["chi"] > 0 and "c_food" not in flat and "a_cash" not in flat and "openingBalance" not in flat
          and "transactions" not in flat and len(flat) < 12000, flat[:300])
    check("lời AI hiện ra dưới dạng CHỮ (thẻ HTML trong câu trả lời không chạy)", ev("() => window.__xss") is None and "<img" in p.inner_text(".ai-head") and "<b>đậm</b>" in p.inner_text(".ai-out")
          and "Đặt hạn mức ăn uống" in p.inner_text(".ai-out"))
    p.fill("#ai-q", "tôi nên cắt giảm khoản nào?")
    p.press("#ai-q", "Enter")
    p.wait_for_selector(".ai-ans")
    check("hỏi AI một câu về kỳ đang xem → câu hỏi đi kèm số liệu, câu trả lời hiện riêng", seen["body"]["question"] == "tôi nên cắt giảm khoản nào?" and "Nên cắt mua sắm." in p.inner_text(".ai-ans") and seen["n"] == 2)
    snap(t, shots, out, "44-nhan-xet-ai")
    p.click('[data-act="period-prev"][data-for="repPeriod"]')
    check("đổi kỳ → lời nhận xét của kỳ cũ không còn treo ở kỳ mới", p.locator(".ai-out").count() == 0)

    # gợi ý khoản lặp hằng tháng → mở sẵn biểu mẫu Định kỳ
    ev("""() => QL.app.engine.mutate(d => { const D = QL.dates, t0 = D.today(); for (let k = 0; k < 4; k++) {
        d = QL.model.upsert(d, 'transactions', {id: 'nf' + k, type: 'expense', date: D.addMonths(D.startOfMonth(t0), -k), amount: 199000, categoryId: 'c_fun', accountId: 'a_cash', note: 'Netflix', tags: []}); }
        return d; })""")
    p.click('[data-act="period-now"][data-for="repPeriod"]')
    p.wait_for_timeout(150)
    has = p.locator('[data-act="rec-from"]').count()
    if check("khoản lặp ≥ 3 tháng liền được gợi ý kèm nút '＋ Định kỳ'", has >= 1, t.text()[:300].replace("\n", " | ")):
        n0 = ev("() => QL.app.engine.getDoc().recurring.length")          # dữ liệu mẫu đã có sẵn vài quy tắc
        p.click('[data-act="rec-from"]')
        p.wait_for_selector("dialog input[name=name]")
        check("biểu mẫu Định kỳ mở sẵn tên + số tiền từ gợi ý, CHƯA lưu gì", p.input_value("dialog input[name=name]") == "Netflix" and "199" in p.input_value("dialog input[name=amount]")
              and ev("() => QL.app.engine.getDoc().recurring.length") == n0, p.input_value("dialog input[name=amount]"))
        p.click('dialog button[type=submit]')
        p.wait_for_selector("dialog", state="detached")
        check("lưu → có quy tắc định kỳ, không đòi ghi bù các tháng đã có", ev("() => QL.app.engine.getDoc().recurring.length") == n0 + 1
              and ev("() => QL.ledger.dueRecurring(QL.app.engine.getDoc(), QL.dates.today()).filter(x => x.rule.name === 'Netflix').length") == 0)
    check("báo cáo thông minh: không lỗi console", not t.errors, "; ".join(t.errors))
    ctx.close()


# ------------------------------------------------------------------------------ nhập hàng loạt
def batch(browser, base, check, shots, out):
    ctx = browser.new_context(viewport={"width": 1280, "height": 900}, service_workers="block")
    t = Tab(ctx, base)
    p, ev = t.page, t.page.evaluate
    t.open()
    today = ev("() => QL.dates.today()")
    calls = []
    state = {"limit_once": True}

    def reply(route, status, body):
        route.fulfill(status=status, content_type="application/json", body=json.dumps(body, ensure_ascii=False))

    def tx(amount, note, source, kind="expense", conf=0.9):
        return {"type": kind, "date": today, "amount": amount, "note": note, "categoryId": None, "accountId": None, "paidBy": {"id": "p_me"}, "participants": [],
                "splitCount": 0, "groupId": None, "shares": [], "source": source, "confidence": conf, "warnings": []}

    def on_spending(route):
        body = route.request.post_data_json
        n = len(calls) + 1
        if n == 2 and state["limit_once"]:                       # lần gọi thứ 2 bị giới hạn tốc độ một lần
            state["limit_once"] = False
            return reply(route, 429, {"status_code": 429, "message": "Bạn hỏi AI nhanh quá — thử lại sau 1 giây", "data": {"code": "ai_rate_limited"}})
        calls.append(body)
        if body.get("images"):
            return reply(route, 200, {"transactions": [tx(185000, "PHO 24", "ảnh 1: TONG CONG 185.000"), tx(2000000, "Lương thưởng", "ảnh 1: +2,000,000", "income"),
                                                       tx(50000, "Cà phê", "ảnh 1: HIGHLANDS 50.000", conf=0.4)], "ignored": [{"text": "SD: 5,000,000", "reason": "Số dư"}]})
        lines = [l for l in body["text"].split("\n") if l.strip()]
        return reply(route, 200, {"transactions": [tx(50000 + i, "Khoản " + l.split()[1], l) for i, l in enumerate(lines[:2])] + ([tx(50000, "Cà phê", "cafe 50k")] if len(calls) == 1 else []), "ignored": []})

    p.route("**/ai/status", lambda route: reply(route, 200, AI_OK))
    p.route("**/ai/spending", on_spending)
    t.go("giao-dich")
    p.click('[data-act="import-ai"]')
    p.wait_for_selector("#bi-text")
    text = "\n".join(f"dòng {i} mua đồ {i}0k" for i in range(1, 71))
    p.fill("#bi-text", text)
    tmp = tempfile.mkdtemp(prefix="qlct-anh-")
    png = os.path.join(tmp, "hoa-don.png")
    _png(png)
    with p.expect_file_chooser() as fc:
        p.click("#bi-drop")
    fc.value.set_files(png)
    p.wait_for_selector(".thumb img")
    count = p.inner_text("#bi-count")
    check("70 dòng + 1 ảnh → báo trước 4 lượt đọc AI (3 phần văn bản ≤ 30 dòng + 1 ảnh), có ảnh thu nhỏ", "70 dòng" in count and "1 ảnh" in count and "4 lượt đọc AI" in count, count)
    p.click("dialog [data-ai]")
    p.wait_for_function("() => /AI đọc được/.test(document.querySelector('#bi-state').textContent)", timeout=20000)
    check("đọc lần lượt 4 phần; phần bị giới hạn tốc độ (429) tự chờ rồi đọc lại — không mất phần nào", len(calls) == 4 and not state["limit_once"], str(len(calls)))
    img = next((c for c in calls if c.get("images")), {})
    im = (img.get("images") or [{}])[0]
    raw = base64.b64decode(im.get("data", "") or b"")
    check("ảnh được thu nhỏ trên máy thành JPEG (cạnh dài ≤ 1800 px, < 3 MB) rồi gửi kèm TÊN/id như văn bản",
          im.get("mime") == "image/jpeg" and raw[:2] == b"\xff\xd8" and 1000 < len(raw) < 3 * 1024 * 1024 and img.get("text") == "" and "categories" in img, f"{im.get('mime')} {len(raw)}")
    check("mỗi phần văn bản ≤ 30 dòng và ≤ 6000 ký tự", all(len([l for l in c["text"].split("\n") if l.strip()]) <= 30 and len(c["text"]) <= 6000 for c in calls if not c.get("images")))
    out_text = p.inner_text("#bi-out")
    heads = ev("() => [...document.querySelectorAll('.bi-src')].map(e => e.textContent.trim())")
    check("kết quả gom theo nguồn (3 phần văn bản + ảnh), có dòng bỏ qua và cờ 'nên kiểm lại'", len(heads) == 4 and any("Ảnh: hoa-don.png" in h for h in heads) and "Bỏ qua — Số dư" in out_text and "nên kiểm lại" in out_text, str(heads))
    check("khoản trùng TRONG LÔ (cà phê 50k có ở cả văn bản lẫn ảnh) bị đánh dấu và bỏ chọn sẵn", "trùng trong lô" in out_text and p.inner_text("dialog [data-do]") == "Nhập 9 khoản", p.inner_text("dialog [data-do]"))
    snap(t, shots, out, "45-nhap-hang-loat")
    done = ev("() => [...document.querySelectorAll('.thumb')].map(e => e.className)")
    check("ảnh đã đọc xong có dấu ✓", done == ["thumb done"], str(done))

    # sửa danh mục một dòng, đặt tài khoản cho cả lô
    ev("""() => { const s = document.querySelector('.bi-row select[data-cat]'); s.value = 'c_shopping'; s.dispatchEvent(new Event('change', {bubbles: true})); }""")
    ev("""() => QL.app.engine.mutate(d => QL.model.upsert(d, 'accounts', {id: 'a_vcb', name: 'VCB', kind: 'bank', icon: '🏦', openingBalance: 0, archived: false, order: 5}))""")
    p.keyboard.press("Escape")
    p.wait_for_timeout(200)
    check("Esc khi còn khoản chưa nhập → hỏi lại, không bỏ luôn (lượt AI đã tốn)", "Bỏ nội dung chưa lưu?" in p.inner_text("body") and p.locator("#bi-text").count() == 1)
    p.click("dialog.center [data-close]")
    p.wait_for_timeout(150)
    check("chọn 'Huỷ' → hộp nhập hàng loạt và mọi khoản còn nguyên", p.locator(".bi-row").count() >= 10 and p.locator("dialog.center").count() == 0)
    p.select_option("#bi-acc", "a_bank")
    p.click("dialog [data-do]")
    p.wait_for_selector("dialog", state="detached")
    doc = t.docs()
    first = next((x for x in doc["transactions"] if x["note"] == "Khoản 1"), {})
    check("nhập 9 khoản: danh mục vừa sửa và tài khoản đặt cho cả lô được lưu; mọi khoản hợp lệ",
          len(doc["transactions"]) == 9 and first.get("categoryId") == "c_shopping" and all(x["accountId"] == "a_bank" for x in doc["transactions"])
          and ev("() => QL.app.engine.getDoc().transactions.every(t => QL.model.validateTx(t, QL.app.engine.getDoc()).length === 0)"), str(len(doc["transactions"])))
    p.click("#toasts button")
    p.wait_for_timeout(200)
    check("hoàn tác một bước → bỏ cả lô (để lại bia mộ cho đồng bộ)", len(t.docs()["transactions"]) == 0 and len(t.docs()["tombstones"]["transactions"]) == 9)

    # dừng giữa chừng rồi đọc tiếp; phần lỗi thử lại được
    calls.clear()
    slow = {"fail": True}

    def on_slow(route):
        body = route.request.post_data_json
        n = len(calls) + 1
        if n == 2 and slow["fail"]:
            slow["fail"] = False
            return reply(route, 502, {"status_code": 502, "message": "AI trả lời sai định dạng — thử lại", "data": {"code": "ai_bad_answer"}})
        calls.append(body)
        time.sleep(0.25)
        return reply(route, 200, {"transactions": [tx(10000 * len(calls), "Phần " + str(len(calls)), "x")], "ignored": []})

    p.unroute("**/ai/spending")
    p.route("**/ai/spending", on_slow)
    ev("() => { QL.dialogs.importText(); }")
    p.fill("#bi-text", text)
    p.click("dialog [data-ai]")
    p.wait_for_function("() => document.querySelectorAll('.bi-row').length >= 1")
    p.click("dialog [data-stop]")
    p.wait_for_function("() => /Đã dừng|AI đọc được|phần lỗi/.test(document.querySelector('#bi-state').textContent)", timeout=15000)
    st = p.inner_text("#bi-state")
    check("bấm Dừng → dừng sau phần đang đọc, giữ các khoản đã có, nút đổi thành 'Đọc tiếp'", ("Đã dừng" in st and "Đọc tiếp" in p.inner_text("dialog [data-ai]")) or "phần lỗi" in st, st + " | " + p.inner_text("dialog [data-ai]"))
    if "Đọc tiếp" in p.inner_text("dialog [data-ai]"):
        p.click("dialog [data-ai]")
        p.wait_for_function("() => /AI đọc được|phần lỗi/.test(document.querySelector('#bi-state').textContent)", timeout=15000)
    if p.is_visible("dialog [data-retry]"):
        check("phần AI trả lỗi được nêu tên và thử lại riêng (không đọc lại phần đã xong)", "phần lỗi" in p.inner_text("#bi-state"))
        before = len(calls)
        p.click("dialog [data-retry]")
        p.wait_for_function("() => /AI đọc được/.test(document.querySelector('#bi-state').textContent) && !/phần lỗi/.test(document.querySelector('#bi-state').textContent)", timeout=15000)
        check("thử lại chỉ gọi đúng phần lỗi", len(calls) == before + 1, f"{before} → {len(calls)}")
    check("sau cùng đủ cả 3 phần văn bản", p.locator(".bi-row").count() == 3 and len(calls) == 3, f"{p.locator('.bi-row').count()} dòng, {len(calls)} lượt")
    errs = [e for e in t.errors if "429" not in e and "502" not in e]
    check("nhập hàng loạt: không lỗi console (trừ 429/502 cố ý)", not errs, "; ".join(errs))
    ctx.close()


# --------------------------------------------------------------------------- lỗi giao diện đã sửa
def ui_fixes(browser, base, check, shots, out):
    ctx = browser.new_context(viewport={"width": 360, "height": 740}, service_workers="block")
    t = Tab(ctx, base)
    p, ev = t.page, t.page.evaluate
    t.open()
    p.click(".fab")
    p.wait_for_selector("#tx-amount, dialog input")
    ev("""() => { const d = document.querySelector('dialog[open]'); QL.ui.toast('Đã lưu thử', {action() {}}); return d.querySelector('.toasts .toast') !== null; }""")
    box = ev("""() => { const el = document.querySelector('dialog[open] .toasts .toast'); if (!el) return null; const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return {inside: !!el, hit: !!top && el.contains(top)}; }""")
    check("toast hiện TRONG hộp thoại đang mở và bấm được (trước đây nằm dưới hộp trên điện thoại)", bool(box) and box["inside"] and box["hit"], str(box))
    check("ô ngày của giao dịch có nhãn cho trình đọc màn hình", p.get_attribute("#tx-date", "aria-label") == "Ngày giao dịch")
    p.keyboard.press("Escape")
    p.wait_for_selector("dialog", state="detached")
    check("đóng hộp → toast còn hiệu lực được chuyển ra ngoài", p.locator("#toasts .toast").count() == 1)
    ctx.close()

    ctx = browser.new_context(viewport={"width": 1280, "height": 900}, service_workers="block")
    t = Tab(ctx, base)
    p, ev = t.page, t.page.evaluate
    t.open()
    ev("""() => QL.app.engine.mutate(d => { d = QL.model.upsert(d, 'transactions', {id: 't_an', type: 'expense', date: QL.dates.today(), amount: 45000, categoryId: 'c_gift', accountId: 'a_cash', note: 'Quà', tags: []});
        const c = Object.assign({}, QL.model.find(d.categories, 'c_gift'), {archived: true}); return QL.model.upsert(d, 'categories', c); })""")
    t.go("giao-dich")
    p.click('[data-act="tx-edit"][data-id="t_an"]')
    p.wait_for_selector("#tx-note")
    p.fill("#tx-note", "Quà sinh nhật")
    p.click('dialog [data-save], dialog button.primary')
    p.wait_for_timeout(250)
    tx = next(x for x in t.docs()["transactions"] if x["id"] == "t_an")
    check("giao dịch có danh mục ĐÃ ẨN vẫn sửa và lưu được, giữ nguyên danh mục", tx["note"] == "Quà sinh nhật" and tx["categoryId"] == "c_gift", json.dumps(tx, ensure_ascii=False))
    if p.locator("dialog[open]").count():
        p.keyboard.press("Escape")

    icon0 = ev("() => QL.model.find(QL.app.engine.getDoc().categories, 'c_transport').icon")
    t.go("cai-dat")
    p.click('[data-act="cat-edit"][data-id="c_transport"]')
    p.wait_for_selector("dialog input[name=name]")
    p.fill("dialog input[name=name]", "Đi lại & xe")
    p.click("dialog button[type=submit]")
    p.wait_for_selector("dialog", state="detached")
    cat = ev("() => QL.model.find(QL.app.engine.getDoc().categories, 'c_transport')")
    check("sửa tên danh mục KHÔNG làm đổi biểu tượng", cat["name"] == "Đi lại & xe" and cat["icon"] == icon0, json.dumps(cat, ensure_ascii=False))

    # kéo chọn chữ rồi thả chuột ra nền không được đóng hộp
    p.click('[data-act="cat-new"]')
    p.wait_for_selector("dialog input[name=name]")
    p.fill("dialog input[name=name]", "Thú cưng")
    box = p.locator("dialog input[name=name]").bounding_box()
    p.mouse.move(box["x"] + box["width"] - 6, box["y"] + box["height"] / 2)
    p.mouse.down()
    p.mouse.move(8, 8, steps=6)
    p.mouse.up()
    p.wait_for_timeout(150)
    check("kéo chọn chữ rồi thả chuột ngoài nền → hộp KHÔNG đóng, chữ đã gõ còn nguyên", p.locator("dialog input[name=name]").count() == 1 and p.input_value("dialog input[name=name]") == "Thú cưng")
    p.mouse.click(8, 8)
    p.wait_for_timeout(150)
    check("bấm hẳn vào nền thì vẫn đóng như cũ", p.locator("dialog[open]").count() == 0)

    ev("() => QL.app.engine.mutate(d => QL.model.addSample(d, QL.dates.today()))")
    t.go("cai-dat")
    check("có dữ liệu mẫu → Cài đặt có nút 'Xoá dữ liệu mẫu' như lời nhắc đã hứa", p.locator('[data-act="sample-remove"]').count() == 1)
    p.click('[data-act="sample-remove"]')
    p.wait_for_timeout(200)
    check("xoá dữ liệu mẫu → hết giao dịch mẫu, nút biến mất, dữ liệu thật còn", p.locator('[data-act="sample-remove"]').count() == 0 and any(x["id"] == "t_an" for x in t.docs()["transactions"]))

    # nhãn "Chế độ" không còn bọc nút: bấm vào chữ không đổi giao diện
    ev("() => QL.app.engine.mutate(d => QL.model.setSettings(d, {theme: 'dark'}))")
    p.click("#look-mode")
    p.wait_for_timeout(100)
    check("bấm vào chữ 'Chế độ' không tự đổi về 'Theo máy'", ev("() => QL.app.engine.getDoc().settings.theme") == "dark")
    check("lỗi giao diện đã sửa: không lỗi console", not t.errors, "; ".join(t.errors))
    ctx.close()
