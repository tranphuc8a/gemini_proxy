/* theme.js — bộ giao diện (skin) + chế độ sáng/tối + độ trong suốt + màu nhấn.

   Màu của từng skin nằm ở themes.css (bộ chọn [data-skin="…"][data-mode="…"]); tệp này chỉ quyết định
   gắn thuộc tính nào lên <html>. Nạp trong <head>, TRƯỚC khi vẽ: đọc bản nhớ nhỏ `qlct.look` (không phải
   cả sổ) để trang không nháy giao diện mặc định rồi mới đổi.

   Phần thuần (SKINS, clean, resolve, onAccent) chạy được trong node → kiem.js. */
(function (root) {
  "use strict";
  var QL = root.QL || (root.QL = {});
  var KEY = "qlct.look";

  /* modes: thiếu = có cả sáng lẫn tối; ["dark"] = chỉ có bản tối (chọn Sáng vẫn ra tối). */
  var SKINS = [
    { id: "default", name: "Mặc định", group: "Hệ thiết kế", note: "Xanh dương, bo tròn vừa" },
    { id: "material", name: "Material", group: "Hệ thiết kế", note: "Material You: nút viên thuốc, bề mặt nhuộm màu" },
    { id: "ant", name: "Ant Design", group: "Hệ thiết kế", note: "Gọn, viền mảnh, xanh #1677ff" },
    { id: "blueprint", name: "Blueprint", group: "Hệ thiết kế", note: "Kiểu bảng điều khiển: vuông vức, dày thông tin" },
    { id: "glass", name: "Liquid Glass", group: "Hệ thiết kế", note: "Kính mờ trên nền chuyển màu — chỉnh được độ trong suốt", glass: true },
    { id: "dev", name: "Developer", group: "Hệ thiết kế", note: "Chữ đơn cách, màu trình soạn mã" },
    { id: "nature", name: "Thiên nhiên", group: "Cảm hứng", note: "Xanh lá, màu đất, giấy ngà" },
    { id: "ocean", name: "Đại dương", group: "Cảm hứng", note: "Xanh biển sâu, nền chuyển màu" },
    { id: "sunset", name: "Hoàng hôn", group: "Cảm hứng", note: "Cam – hồng ấm" },
    { id: "sakura", name: "Hoa anh đào", group: "Cảm hứng", note: "Hồng phấn dịu" },
    { id: "paper", name: "Giấy", group: "Cảm hứng", note: "Nâu sepia, chữ có chân — dễ đọc lâu" },
    { id: "oled", name: "Đen tuyệt đối", group: "Cảm hứng", note: "Nền đen thật cho màn OLED", modes: ["dark"] },
    { id: "contrast", name: "Tương phản cao", group: "Cảm hứng", note: "Viền đậm, chữ rõ — dễ nhìn nhất" },
    { id: "github", name: "GitHub", group: "Bảng màu nổi tiếng", note: "Primer sáng / tối" },
    { id: "dracula", name: "Dracula", group: "Bảng màu nổi tiếng", note: "Tím – hồng; bản sáng là Alucard" },
    { id: "nord", name: "Nord", group: "Bảng màu nổi tiếng", note: "Xanh băng Bắc Âu" },
    { id: "solarized", name: "Solarized", group: "Bảng màu nổi tiếng", note: "Vàng kem / xanh cổ vịt" },
    { id: "gruvbox", name: "Gruvbox", group: "Bảng màu nổi tiếng", note: "Hoài cổ, ấm" },
    { id: "tokyo", name: "Tokyo Night", group: "Bảng màu nổi tiếng", note: "Xanh tím đêm thành phố" },
    { id: "catppuccin", name: "Catppuccin", group: "Bảng màu nổi tiếng", note: "Latte / Mocha, màu pastel" },
    { id: "rosepine", name: "Rosé Pine", group: "Bảng màu nổi tiếng", note: "Tím hồng trầm; bản sáng là Dawn" },
    { id: "onedark", name: "One Dark", group: "Bảng màu nổi tiếng", note: "Atom One Dark / One Light" },
    { id: "monokai", name: "Monokai", group: "Bảng màu nổi tiếng", note: "Cổ điển của dân lập trình", modes: ["dark"] }
  ];
  var BY_ID = {};
  SKINS.forEach(function (s) { BY_ID[s.id] = s; });

  var DEFAULTS = { theme: "system", skin: "default", glass: 40, blur: 18, accent: "", density: "comfortable" };

  function int(v, lo, hi, dflt) { v = Math.round(Number(v)); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt; }

  /** Chuẩn hoá phần "giao diện" của cài đặt (dữ liệu có thể đến từ máy khác / bản sao lưu cũ). */
  function clean(s) {
    s = s || {};
    return {
      theme: ["system", "light", "dark"].indexOf(s.theme) !== -1 ? s.theme : DEFAULTS.theme,
      skin: Object.prototype.hasOwnProperty.call(BY_ID, s.skin) ? s.skin : DEFAULTS.skin,
      glass: int(s.glass, 0, 85, DEFAULTS.glass),            // độ trong suốt của bề mặt, %
      blur: int(s.blur, 0, 40, DEFAULTS.blur),               // độ nhoè nền sau kính, px
      accent: typeof s.accent === "string" && /^#[0-9a-f]{6}$/i.test(s.accent) ? s.accent.toLowerCase() : "",
      density: s.density === "compact" ? "compact" : "comfortable"
    };
  }

  /** Cài đặt + máy đang ưa tối hay không → {skin, mode} thật sự dùng. */
  function resolve(s, prefersDark) {
    var c = clean(s), skin = BY_ID[c.skin];
    var mode = c.theme === "system" ? (prefersDark ? "dark" : "light") : c.theme;
    if (skin.modes && skin.modes.indexOf(mode) === -1) mode = skin.modes[0];
    return { skin: skin.id, mode: mode, look: c };
  }

  /** Chữ trên nền màu nhấn: đen hay trắng thì dễ đọc hơn (độ sáng tương đối WCAG). */
  function onAccent(hex) {
    var n = parseInt(hex.slice(1), 16), ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(function (v) {
      v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    var lum = 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    return (lum + 0.05) / 0.05 > 1.05 / (lum + 0.05) ? "#0b1220" : "#ffffff";   // tương phản với đen > với trắng
  }

  /* ------------------------------------------------------------------ DOM */
  var mq = null, current = null;
  function prefersDark() { try { return !!(root.matchMedia && root.matchMedia("(prefers-color-scheme: dark)").matches); } catch (e) { return false; } }

  function apply(settings, remember) {
    var doc = root.document; if (!doc) return null;
    var r = resolve(settings, prefersDark()), c = r.look, de = doc.documentElement;
    current = c;
    de.setAttribute("data-skin", r.skin);
    de.setAttribute("data-mode", r.mode);
    de.setAttribute("data-density", c.density);
    // data-theme: kieu.css dùng cho giao diện mặc định (kể cả khi chưa có JS); skin một chế độ thì ép theo nó.
    var forced = BY_ID[r.skin].modes ? r.mode : (c.theme === "system" ? "" : c.theme);
    if (forced) de.setAttribute("data-theme", forced); else de.removeAttribute("data-theme");
    de.style.setProperty("--ga", String((100 - c.glass) / 100));
    de.style.setProperty("--blur", c.blur + "px");
    if (c.accent) {
      de.setAttribute("data-accent", "1");
      de.style.setProperty("--accent", c.accent);
      de.style.setProperty("--on-accent", onAccent(c.accent));
    } else {
      de.removeAttribute("data-accent");
      de.style.removeProperty("--accent");
      de.style.removeProperty("--on-accent");
    }
    if (remember !== false) { try { root.localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) { /* bị chặn: lần sau nháy một nhịp, không sao */ } }
    paintChrome();
    if (!mq && root.matchMedia) {
      try {
        mq = root.matchMedia("(prefers-color-scheme: dark)");
        var again = function () { if (current && current.theme === "system") apply(current, false); };
        if (mq.addEventListener) mq.addEventListener("change", again); else if (mq.addListener) mq.addListener(again);
      } catch (e) { mq = null; }
    }
    return r;
  }

  /** Thanh trạng thái của trình duyệt / PWA lấy theo màu nền thật của skin. */
  function paintChrome() {
    var doc = root.document;
    if (!doc || !doc.head || !root.getComputedStyle) return;
    var color = "";
    try { color = root.getComputedStyle(doc.documentElement).getPropertyValue("--chrome").trim() || root.getComputedStyle(doc.documentElement).getPropertyValue("--bg").trim(); } catch (e) { return; }
    if (!color) return;
    var metas = doc.head.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i++) { metas[i].removeAttribute("media"); metas[i].setAttribute("content", color); }
  }

  function boot() {
    var saved = null;
    try { saved = JSON.parse(root.localStorage.getItem(KEY) || "null"); } catch (e) { saved = null; }
    if (saved && root.document) apply(saved, false);
  }

  QL.theme = { SKINS: SKINS, DEFAULTS: DEFAULTS, clean: clean, resolve: resolve, onAccent: onAccent, apply: apply, paintChrome: paintChrome, find: function (id) { return BY_ID[id] || null; } };
  if (root.document) boot();
  if (typeof module !== "undefined" && module.exports) module.exports = QL.theme;
})(typeof globalThis !== "undefined" ? globalThis : this);
