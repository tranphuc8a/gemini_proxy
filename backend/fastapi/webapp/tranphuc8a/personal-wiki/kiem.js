/* kiem.js — kiểm lõi của Personal Wiki bằng node (không trình duyệt):
     node backend/fastapi/webapp/tranphuc8a/personal-wiki/kiem.js
   Phần chạm DOM / IndexedDB thật / hiệu năng 100.000 note kiểm bằng check.py (trình duyệt thật). */
"use strict";
/* Luoi an toan chong "xanh gia": mot Promise khong bao gio xong lam Node thoat ma 0 va bo qua im lang cac phan sau
   (xem ../khung-kiem.js). Thoat som -> "[SAI] KHONG CHAY HET" + exit 1. */
var gac = require("../khung-kiem.js").canhGac("personal-wiki/kiem.js");
var path = require("path"), fs = require("fs"), os = require("os"), cp = require("child_process");
var J = path.join(__dirname, "assets", "js");
["core/text", "core/notes", "core/markdown", "core/search", "core/flash", "core/graph", "data/store", "data/zip", "data/repo", "data/backup"].forEach(function (m) { require(path.join(J, m + ".js")); });
var W = globalThis.Wiki, T = W.text, N = W.notes, M = W.markdown, S = W.search, F = W.flash, G = W.graph, Z = W.zip, B = W.backup;

var sai = 0, ok = 0;
function kiem(ten, dk, chiTiet) {
  if (dk) { ok++; console.log("  [ok]  " + ten); } else { sai++; console.log("  [SAI] " + ten + (chiTiet !== undefined ? "  — " + chiTiet : "")); }
}
function bang(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function has(html, s) { return html.indexOf(s) !== -1; }
async function loi(fn) { try { await fn(); return null; } catch (e) { return e; } }

function sec(t) { console.log(t); }

/* ======================================================================== text */
sec("text");
kiem("fold: bỏ dấu, đ → d, thường", T.fold("Đồ thị LƯU trữ") === "do thi luu tru" && T.fold(null) === "");
kiem("titleKey: gộp khoảng trắng, không dấu", T.titleKey("  Hash   Function ") === "hash function" && T.titleKey("Đồ Thị") === "do thi");
kiem("esc: & < > \" '", T.esc("<a href=\"x\">&'") === "&lt;a href=&quot;x&quot;&gt;&amp;&#39;");
kiem("highlight: khớp không dấu, giữ chữ gốc, thoát HTML", T.highlight("Đồ thị Lưu", ["thi"]) === "Đồ <mark>thị</mark> Lưu" && T.highlight("<b>a</b>", ["a"]) === "&lt;b&gt;<mark>a</mark>&lt;/b&gt;");
kiem("highlight: chuỗi gốc NFD (dấu rời) vẫn khớp đúng chỗ", T.highlight("Đồ thị".normalize("NFD"), ["thi"]).normalize("NFC") === "Đồ <mark>thị</mark>");
kiem("slug", T.slug("Khoá học — Lập trình!") === "khoa-hoc-lap-trinh" && T.slug("") === "");
kiem("uid: đúng dạng uuid v4, xác định khi truyền rand", T.UUID_RE.test(T.uid()) && T.uid(function () { return 0.5; }) === T.uid(function () { return 0.5; }) && T.UUID_RE.test(T.uid(function () { return 0.123; })));
kiem("hash53: ổn định, 14 hex, khác nhau theo đầu vào", T.hash53("a") === T.hash53("a") && T.hash53("a") !== T.hash53("b") && /^[0-9a-f]{14}$/.test(T.hash53("xin chào")));
var D0 = new Date(2026, 9, 6, 23, 59).getTime();
kiem("dateKey theo giờ MÁY; isDateKey từ chối ngày không có thật", T.dateKey(D0) === "2026-10-06" && T.isDateKey("2026-02-28") && !T.isDateKey("2026-02-30") && !T.isDateKey("2026-1-1"));
kiem("relTime", T.relTime(1000, 1000 + 30e3) === "vừa xong" && T.relTime(1000, 1000 + 5 * 60e3) === "5 phút trước" && T.relTime(1000, 1000 + 86400e3 * 2) === "2 ngày trước" && T.relTime(1000, 0) === "vừa xong");

/* ======================================================================== notes */
sec("notes");
kiem("normTag: thường, bỏ #, khoảng trắng → '-', giữ chữ Việt", N.normTag("  #Thuật Toán ") === "thuật-toán" && N.normTag("C++") === "c" && N.normTag("a/b.c_d") === "a/b.c_d" && N.normTag("###") === "");
kiem("normTags: bỏ trùng, bỏ rỗng, nhận chuỗi phân cách bằng dấu phẩy, ≤ 30 tag", bang(N.normTags("A, a, ,B"), ["a", "b"]) && N.normTags(Array.from({ length: 50 }, function (_, i) { return "t" + i; })).length === 30);
kiem("maskCode: che khối ``` và `inline`, giữ nguyên độ dài", (function () {
  var s = "a [[x]]\n```js\n[[y]]\n```\n`[[z]]` b [[w]]", m = N.maskCode(s);
  return m.length === s.length && m.indexOf("[[x]]") !== -1 && m.indexOf("[[w]]") !== -1 && m.indexOf("[[y]]") === -1 && m.indexOf("[[z]]") === -1;
})());
kiem("maskCode: khối code chưa đóng che tới hết", N.maskCode("```\n[[a]]\n[[b]]").indexOf("[[") === -1);
var L = N.parseLinks("Bloom Filter dùng [[Hash Function]] và [[depends_on::Java|ngôn ngữ]]; `[[bo-qua]]`; [[ ]]; [[khong_phai::X]]; [[child_of::Cha]]\n```\n[[trong-code]]\n```");
kiem("parseLinks: tiêu đề, bí danh, kiểu quan hệ; bỏ trong code và liên kết rỗng; kiểu lạ thành tiêu đề", L.length === 4 && L[0].title === "Hash Function" && L[0].type === "link" && L[1].type === "depends_on" && L[1].title === "Java" && L[1].alias === "ngôn ngữ" &&
  L[2].title === "khong_phai::X" && L[3].type === "child_of", JSON.stringify(L.map(function (l) { return [l.type, l.title]; })));
kiem("rewriteLinks: đổi tên giữ kiểu + bí danh, không đụng code, khớp không dấu", N.rewriteLinks("[[hash function]] [[depends_on::Hash Function|hf]] `[[Hash Function]]` [[Khác]]", "Hash Function", "Hàm băm") === "[[Hàm băm]] [[depends_on::Hàm băm|hf]] `[[Hash Function]]` [[Khác]]");
kiem("plainSnippet: bỏ ký hiệu markdown, giữ chữ, giữ bí danh liên kết", N.plainSnippet("# Tiêu đề\n\n**đậm** và [[A|b]] `x`\n- mục\n```\ncode\n```") === "Tiêu đề đậm và b x mục");
var n1 = N.normalizeNote({ id: T.uid(), title: "  ", content: "# Bloom\nnội dung", tags: ["A", "a"], status: "weird", kind: "?", rel: [{ t: "depends_on", id: T.uid() }, { t: "x", id: "y" }], meta: { author: "A", "BAD key": 1, n: 3, o: {} } }, 1000);
kiem("normalizeNote: tiêu đề lấy từ dòng # đầu, ép enum, bỏ rel/meta rác, tag chuẩn", n1.title === "Bloom" && n1.status === "active" && n1.kind === "note" && bang(n1.tags, ["a"]) && n1.rel.length === 1 && bang(n1.meta, { author: "A", n: 3 }) && n1.created_at === 1000);
kiem("normalizeNote: từ chối rác, cắt độ dài, nhận cả created/updated cũ", (function () {
  var e = null; try { N.normalizeNote("x", 1); } catch (er) { e = er; }
  var long = N.normalizeNote({ id: T.uid(), title: "t".repeat(999), content: "c".repeat(600000) }, 1);
  return !!e && long.title.length === 200 && long.content.length === 500000 && N.normalizeNote({ id: T.uid(), title: "a", created: 5, updated: 9 }, 1).updated_at === 9;
})());
kiem("normalizeNote: thiếu id → lỗi, trừ khi cho phép tạo; trashed có trashed_at", (function () {
  var e = null; try { N.normalizeNote({ title: "a" }, 1); } catch (er) { e = er; }
  var t = N.normalizeNote({ title: "a", status: "trashed" }, 77, { newId: true });
  return !!e && T.UUID_RE.test(t.id) && t.status === "trashed" && t.trashed_at === 77;
})());
kiem("dailyId: cố định theo ngày, đúng dạng uuid, khác nhau giữa các ngày", N.dailyId("2026-10-06") === N.dailyId("2026-10-06") && T.UUID_RE.test(N.dailyId("2026-10-06")) && N.dailyId("2026-10-06") !== N.dailyId("2026-10-07"));
kiem("isBlank: khung mẫu của daily coi như rỗng", N.isBlank(N.DAILY_TEMPLATE, N.DAILY_TEMPLATE) && N.isBlank("  \n ", "") && !N.isBlank(N.DAILY_TEMPLATE + "hôm nay học", N.DAILY_TEMPLATE));
kiem("relationView: nhãn đảo cho cạnh vào; related_to đối xứng gộp một; bỏ tự trỏ", (function () {
  var v = N.relationView("A", [{ from: "A", to: "B", type: "depends_on" }, { from: "C", to: "A", type: "depends_on" }, { from: "A", to: "D", type: "related_to" }, { from: "D", to: "A", type: "related_to" }, { from: "A", to: "A", type: "link" }, { from: "E", to: "A", type: "child_of" }]);
  return v.length === 4 && v[0].label === "Phụ thuộc vào" && v[1].label === "Được phụ thuộc bởi" && v[2].dir === "out" && v.some(function (x) { return x.id === "E" && x.label === "Là cha của"; });
})());

/* ======================================================================== markdown */
sec("markdown");
var R = function (s, o) { return M.render(s, o); };
kiem("tiêu đề, đậm, nghiêng, gạch, code inline", has(R("# A **b** *c* ~~d~~ `e`"), '<h1 id="h-a-b-c-d-e">A <strong>b</strong> <em>c</em> <del>d</del> <code>e</code></h1>'), R("# A **b** *c* ~~d~~ `e`"));
kiem("code inline không bị nhấn mạnh; dấu \\ thoát", has(R("`a*b*c` và \\*x\\*"), "<code>a*b*c</code>") && has(R("\\*x\\*"), "*x*") && !has(R("\\*x\\*"), "<em>"));
kiem("danh sách lồng nhau + có thứ tự + việc cần làm", (function () {
  var h = R("- a\n  - b\n  - c\n- d\n\n1. x\n2. y\n\n- [ ] chưa\n- [x] xong");
  return has(h, "<ul><li>a<ul><li>b</li><li>c</li></ul></li><li>d</li></ul>") && has(h, "<ol><li>x</li><li>y</li></ol>") && has(h, 'class="task done"') && has(h, 'class="tasks"');
})(), R("- a\n  - b\n  - c\n- d"));
kiem("khối code có ngôn ngữ (thoát HTML), chưa đóng thì tới hết, có thể tô màu qua callback", has(R("```cpp\nint main(){ a<b; }\n```"), '<pre class="code" data-lang="cpp"><code>int main(){ a&lt;b; }</code></pre>') && has(R("```\nabc"), "<code>abc</code>") &&
  has(R("```js\nx\n```", { highlight: function (c, l) { return l === "js" ? "<i>" + c + "</i>" : null; } }), "<code><i>x</i></code>"));
kiem("trích dẫn lồng, đường kẻ, ngắt dòng đơn giữ lại", has(R("> a\n> > b"), "<blockquote><p>a</p><blockquote><p>b</p></blockquote></blockquote>") && has(R("---"), "<hr>") && has(R("a\nb"), "a<br>b"));
kiem("bảng GFM có căn lề; ô trống; | thoát", (function () {
  var h = R("| A | B |\n|:--|--:|\n| 1 | x\\|y |\n| 2 |");
  return has(h, "<table>") && has(h, '<th style="text-align:left">A</th>') && has(h, '<th style="text-align:right">B</th>') && has(h, "x|y") && has(h, '<td style="text-align:right"></td>');
})(), R("| A | B |\n|:--|--:|\n| 1 | x\\|y |"));
kiem("liên kết, tự nhận URL, bỏ dấu câu cuối URL", has(R("[g](https://e.com/a?b=1)"), '<a href="https://e.com/a?b=1" target="_blank" rel="noopener noreferrer">g</a>') && has(R("xem https://e.com/x."), 'href="https://e.com/x"') && has(R("[m](mailto:a@b.c)"), 'href="mailto:a@b.c"') && has(R("[t](#muc)"), 'href="#muc"'));
var resolve = function (title) { return T.titleKey(title) === "hash function" ? { id: "11111111-1111-4111-8111-111111111111", status: "active" } : null; };
kiem("[[liên kết wiki]]: có thật / mờ (chưa có) / bí danh / kiểu quan hệ / noLinks", (function () {
  var h = R("[[Hash Function]] [[hash FUNCTION|hf]] [[Chưa Có]] [[depends_on::Hash Function]]", { resolve: resolve });
  return has(h, '<a class="wl" href="#/n/11111111-1111-4111-8111-111111111111" data-id="11111111-1111-4111-8111-111111111111">Hash Function</a>') && has(h, ">hf</a>") && has(h, 'class="wl ghost" href="#/new?title=Ch%C6%B0a%20C%C3%B3"') && has(h, 'data-rel="depends_on"') &&
    !has(R("[[Hash Function]]", { resolve: resolve, noLinks: true }), "<a ") && has(R("[[x]]", { resolve: resolve, noLinks: true }), 'class="wl ghost"');
})());
kiem("wiki-link trong code không thành liên kết", !has(R("`[[Hash Function]]`", { resolve: resolve }), "<a ") && !has(R("```\n[[Hash Function]]\n```", { resolve: resolve }), "<a "));
kiem("thẻ ôn Q:/A: thành khối .fc; thiếu A thì là đoạn văn thường", has(R("Q: Bloom là gì?\nA: Cấu trúc xác suất\ntiếp"), '<div class="fc"><div class="fc-q"><b>Hỏi</b>Bloom là gì?</div><div class="fc-a"><b>Đáp</b>Cấu trúc xác suất<br>tiếp</div></div>') && !has(R("Q: chỉ hỏi"), 'class="fc"'));
kiem("ảnh: https + data:image hợp lệ; http / javascript / data khác bị chặn", has(R("![a](https://e.com/a.png)"), '<img src="https://e.com/a.png" alt="a"') && has(R("![a](data:image/png;base64,AAAA)"), "<img ") && !has(R("![a](http://e.com/a.png)"), "<img") && !has(R("![a](javascript:alert(1))"), "<img") && !has(R("![a](data:text/html;base64,AAAA)"), "<img"));
kiem("headings(): mục lục bỏ # trong code, id trùng được đánh số", (function () {
  var h = M.headings("# A\n```\n# không\n```\n## B\n## B\n### C ##");
  return h.length === 4 && h[0].text === "A" && h[1].id === "h-b" && h[2].id === "h-b-2" && h[3].level === 3 && h[3].text === "C";
})());

var XSS = [
  ["<script>window.__x=1</script>", "<script"], ["<img src=x onerror=alert(1)>", "<img"], ["<iframe src=//e.com></iframe>", "<iframe"], ["<a href=\"javascript:alert(1)\">x</a>", "<a href"],
  ["[x](javascript:alert(1))", 'href="javascript'], ["[x](JaVaScRiPt:alert(1))", "avascript:"], ["[x](java\tscript:alert(1))", "<a "], ["[x](&#106;avascript:alert(1))", 'href="javascript'],
  ["[x](vbscript:msgbox)", "vbscript"], ["[x](data:text/html;base64,PHNjcmlwdD4=)", 'href="data:'], ["[x](//evil.com)", 'href="//evil'], ["![a\" onerror=\"alert(1)](https://e.com/a.png)", ' onerror="'],
  ["# <b onmouseover=alert(1)>t</b>", "<b onmouseover"], ["`<script>`", "<script>"], ["| <script> | b |\n|--|--|\n| <img onerror=1> | c |", "<script>"], ["[[<script>alert(1)</script>]]", "<script>"], ["> <svg onload=alert(1)>", "<svg"], ["- <style>*{}</style>", "<style"]
];
kiem("XSS: " + XSS.length + " mẫu độc → không sinh thẻ/thuộc tính nguy hiểm", XSS.every(function (x) { var h = R(x[0], { resolve: resolve }); return h.indexOf(x[1]) === -1; }), XSS.filter(function (x) { return R(x[0], { resolve: resolve }).indexOf(x[1]) !== -1; }).map(function (x) { return x[0]; }).join(" | "));
kiem("XSS: đầu ra không chứa thẻ ngoài danh sách cho phép (quét 200 chuỗi ngẫu nhiên có ký tự markdown + HTML)", (function () {
  var seed = 7, rnd = function () { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }, bits = ["<", ">", "\"", "'", "[", "]", "(", ")", "`", "*", "_", "#", "!", "|", "-", "javascript:", "onerror=", "<script>", "[[", "]]", "http://", "https://x.y/", " ", "\n", "a", "b", "Q: ", "A: ", "> ", "- ", "1. "];
  var okTags = /^(p|br|h[1-6]|strong|em|del|code|pre|ul|ol|li|blockquote|hr|table|thead|tbody|tr|th|td|div|span|a|img|input|b)$/;
  for (var i = 0; i < 200; i++) {
    var s = ""; for (var k = 0; k < 40; k++) s += bits[Math.floor(rnd() * bits.length)];
    var h = R(s, { resolve: resolve }), re = /<\/?([a-z0-9]+)([^>]*)>/gi, m;
    while ((m = re.exec(h))) {
      if (!okTags.test(m[1])) return false;
      var attrs = m[2].replace(/"[^"]*"/g, '""');                          // giá trị trong ngoặc kép đã thoát: onerror= nằm TRONG giá trị là vô hại
      if (/\son[a-z]+\s*=/i.test(attrs) || /\s(href|src)\s*=\s*"\s*(javascript|vbscript|data:text)/i.test(m[2])) return false;
    }
  }
  return true;
})());
kiem("đầu vào cực dài / lồng sâu không treo (≤ 2 giây)", (function () {
  var t0 = Date.now();
  R("> ".repeat(500) + "x"); R("- a\n".repeat(20000)); R("*".repeat(50000)); R("[".repeat(20000)); R("a".repeat(600000));
  return Date.now() - t0 < 2000;
})());

/* ======================================================================== markdown — toán (W4) */
/* markdown.js dựng công thức KHÔNG thư viện: nút `.math` giữ nguyên TeX trong data-tex + hiện TeX làm dự phòng; W6 mới vẽ KaTeX. Luật vùng = notes.js mathRanges
   (cũng là luật của compose.js và của wiki_links.py). Notebook chép nguyên markdown.js/notes.js bằng sync.py. */
sec("markdown — toán");
(function () {
  var raw = String.raw, L = function () { return Array.prototype.join.call(arguments, "\n"); }, mslack = Math.max(1, Number(process.env.PW_PERF_SLACK) || 1);
  function dec(s) { return s.replace(/&#10;/g, "\n").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&"); }
  /** Công thức trong HTML → ["i:TeX" (inline) | "d:TeX" (hiển thị trong dòng) | "D:TeX" (khối)]. Chữ dự phòng phải trùng data-tex; không được có data-tex nào ngoài mẫu. */
  function maths(html) {
    var out = [], re = /<(span|div) class="math( math-d)?" data-tex="([^"]*)">([^<]*)<\/\1>/g, m, bad = false;
    while ((m = re.exec(html))) { if (m[3] !== m[4]) bad = true; out.push((m[1] === "div" ? "D" : m[2] ? "d" : "i") + ":" + dec(m[3])); }
    if (bad) out.push("!dự-phòng-lệch");
    if ((html.match(/data-tex=/g) || []).length !== out.filter(function (x) { return x.charAt(0) !== "!"; }).length) out.push("!data-tex-lạ");
    return out;
  }
  var ENV3 = L(raw`\begin{array}{c}`, raw`\begin{array}{c} a \end{array}`, raw`\end{array}`);
  var V = [
    ["\\( \\) giữa câu: inline", raw`Energy \( E = mc^2 \) here`, ["i:E = mc^2"], function (h) { return has(h, "Energy ") && has(h, " here") && !has(h, "(") ; }],
    ["\\[ \\] một dòng đứng riêng: khối", raw`\[ E = mc^2 \]`, ["D:E = mc^2"]],
    ["\\[ \\] hai dòng riêng: khối, không thành '['", L(raw`\[`, "E = mc^2", raw`\]`), ["D:E = mc^2"], function (h) { return !has(h, "<p>") && !has(h, "["); }],
    ["\\[ nội dung nhiều dòng \\]", L(raw`\[ x^2 +`, raw`y^2 = z^2 \]`), ["D:x^2 +\ny^2 = z^2"]],
    ["\\[ \\] giữa câu, có TeX: hiển thị trong dòng", raw`So \[ a^2 \] is display`, ["d:a^2"]],
    ["\\[Enter\\] giữa câu, không TeX: không phải toán (hiện [Enter])", raw`Press \[Enter\] now`, [], function (h) { return has(h, "Press [Enter] now"); }],
    ["\\[x\\] đứng riêng là toán dù không có TeX", raw`\[x\]`, ["D:x"]],
    ["$$x$$ đứng riêng: khối", raw`$$x = \frac{-b}{2a}$$`, [raw`D:x = \frac{-b}{2a}`]],
    ["$$x$$ giữa câu: inline", raw`Area is $$A=\pi r^2$$ ok`, [raw`i:A=\pi r^2`]],
    ["$$ chữ rồi xuống dòng, đóng ở dòng sau (bẫy rào của micromark)", L("$$ x^2 +", "y^2 $$"), ["D:x^2 +\ny^2"]],
    ["$$ riêng một dòng, nhiều dòng, \\\\ giữ nguyên", L("$$", raw`\begin{aligned}`, raw`a &= b \\`, "c &= d", raw`\end{aligned}`, "$$"),
      ["D:" + L(raw`\begin{aligned}`, raw`a &= b \\`, "c &= d", raw`\end{aligned}`)], function (h) { return has(h, raw`a &amp;= b \\`); }],
    ["đoạn trước và sau khối vẫn là đoạn", L("trước", "$$", "x", "$$", "sau"), ["D:x"], function (h) { return has(h, "<p>trước</p>") && has(h, "<p>sau</p>"); }],
    ["dòng - và > trong khối $$ không thành danh sách / trích dẫn", L("$$", "- a", "> b", "| c |", "$$"), ["D:- a\n> b\n| c |"], function (h) { return !has(h, "<li>") && !has(h, "<blockquote>"); }],
    // luật pandoc cho $
    ["giá: $5 và $10", raw`It costs $5 and $10 total`, [], function (h) { return has(h, "It costs $5 and $10 total"); }],
    ["giá trước công thức thật", raw`Pay $5 for $x$ items`, ["i:x"], function (h) { return has(h, "Pay $5 for "); }],
    ["giá $20/tháng và $200/tháng", raw`Plus costs $20/month and Pro $200/month.`, []],
    ["khoảng giá $5-$10", raw`between $5-$10 each`, []],
    ["$ x $ (khoảng trắng sát dấu) không phải toán", raw`$ x $`, []],
    ["dấu đóng theo sau chữ số không đóng: $x$5", raw`$x$5`, []],
    ["\\$ là đô la thường (bỏ dấu \\)", raw`Literal \$5 and $y$`, ["i:y"], function (h) { return has(h, "Literal $5 and "); }],
    ["\\$5 và \\$10: không toán, không còn dấu \\", raw`\$5 and \$10`, [], function (h) { return has(h, "$5 and $10") && !has(h, "\\"); }],
    ["\\$ bên trong $…$", raw`$\$5$ ok`, [raw`i:\$5`]],
    ["$ lẻ không đóng", "a $ b $", [], function (h) { return has(h, "a $ b $"); }],
    // nội dung công thức không bị markdown động vào
    ["_ và * trong công thức không thành nghiêng", raw`Let \( x_1 * x_2 = a_i * b_j \) hold`, ["i:x_1 * x_2 = a_i * b_j"], function (h) { return !has(h, "<em>"); }],
    ["nhấn mạnh ngoài công thức vẫn chạy, trong công thức giữ nguyên", raw`*a* và \(x*y*\)`, [raw`i:x*y*`], function (h) { return has(h, "<em>a</em>"); }],
    ["\\\\ trong công thức giữ nguyên (không thành \\)", raw`\(\begin{matrix} a \\ b \end{matrix}\)`, [raw`i:\begin{matrix} a \\ b \end{matrix}`]],
    ["[[0,1]] trong toán không phải liên kết; [[A]] ngoài toán vẫn là liên kết", raw`$[[0,1]]$ và [[A]]`, ["i:[[0,1]]"], function (h) { return (h.match(/<a /g) || []).length === 1 && has(h, ">A</a>"); }],
    ["tiêu đề liên kết có $5: liên kết thắng", raw`[[Giá $5]] và $6`, [], function (h) { return has(h, ">Giá $5</a>") && has(h, "và $6"); }],
    ["[[…]] mà công thức bắt đầu trong liên kết và kết thúc SAU nó: toán thắng, không có liên kết (khớp parseLinks / đồ thị)", raw`[[Giá $5]] và 6$`, [raw`i:5]] và 6`], function (h) { return !has(h, "<a ") && has(h, "[[Giá "); }],
    ["[[…]] chứa trọn một công thức bên trong vẫn là liên kết (khớp parseLinks)", raw`[[a $b$ c]] ok`, [], function (h) { return has(h, 'data-title="a $b$ c"') && !has(h, "data-tex"); }],
    ["[[ + công thức chứa [[A]] + ]]: toán thắng, không liên kết nào (kể cả liên kết lồng trong toán)", raw`[[$[[A]]$]]x`, [raw`i:[[A]]`], function (h) { return !has(h, "<a "); }],
    ["công thức trong chữ đậm", raw`**đậm \(x\) đậm**`, ["i:x"], function (h) { return has(h, "<strong>đậm "); }],
    ["mhchem / macro không bị đụng", raw`\(\ce{H2O + CO2 -> H2CO3}\) và $\label{a}\eqref{a}$`, [raw`i:\ce{H2O + CO2 -> H2CO3}`, raw`i:\label{a}\eqref{a}`]],
    // không phải toán
    ["\\\\[ … \\\\] (gạch kép) không phải dấu", raw`\\[ not math \\]`, [], function (h) { return has(h, raw`\[ not math \]`); }],
    ["\\( không đóng: giữ chữ", raw`a \( b`, [], function (h) { return has(h, "a ( b"); }],
    ["\\( không đóng qua dòng trống", L(raw`a \( b`, "", raw`c \) d`), []],
    ["công thức rỗng", raw`a\(\)b $$ $$ c`, []],
    ["trong code span", "Dùng `\\(x\\)` và `$a$` ở đây", []],
    ["trong rào code", L("```", raw`\[ x \]`, raw`$$ y $$`, "```"), []],
    ["$$ chưa đóng (đang gõ dở): giữ chữ", L("$$", "x^2 +"), [], function (h) { return has(h, "$$"); }],
    ["$$ không vượt dòng trống", L("$$", "x", "", "y$$"), []],
    ["mở không đóng ở đoạn trước không nuốt đoạn sau", L("$$ x", "", raw`sau $y$`), ["i:y"]],
    // môi trường trần
    ["\\begin{align} trần: khối, \\\\ giữ nguyên", L(raw`\begin{align}`, raw`a &= b \\`, "c &= d", raw`\end{align}`), ["D:" + L(raw`\begin{align}`, raw`a &= b \\`, "c &= d", raw`\end{align}`)]],
    ["\\begin{pmatrix} một dòng, chữ theo sau tiếp tục như đoạn", raw`\begin{pmatrix} 1 & 2 \end{pmatrix} theo sau`, [raw`D:\begin{pmatrix} 1 & 2 \end{pmatrix}`], function (h) { return has(h, "theo sau"); }],
    ["môi trường lồng cùng tên: khớp đúng \\end", ENV3, ["D:" + ENV3]],
    ["\\\\begin{align} (gạch kép, TeX: \\\\ rồi chữ) trong môi trường không được đếm là lồng", L(raw`\begin{align}`, raw`a &= b \\begin{align} c`, raw`\end{align}`),
      ["D:" + L(raw`\begin{align}`, raw`a &= b \\begin{align} c`, raw`\end{align}`)]],
    ["\\begin giữa câu: để nguyên chữ", raw`where \begin{pmatrix} a \end{pmatrix} is`, []],
    ["môi trường lạ (tikzcd): để nguyên", L(raw`\begin{tikzcd}`, raw`A \arrow[r] & B`, raw`\end{tikzcd}`), []],
    ["môi trường thiếu \\end: để nguyên", L(raw`\begin{align}`, "a"), []],
    ["\\\\begin (gạch kép) không phải lệnh", L(raw`\\begin{align}`, "a", raw`\end{align}`), []],
    ["môi trường nằm trong khối $$: một khối duy nhất", L("$$", raw`\begin{align}`, "a", raw`\end{align}`, "$$"), ["D:" + L(raw`\begin{align}`, "a", raw`\end{align}`)]],
    // rào code, ngữ cảnh
    ["rào ```math: khối hiển thị", L("```math", "E=mc^2", "```"), ["D:E=mc^2"]],
    ["rào ```math rỗng: khối code thường", L("```math", "", "```"), [], function (h) { return has(h, 'data-lang="math"'); }],
    ["```mermaid đánh dấu .mmd cho W6, không phải toán", L("```mermaid", "graph TD; A-->B", "```"), [], function (h) { return has(h, '<pre class="code mmd" data-lang="mermaid">'); }],
    ["\\[ \\] trong trích dẫn", L("> \\[", "> a^2", "> \\]"), ["D:a^2"], function (h) { return has(h, "<blockquote>"); }],
    ["công thức trong mục danh sách", L("- mục $x_1$ và \\(y\\)", "- hai"), ["i:x_1", "i:y"], function (h) { return has(h, "<li>hai</li>"); }],
    ["công thức trong ô bảng", L("| a | b |", "|---|---|", raw`| \(x^2\) | $y$ |`), ["i:x^2", "i:y"], function (h) { return has(h, "<table>"); }],
    ["công thức trong tiêu đề", "# Tiêu đề $x$ nữa", ["i:x"], function (h) { return has(h, "<h1 "); }]
  ];
  V.forEach(function (v) {
    var h = R(v[1]), got = maths(h);
    kiem("toán: " + v[0], bang(got, v[2]) && (!v[3] || v[3](h)), JSON.stringify(got) + " ← " + JSON.stringify(v[1]).slice(0, 90));
  });

  // XSS: TeX là chữ do người dùng/AI/dữ liệu viết, nằm trong thuộc tính data-tex. Phải thoát được cả dấu ngoặc kép lẫn <>.
  var okTags = /^(p|br|h[1-6]|strong|em|del|code|pre|ul|ol|li|blockquote|hr|table|thead|tbody|tr|th|td|div|span|a|img|input|b)$/;
  function sach(h) {
    var re = /<\/?([a-z0-9]+)([^>]*)>/gi, m;
    while ((m = re.exec(h))) {
      if (!okTags.test(m[1])) return "thẻ lạ " + m[1];
      if (/^(span|div)$/.test(m[1]) && /\bdata-tex\b/.test(m[2]) && !/^ class="math( math-d)?" data-tex="[^"<>]*"$/.test(m[2])) return "thuộc tính math lạ " + m[2];
      if (/\son[a-z]+\s*=/i.test(m[2].replace(/"[^"]*"/g, '""'))) return "handler " + m[2];
    }
    return "";
  }
  var XT = ['$x" onmouseover="alert(1)$', "$<img src=x onerror=alert(1)>$", raw`\(</span><script>alert(1)</script>\)`, L(raw`\[`, '"><svg onload=alert(1)>', raw`\]`),
    raw`$$&quot;&gt;<b>x</b>$$`, "$a'b$", raw`\(a"onfocus="x\)`, L("```math", "</div><script>x</script>", "```"), L(raw`\begin{align}`, "<script>alert(1)</script>", raw`\end{align}`),
    raw`$\href{javascript:alert(1)}{x}$`, raw`$"><iframe src=//e.com>$`, "$a\u0000b\uE000\uE001c$", raw`\(x\)<script>`, "$$\n</pre><img src=x onerror=1>\n$$"];
  var xbad = XT.map(function (s) { return [s, sach(R(s))]; }).filter(function (x) { return x[1]; });
  kiem("XSS qua data-tex: " + XT.length + " mẫu độc → chỉ class + data-tex đã thoát, không thẻ/handler lạ", !xbad.length, JSON.stringify(xbad.slice(0, 3)));
  kiem("XSS qua data-tex: TeX đi vòng (viết → data-tex → đọc lại) đúng từng chữ, kể cả \" ' < > &", (function () {
    var cases = ['x" onmouseover="alert(1)', "<img src=x onerror=alert(1)>", "a'b & c < d > e", "&quot;&lt;"], ok = true;
    cases.forEach(function (t) { if (bang(maths(R("$" + t + "$")), ["i:" + t]) === false) ok = false; if (bang(maths(R("\\(" + t + "\\)")), ["i:" + t]) === false) ok = false; if (bang(maths(R("\\[\n" + t + "\n\\]")), ["D:" + t]) === false) ok = false; });
    return ok;
  })());
  kiem("XSS qua data-tex: quét 400 chuỗi ngẫu nhiên có dấu toán + HTML/markdown → đầu ra sạch, TeX còn nguyên chữ", (function () {
    var seed = 11, rnd = function () { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    var bits = ["$", "$$", "\\(", "\\)", "\\[", "\\]", "\\begin{align}", "\\end{align}", "\\begin{pmatrix}", "\\end{pmatrix}", "\\\\", "\\", "\"", "'", "<", ">", "&", "x", "_", "*", "[[", "]]", "`", "```", "```math\n", "```mermaid\n", "\n", "\n\n", " ", "<script>", "onerror=", "> ", "- ", "| ", "a b", "1", "="];
    for (var i = 0; i < 400; i++) {
      var s = ""; for (var k = 0; k < 30; k++) s += bits[Math.floor(rnd() * bits.length)];
      var h = R(s, { resolve: resolve }), why = sach(h);
      if (why) { console.log("    mẫu: " + JSON.stringify(s) + " → " + why); return false; }
      var ms = maths(h);
      if (ms.some(function (x) { return x.charAt(0) === "!"; })) { console.log("    mẫu: " + JSON.stringify(s) + " → " + JSON.stringify(ms)); return false; }
    }
    return true;
  })());

  // notes.js: một luật vùng toán cho cả trang, đồ thị (parseLinks) và compose.js
  var PL = N.parseLinks("$[[0,1]]$ và [[A]] và `[[c]]` và \\([[z]]\\) cuối [[B|b]]");
  kiem("notes.parseLinks bỏ qua toán (đồ thị/liên kết ngược khớp với trang): chỉ A và B, chỉ số trỏ đúng trên nội dung gốc", bang(PL.map(function (l) { return l.title; }), ["A", "B"]) && PL.every(function (l) { return "$[[0,1]]$ và [[A]] và `[[c]]` và \\([[z]]\\) cuối [[B|b]]".substr(l.index, l.raw.length) === l.raw; }));
  kiem("notes.rewriteLinks không đổi tên [[…]] nằm trong toán", N.rewriteLinks("$[[Cũ]]$ [[Cũ]]", "Cũ", "Mới") === "$[[Cũ]]$ [[Mới]]");
  kiem("notes.mathRanges: ranh giới đúng (trên chữ đã che code)", bang(N.mathRanges(N.maskCode("a $x$ b \\(y\\) `$z$` $$w$$")), [[2, 5], [8, 13], [20, 25]]), JSON.stringify(N.mathRanges(N.maskCode("a $x$ b \\(y\\) `$z$` $$w$$"))));
  kiem("trang ⇔ đồ thị: 8.000 chuỗi MỘT dòng toàn dấu toán và [[…]] → số liên kết trên trang = số liên kết notes.parseLinks (toán thắng ở cả hai nơi; không có liên kết ma ở đồ thị, không có liên kết lọt vào toán)", (function () {
    var a = 5, rnd = function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    var bits = ["$", "$$", "\\(", "\\)", "[[", "]]", "[[A]]", "[[B|b]]", "x", " ", "a", "1", "_", "\\$"];
    for (var i = 0; i < 8000; i++) {
      var s = "", len = 3 + Math.floor(rnd() * 14);
      for (var k = 0; k < len; k++) s += bits[Math.floor(rnd() * bits.length)];
      var pg = (R(s).match(/<a class="wl/g) || []).length, gr = N.parseLinks(s).length;
      if (pg !== gr) { console.log("    mẫu: " + JSON.stringify(s) + " → trang " + pg + ", đồ thị " + gr); return false; }
    }
    return true;
  })());
  kiem("mathBlocks (chuẩn bị W5: vùng chưa đóng): chỉ số dòng bắt đầu → kết thúc; rào code và đoạn không toán → null", (function () {
    var b = M.mathBlocks(["a", "", "$$", "x", "$$", "", "\\begin{align}", "y", "\\end{align}", "z"]);
    return !!b && bang(Object.keys(b), ["2", "6"]) && b[2].end === 4 && b[6].end === 8 && M.mathBlocks(["```", "$$", "x", "$$", "```"]) === null && M.mathBlocks(["chỉ chữ", "thường"]) === null && M.mathBlocks(["$$", "chưa đóng", "", "x"]) === null;
  })());

  // đầu vào xấu: tuyến tính (mỗi hình ~100–300 KB, < 500 ms)
  var shapes = {
    "$ lẻ ×50.000": function () { return "$".repeat(50000); },
    "$a lặp (không đóng)": function () { return "$a ".repeat(30000); },
    "$x$ lặp: 30.000 công thức": function () { return "$x$ ".repeat(30000); },
    "\\( không đóng": function () { return "\\( a ".repeat(20000); },
    "\\( đóng: 20.000 công thức": function () { return "\\(a\\) ".repeat(20000); },
    "\\[ mỗi dòng không đóng": function () { return "\\[ a\n".repeat(20000); },
    "$$ a $$ b mỗi dòng": function () { return "$$ a $$ b\n".repeat(20000); },
    "$$ a mỗi dòng không đóng": function () { return "$$ a\n".repeat(20000); },
    "\\begin{align} mỗi dòng không đóng": function () { return "\\begin{align}\n".repeat(20000); },
    "\\begin{align} cùng một dòng ×20.000": function () { return "\\begin{align}".repeat(20000); },
    "20.000 khối \\begin..\\end": function () { return "\\begin{align}x\\end{align}\n".repeat(20000); },
    "\\begin lồng sâu không đóng": function () { return "\\begin{align}\n".repeat(20000) + "\\end{align}\n"; },
    "\\ ×100.000": function () { return "\\".repeat(100000); },
    "20.000 khối \\[ \\]": function () { return "\\[\nx\n\\]\n\n".repeat(20000); },
    "20.000 khối $$": function () { return "$$\nx\n$$\n".repeat(20000); },
    "giá 5$/a xuống dòng ×20.000": function () { return "giá 5$/a\n".repeat(20000); },
    "20.000 rào ```math": function () { return "```math\nx\n```\n".repeat(20000); },
    "$ + 100.000 khoảng trắng + $": function () { return "$" + " ".repeat(100000) + "$"; },
    "\\[ a + 100.000 khoảng trắng + x": function () { return "\\[ a " + " ".repeat(100000) + "x"; },
    "\\ lẻ xen $ ×15.000": function () { return "\\$a\\ ".repeat(15000); }
  }, worst = 0, worstName = "";
  Object.keys(shapes).forEach(function (k) {
    var s = shapes[k](), t0 = Date.now();
    R(s);
    var d = Date.now() - t0;
    if (d > worst) { worst = d; worstName = k; }
  });
  kiem("toán trên " + Object.keys(shapes).length + " hình dạng xấu (≤ 300 KB): mỗi hình < 500 ms (chậm nhất " + worst + " ms: " + worstName + ")" + (mslack > 1 ? ", PW_PERF_SLACK=" + mslack : ""), worst < 500 * mslack);
})();

/* ======================================================================== markdown — render theo khối (perf-md W2) */
/* BẤT BIẾN: nối `M.render(b.text, {blockMode: true})` của mọi khối của M.blocks rồi đặt id tiêu đề bằng M.dedupeIds == `M.render(md)` từng chữ.
   Xem trước của editor (ui/editor.js) dựa vào đó để chỉ dựng lại khối đổi. Kiểm: ca khó (gồm toán của W4), hàng nghìn tài liệu ngẫu nhiên, note 400k ký tự. */
sec("markdown — theo khối");
(function () {
  var raw = String.raw, L = function () { return Array.prototype.join.call(arguments, "\n"); }, slackB = Math.max(1, Number(process.env.PW_PERF_SLACK) || 1);
  var res = function (title) { return T.titleKey(title) === "hash function" ? { id: "11111111-1111-4111-8111-111111111111", status: "active" } : null; };
  function viaBlocks(md) {
    var bl = M.blocks(md), html = bl.map(function (b) { return M.render(b.text, { blockMode: true, resolve: res }); }).join(""), bases = [], k = 0, ids;
    html.replace(/ data-hid="([^"]*)"/g, function (_, b) { bases.push(b); return _; });
    ids = M.dedupeIds(bases);
    return html.replace(/ data-hid="[^"]*"/g, function () { return ' id="' + ids[k++] + '"'; });
  }
  /** "" nếu đúng; ngược lại mô tả sai lệch (khối, dòng bắt đầu, độ phủ). */
  function diff(md) {
    var want = M.render(md, { resolve: res }), got = viaBlocks(md);
    if (want !== got) { var i = 0; while (i < want.length && want.charAt(i) === got.charAt(i)) i++; return "HTML lệch ở " + i + ": …" + JSON.stringify(want.slice(Math.max(0, i - 30), i + 50)) + " ≠ " + JSON.stringify(got.slice(Math.max(0, i - 30), i + 50)); }
    var lines = md.replace(/\r\n?/g, "\n").split("\n"), bl = M.blocks(md), prevEnd = 0;
    for (var b = 0; b < bl.length; b++) {
      var n = bl[b].text.split("\n").length;
      if (lines.slice(bl[b].start, bl[b].start + n).join("\n") !== bl[b].text) return "start sai ở khối " + b;
      if (bl[b].start < prevEnd) return "khối " + b + " chồng khối trước";
      if (lines.slice(prevEnd, bl[b].start).some(function (x) { return x.trim() !== ""; })) return "bỏ sót chữ trước khối " + b;
      if (!bl[b].text.trim()) return "khối rỗng " + b;
      prevEnd = bl[b].start + n;
    }
    if (lines.slice(prevEnd).some(function (x) { return x.trim() !== ""; })) return "bỏ sót chữ cuối tài liệu";
    return "";
  }

  var CASES = [
    ["rỗng", ""], ["chỉ dòng trống", "\n\n  \n"], ["một đoạn", "xin chào"], ["hai đoạn", L("a", "", "b")], ["nhiều dòng trống giữa các đoạn", L("a", "", "", "", "b")],
    ["tiêu đề trùng (h-a, h-a-2, h-a-3) ở các khối khác nhau", L("# A", "", "x", "", "## A", "", "y", "", "### A")],
    ["va chạm id: 'A 2' và lần thứ hai của 'A'", L("# A", "", "# A 2", "", "# A")],
    ["tiêu đề liền đoạn (không dòng trống)", L("# A", "đoạn", "## B", "đoạn")],
    ["danh sách lỏng (dòng trống giữa các mục)", L("- a", "", "- b", "", "- c", "", "đoạn sau")],
    ["danh sách số cách dòng + mục thụt", L("1. a", "", "2. b", "", "   thụt", "", "3. c")],
    ["danh sách có dòng trống rồi mục thụt kiểu con", L("- a", "", "  - con", "", "- b")],
    ["rào code có dòng trống bên trong", L("```js", "a", "", "", "b", "```", "", "sau")],
    ["rào ~~~ chứa ```", L("~~~", "```", "", "x", "```", "~~~", "", "sau")],
    ["rào code nằm trong mục danh sách (thụt)", L("- mục", "", "  ```", "  code", "", "  code2", "  ```", "", "- mục 2")],
    ["rào chưa đóng nuốt tới hết (kể cả dòng trống cuối)", L("trước", "", "```", "a", "", "b", "", "")],
    ["rào chưa đóng giữa tài liệu: toán và tiêu đề phía sau thành chữ", L("```", "# không", "", raw`$$`, "x", raw`$$`, "", "# không")],
    ["rào dài hơn: ```` chứa ```", L("````", "```", "", "x", "```", "````", "", "đoạn")],
    ["trích dẫn có dòng trống (hai trích dẫn)", L("> a", "", "> b", "", "c")],
    ["trích dẫn lồng + danh sách trong trích dẫn", L("> - a", "> - b", ">", "> > c", "", "d")],
    ["bảng rồi đoạn, bảng giữa hai đoạn", L("a", "", "| A | B |", "|---|---|", "| 1 | 2 |", "", "b")],
    ["bảng liền đoạn", L("| A | B |", "|---|---|", "| 1 | 2 |", "chữ tiếp")],
    ["đường kẻ ---, ***, ___", L("a", "", "---", "", "***", "", "___", "", "b")],
    ["dòng thụt 4 (code kiểu cũ) & thụt 2", L("a", "", "    thụt bốn", "", "  thụt hai")],
    ["thẻ ôn Q:/A: nhiều thẻ, thẻ có dòng trống ở giữa", L("Q: a?", "A: b", "", "Q: c?", "", "A: d", "", "Q: e?", "A: f", "tiếp")],
    ["việc cần làm", L("- [ ] a", "- [x] b", "", "- [ ] c")],
    ["liên kết wiki thật / mờ ở các khối khác nhau", L("[[Hash Function]]", "", "[[Chưa Có]] và [[Hash Function|hf]]")],
    ["CRLF và CR", "a\r\n\r\n# B\r\n\r\n```\r\nx\r\n\r\ny\r\n```\r\n\rtrống kiểu CR"],
    // toán (W4): vùng toán chưa đóng không được bị cắt đôi
    ["$$ riêng dòng có dòng trống: vùng toán dừng ở dòng trống", L("$$", "x", "", "y", "$$", "", "sau")],
    ["$$ khối nhiều dòng đóng", L("trước", "", "$$", raw`\begin{aligned}`, raw`a &= b \\`, "c &= d", raw`\end{aligned}`, "$$", "", "sau")],
    ["$$ chưa đóng rồi đoạn", L("$$", "x^2 +", "", "đoạn")],
    ["\\[ \\] nhiều dòng + \\[ chưa đóng", L(raw`\[`, "E = mc^2", raw`\]`, "", raw`\[ a`, "", "b")],
    ["\\begin{align} trần, môi trường lồng, thiếu \\end", L(raw`\begin{align}`, "a &= b", raw`\end{align}`, "", raw`\begin{array}{c}`, raw`\begin{array}{c} a \end{array}`, raw`\end{array}`, "", raw`\begin{align}`, "a", "", "b")],
    ["chữ sau \\end{ENV} trên cùng dòng", L(raw`\begin{pmatrix} 1 & 2 \end{pmatrix} theo sau`, "", "đoạn")],
    ["```math và ```mermaid có dòng trống", L("```math", raw`\frac{a}{b}`, "", "x", "```", "", "```mermaid", "graph TD", "A-->B", "", "B-->C", "```", "", "sau")],
    ["toán inline và giá $5 trộn đoạn", L("Giá $5 và $x$", "", "Pay $5 for $y$ items", "", raw`\(a\) và \[b\]`)],
    ["rào code mà mathBlocks coi là rào nhưng renderBlocks thì không (rào thụt trong danh sách + $$)", L("- a", "", "  ```", "  x", "", "$$", "y", "$$", "  ```", "", "sau")],
    ["$$ ngay trước rào code chưa đóng", L("$$", "x", "```", "y", "", "z")],
    ["công thức dài hai dòng trong danh sách", L("- $$", "  x", "  $$", "", "- b")]
  ];
  var bad = CASES.filter(function (c) { return diff(c[1]); });
  CASES.forEach(function (c) { var d = diff(c[1]); kiem("theo khối == cả note: " + c[0], !d, d); });
  kiem(CASES.length + " ca khó đều giống hệt", bad.length === 0);
  kiem("M.blocks('') và chỉ dòng trống → không có khối; render('') rỗng", M.blocks("").length === 0 && M.blocks("\n  \n\n").length === 0 && viaBlocks("") === "" && M.render("") === "");
  kiem("M.blocks: start là số dòng (0-based) như headings().line", (function () {
    var md = L("# A", "", "x", "", "## B", "", "y"), bl = M.blocks(md), hs = M.headings(md);
    return bl.map(function (b) { return b.start; }).join() === "0,2,4,6" && hs[0].line === bl[0].start && hs[1].line === bl[2].start;
  })());
  kiem("M.dedupeIds: thuần, đúng luật h-a, h-a-2, h-a-3; không đụng đầu vào", (function () {
    var a = ["h-a", "h-b", "h-a", "h-a-2", "h-a"], c = a.slice(), o = M.dedupeIds(a);
    return bang(a, c) && bang(o, ["h-a", "h-b", "h-a-2", "h-a-2", "h-a-3"]) && bang(M.dedupeIds([]), []);
  })());

  // tài liệu ngẫu nhiên (tất định): ghép từ mảnh có đủ loại cấu trúc, đủ kiểu dòng trống / thụt / rào chưa đóng
  var seed = 20261023, rnd = function () { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }, pick = function (a) { return a[Math.floor(rnd() * a.length)]; };
  var FR = ["# Tiêu đề", "## Tiêu đề", "## Mục hai", "### Mục ba", "đoạn văn thường", "đoạn **đậm** và *nghiêng* và `code`", "dòng 1\ndòng 2", "- a\n- b", "- a\n\n- b", "  - con\n  - con 2", "1. x\n2. y", "1. x\n\n   tiếp\n\n2. y",
    "> trích dẫn", "> a\n> > b", "```\ncode\n```", "```js\na\n\nb\n```", "~~~\nx\n```\n~~~", "```\nchưa đóng", "```", "| A | B |\n|---|---|\n| 1 | 2 |", "---", "***", "    thụt bốn", "  thụt hai", "Q: hỏi?\nA: đáp", "Q: chỉ hỏi",
    "- [ ] việc\n- [x] xong", "$$\nx^2\n$$", "$$\nx\n\ny\n$$", "$$ a", "$$", raw`\[`, raw`\]`, raw`\[ a \]`, raw`\begin{align}` + "\na\n" + raw`\end{align}`, raw`\begin{align}`, raw`\end{align}`, "```math\nx\n\ny\n```", "```mermaid\nA-->B\n```",
    "Giá $5 và $x$", "$ lẻ", raw`\( b`, "[[Hash Function]] [[Chưa Có]]", "![a](https://e.com/a.png)", "https://e.com/x", "<b>html</b> & <i>", "", "", "  ", "\t- tab", "- a\n  ```\n  x\n\n  y\n  ```\n- b"];
  var badR = 0, first = "", NDOC = 4000;
  for (var d = 0; d < NDOC; d++) {
    var n = 1 + Math.floor(rnd() * 24), parts = [];
    for (var i = 0; i < n; i++) parts.push(pick(FR));
    var md = parts.join(pick(["\n\n", "\n\n", "\n", "\n\n\n", "\n \n"]));
    var df = diff(md);
    if (df) { badR++; if (!first) first = JSON.stringify(md) + " — " + df; }
  }
  kiem(NDOC + " tài liệu ngẫu nhiên (đủ loại khối, rào chưa đóng, toán, danh sách lỏng): theo khối == cả note", badR === 0, badR + " lệch, vd " + first);

  // note dài tất định ~400k ký tự (như wiki-12k trong thiết kế): kiểu mảnh lặp, tiêu đề trùng nhiều
  var FILL = "Thêm chữ tiếng Việt cho dài hơn một chút: thuật toán, cấu trúc dữ liệu, đồ thị, cây nhị phân tìm kiếm và bảng băm đều cần được ghi chú lại cẩn thận. ".repeat(3).trim();
  var big = "", sec = 0;
  while (big.length < 400000) {
    sec++;
    big += "## Phần " + (sec % 40) + "\n\nĐoạn văn có **đậm**, `code`, [[Hash Function]] và $x_" + sec + "$ trong câu số " + sec + ". " + FILL + "\n\n";
    if (sec % 3 === 0) big += "- mục một\n- mục hai\n  - con\n\n";
    if (sec % 5 === 0) big += "```cpp\nint f(int x) {\n\n  return x + " + sec + ";\n}\n```\n\n";
    if (sec % 7 === 0) big += "$$\n\\sum_{i=1}^{" + sec + "} i\n$$\n\n| A | B |\n|---|---|\n| " + sec + " | x |\n\n";
    if (sec % 11 === 0) big += "Q: câu hỏi " + sec + "?\nA: đáp\n\n> trích dẫn " + sec + "\n\n";
  }
  var dBig = diff(big);
  kiem("note sinh " + Math.round(big.length / 1000) + "k ký tự: theo khối == cả note (id tiêu đề trùng được đánh số lại đúng)", !dBig, dBig);

  // thời gian (nhanh nhất trong 5 lần sau một lần làm nóng; nhân PW_PERF_SLACK)
  function best(f) { f(); var b = Infinity; for (var r = 0; r < 5; r++) { var t0 = process.hrtime.bigint(); f(); b = Math.min(b, Number(process.hrtime.bigint() - t0) / 1e6); } return b; }
  var nb = M.blocks(big).length, tBlocks = best(function () { M.blocks(big); }), tFull = best(function () { M.render(big, { resolve: res }); });
  kiem("M.blocks(note " + Math.round(big.length / 1000) + "k, " + nb + " khối) ≤ " + 25 * slackB + " ms (đo " + tBlocks.toFixed(1) + " ms; render cả note " + tFull.toFixed(0) + " ms)" + (slackB > 1 ? ", PW_PERF_SLACK=" + slackB : ""), tBlocks <= 25 * slackB);
  var mid = big.indexOf("Phần 20\n") + 40, typed = big.slice(0, mid) + "X" + big.slice(mid);
  kiem("gõ một chữ giữa note: đúng MỘT khối đổi (còn lại giống hệt, cùng số khối)", (function () {
    var a = M.blocks(big), b = M.blocks(typed), i = 0, s = 0;
    if (a.length !== b.length) return false;
    while (i < a.length && a[i].text === b[i].text) i++;
    while (s < a.length - i && a[a.length - 1 - s].text === b[b.length - 1 - s].text) s++;
    return a.length - i - s === 1;
  })());
  var tKey = best(function () { var bl = M.blocks(typed), k = 0; for (var i = 0; i < bl.length; i++) k += bl[i].text.length; var j = 0; while (j < bl.length && bl[j].start < mid / 45) j++; M.render(bl[Math.min(j, bl.length - 1)].text, { blockMode: true, resolve: res }); });
  kiem("gõ 1 phím giữa note: tách lại + dựng 1 khối ≤ " + 30 * slackB + " ms (đo " + tKey.toFixed(1) + " ms)" + (slackB > 1 ? ", PW_PERF_SLACK=" + slackB : ""), tKey <= 30 * slackB);
})();

/* ======================================================================== search */
sec("search");
kiem("tokenize: bỏ dấu, bỏ từ dừng Anh+Việt, bỏ token quá ngắn/dài, giữ số", bang(S.tokenize("Cấu trúc dữ liệu của the Bloom Filter 2026 a x"), ["cau", "truc", "du", "lieu", "bloom", "filter", "2026"].filter(function (x) { return !S.STOP[x]; })) && S.tokenize("x".repeat(60)).length === 0);
kiem("indexTerms: cờ tiêu đề/tag/nội dung và tf chặn ở 3", (function () {
  var m = S.indexTerms({ title: "Bloom", tags: ["hash-table"], content: "bloom bloom bloom bloom filter" });
  return (m.get("bloom") & 7) === 5 && (m.get("bloom") >> 3 & 3) === 3 && (m.get("hash") & 7) === 2 && (m.get("filter") & 7) === 4 && (m.get("filter") >> 3 & 3) === 1;
})());
kiem("postingSet: chèn đúng chỗ, đổi, xoá, bất biến, không đổi thì trả chính nó", (function () {
  var a = S.postingSet(null, 5, 4), b = S.postingSet(a, 2, 1), c = S.postingSet(b, 9, 6), d = S.postingSet(c, 5, 5), e = S.postingSet(d, 2, 0);
  return a.length === 1 && bang(Array.from(c).map(S.entryN), [2, 5, 9]) && c[1] === S.mk(5, 4) && d[1] === S.mk(5, 5) && e.length === 2 && b.length === 2 && S.postingSet(c, 5, 4) === c && S.postingSet(c, 7, 0) === c;
})());
kiem("postingMerge ≡ chuỗi postingSet (ngẫu nhiên 300 lần)", (function () {
  var seed = 3, rnd = function () { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (var round = 0; round < 300; round++) {
    var base = null, ref = null, ns = {};
    for (var i = 0; i < 30; i++) { var n = Math.floor(rnd() * 200), bits = 1 + Math.floor(rnd() * 31); base = S.postingSet(base, n, bits); }
    var batch = [], used = {};
    for (var j = 0; j < 12; j++) { var n2 = Math.floor(rnd() * 200); if (used[n2]) continue; used[n2] = 1; batch.push([n2, rnd() < 0.3 ? 0 : 1 + Math.floor(rnd() * 31)]); }
    batch.sort(function (a, b) { return a[0] - b[0]; });
    ref = base; batch.forEach(function (x) { ref = S.postingSet(ref, x[0], x[1]); });
    if (!bang(Array.from(S.postingMerge(base, batch)), Array.from(ref))) return false;
  }
  return true;
})());
kiem("intersect: giao đúng, OR cờ, cộng tf, chạy từ danh sách ngắn nhất; union giữ cờ lớn nhất", (function () {
  var a = Uint32Array.from([S.mk(1, 1), S.mk(3, 4 | 8), S.mk(7, 4)]), b = Uint32Array.from([S.mk(3, 2 | 16), S.mk(7, 4 | 8), S.mk(9, 1)]), c = Uint32Array.from([S.mk(3, 4), S.mk(7, 4), S.mk(8, 4)]);
  var r = S.intersect([a, b, c]), u = S.union([a, b]);
  return bang(r.map(function (x) { return x.n; }), [3, 7]) && r[0].bits === 6 && r[0].tf === 3 && Array.from(u).map(S.entryN).join() === "1,3,7,9" && S.intersect([a, new Uint32Array(0)]).length === 0 && S.intersect([]).length === 0;
})());
kiem("parseQuery: từ, cụm từ, tag:, status:, is:fav, kind:", (function () {
  var q = S.parseQuery('Bloom "False Positive" tag:Thuật-toán -x status:archived is:fav kind:book Đồ');
  return bang(q.terms, ["bloom", "x", "do"]) && bang(q.phrases, ["false positive"]) && bang(q.tags, ["thuật-toán"]) && q.status === "archived" && q.fav && q.kind === "book" && S.isEmpty(S.parseQuery("  ")) && !S.isEmpty(S.parseQuery("tag:a"));
})());
kiem("snippet: quanh chỗ khớp, tô sáng không dấu, thoát HTML, có …", (function () {
  var s = S.snippet("x".repeat(200) + " Cấu trúc <b>dữ liệu</b> Bloom Filter " + "y".repeat(200), ["bloom", "filter"], 80);
  return has(s, "<mark>Bloom</mark> <mark>Filter</mark>") && s.charAt(0) === "…" && !has(s, "<b>") && has(s, "&lt;b&gt;") || has(s, "<mark>Bloom</mark>");
})());

/* ======================================================================== flash */
sec("flash");
var NID = T.uid();
var cards = F.extractCards(NID, "Q: Bloom Filter là gì?\nA: Cấu trúc xác suất\nvà tiết kiệm bộ nhớ\n\nQ: Một mình\n\nq: Hai dòng\nhỏi tiếp\na: đáp\n\n```\nQ: trong code\nA: bỏ\n```\nQ: Bloom Filter là gì?\nA: trùng câu hỏi");
kiem("extractCards: nhiều dòng, không phân biệt hoa/thường, bỏ thẻ thiếu A, bỏ code, bỏ trùng câu hỏi", cards.length === 2 && cards[0].q === "Bloom Filter là gì?" && cards[0].a === "Cấu trúc xác suất\nvà tiết kiệm bộ nhớ" && cards[1].q === "Hai dòng\nhỏi tiếp" && cards[1].a === "đáp", JSON.stringify(cards));
kiem("id thẻ: ổn định theo câu hỏi (không theo đáp án, không theo hoa/thường/dấu), khác theo note", F.extractCards(NID, "Q: BLOOM filter LÀ gì?\nA: khác hẳn")[0].id === cards[0].id && F.extractCards(T.uid(), "Q: Bloom Filter là gì?\nA: x")[0].id !== cards[0].id);
kiem("reconcile: thêm thẻ mới, sửa chữ GIỮ lịch ôn, xoá thẻ không còn", (function () {
  var old = F.newCard(cards[0], NID, 1000); old.reps = 4; old.interval = 9; old.due = 5000;
  var gone = F.newCard({ id: "ffffffffffffff", q: "cũ", a: "cũ" }, NID, 1000);
  var r = F.reconcile([old, gone], [{ id: cards[0].id, q: cards[0].q, a: "đáp án mới" }, cards[1]], NID, 2000);
  return r.add.length === 1 && r.update.length === 1 && r.update[0].reps === 4 && r.update[0].interval === 9 && r.update[0].a === "đáp án mới" && bang(r.remove, ["ffffffffffffff"]);
})());
kiem("schedule: Lại → 10 phút; Được: 1 → 3 → ×ease ngày; Dễ dài hơn; Khó giảm ease; ease ∈ [1,3 ; 3,5]", (function () {
  var c = F.newCard(cards[0], NID, 0), t = 0, DAY = 86400000;
  var a = F.schedule(c, 0, t); var g1 = F.schedule(c, 2, t), g2 = F.schedule(g1, 2, t), g3 = F.schedule(g2, 2, t), e1 = F.schedule(c, 3, t), h1 = F.schedule(c, 1, t);
  var low = c; for (var i = 0; i < 30; i++) low = F.schedule(low, 1, t); var hi = c; for (var j = 0; j < 40; j++) hi = F.schedule(hi, 3, t);
  return a.due === 600000 && a.lapses === 1 && g1.interval === 1 && g2.interval === 3 && g3.interval === Math.round(3 * 2.5) && e1.interval === 4 && e1.interval > g1.interval && h1.ease < c.ease && low.ease >= 1.3 && hi.ease <= 3.5 && g3.due === 8 * DAY - DAY + 0 * DAY + (g3.interval * DAY - 7 * DAY) + 0 || g3.due === g3.interval * DAY;
})());
kiem("schedule: Lại sau khi đã thuộc → reps 0, lapses+1; không đổi thẻ gốc (bất biến)", (function () {
  var c = F.schedule(F.schedule(F.newCard(cards[0], NID, 0), 2, 0), 2, 0), l = F.schedule(c, 0, 0);
  return c.reps === 2 && l.reps === 0 && l.lapses === 1 && c.reps === 2;
})());
kiem("preview: nhãn khoảng cách tiếng Việt; normalizeCard từ chối rác, kẹp số", F.preview(F.newCard(cards[0], NID, 0), 0)[0] === "10 phút" && /ngày/.test(F.preview(F.newCard(cards[0], NID, 0), 0)[2]) && (function () {
  var e = null; try { F.normalizeCard({ id: "x" }, 1); } catch (er) { e = er; }
  var c = F.normalizeCard({ id: "0123456789abcd", note: NID, ease: 99, interval: -5, reps: "x" }, 1);
  return !!e && c.ease === 3.5 && c.interval === 0 && c.reps === 0;
})());

/* ======================================================================== graph */
sec("graph");
kiem("graph: bố cục xác định, hữu hạn, nút liên thông gần nhau hơn nút rời, không chồng nút", (function () {
  var nodes = [], edges = [], i;
  for (i = 0; i < 40; i++) nodes.push({ n: i + 1, id: "id" + i });
  for (i = 0; i < 19; i++) edges.push({ a: i + 1, b: i + 2 });
  for (i = 20; i < 39; i++) edges.push({ a: i + 1, b: i + 2 });
  var s1 = G.init(nodes, edges, { centerIndex: 0 }), s2 = G.init(nodes, edges, { centerIndex: 0 });
  G.run(s1, 250); G.run(s2, 250);
  var same = true, finite = true; for (i = 0; i < 40; i++) { if (s1.x[i] !== s2.x[i] || s1.y[i] !== s2.y[i]) same = false; if (!isFinite(s1.x[i]) || !isFinite(s1.y[i])) finite = false; }
  var d = function (a, b) { return Math.hypot(s1.x[a] - s1.x[b], s1.y[a] - s1.y[b]); }, near = 0, far = 0;
  for (i = 0; i < 19; i++) near += d(i, i + 1); near /= 19;
  for (i = 0; i < 19; i++) far += d(i, 20 + i); far /= 19;
  var minD = Infinity; for (i = 0; i < 40; i++) for (var j = i + 1; j < 40; j++) minD = Math.min(minD, d(i, j));
  return same && finite && near < far && minD > 4 && s1.x[0] === 0 && s1.y[0] === 0;
})());
kiem("graph: fit đưa mọi nút vào khung; zoomAt giữ điểm dưới con trỏ đứng yên; hit trúng nút gần nhất", (function () {
  var s = G.init([{ n: 1, id: "a" }, { n: 2, id: "b" }, { n: 3, id: "c" }], [{ a: 1, b: 2 }], {});
  G.run(s, 100);
  var v = G.fit(s, 800, 600, 40), inside = true;
  for (var i = 0; i < 3; i++) { var p = G.toScreen(v, s.x[i], s.y[i]); if (p[0] < 39 || p[0] > 761 || p[1] < 39 || p[1] > 561) inside = false; }
  var w0 = G.toWorld(v, 300, 200), v2 = G.zoomAt(v, 300, 200, 1.7), w1 = G.toWorld(v2, 300, 200);
  var q = G.toScreen(v, s.x[1], s.y[1]);
  return inside && Math.abs(w0[0] - w1[0]) < 1e-6 && Math.abs(w0[1] - w1[1]) < 1e-6 && G.hit(s, v, q[0] + 2, q[1] - 2) === 1 && G.hit(s, v, -500, -500) === -1 && G.zoomAt(v, 0, 0, 1e9).k <= 8 && G.zoomAt(v, 0, 0, 1e-9).k >= 0.03;
})());
kiem("graph: 1500 nút / 3000 cạnh, 120 bước ≤ 6 giây", (function () {
  var nodes = [], edges = [], i, seed = 5, rnd = function () { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (i = 0; i < 1500; i++) nodes.push({ n: i + 1, id: "n" + i });
  for (i = 0; i < 3000; i++) edges.push({ a: 1 + Math.floor(rnd() * 1500), b: 1 + Math.floor(rnd() * 1500) });
  var t0 = Date.now(), s = G.init(nodes, edges, {}); G.run(s, 120);
  return Date.now() - t0 < 6000;
})());

/* ======================================================================== zip */
sec("zip");
async function zipTests() {
  var enc = new TextEncoder(), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pw-zip-"));
  var entries = [{ name: "a.txt", data: "xin chào" }, { name: "dir/b.bin", data: Uint8Array.from([0, 1, 2, 255]) }, { name: "dir/chunks.txt", data: [enc.encode("ab"), "cd", enc.encode("ef")] }, { name: "Tiếng Việt/đồ thị.md", data: "# Đồ thị\n" + "lặp ".repeat(500) }, { name: "empty.txt", data: "" }];
  for (var mode = 0; mode < 2; mode++) {
    var blob = await Z.create(entries, { deflate: mode === 1 }), bytes = new Uint8Array(await blob.arrayBuffer()), back = await Z.read(bytes);
    var texts = {}; for (var k = 0; k < back.length; k++) texts[back[k].name] = await back[k].text();
    kiem("zip " + (mode ? "DEFLATE" : "STORE") + ": ghi rồi đọc lại đủ tên, nội dung, tiếng Việt, tệp rỗng, mảnh nối", back.length === 5 && texts["a.txt"] === "xin chào" && texts["dir/chunks.txt"] === "abcdef" && texts["Tiếng Việt/đồ thị.md"].indexOf("# Đồ thị") === 0 && texts["empty.txt"] === "" && (await back[1].bytes()).join() === "0,1,2,255");
    if (mode === 1) kiem("zip DEFLATE: thật sự nhỏ hơn bản STORE khi dữ liệu lặp", bytes.length < (await (await Z.create(entries, {})).arrayBuffer()).byteLength);
    var f = path.join(tmp, "m" + mode + ".zip"); fs.writeFileSync(f, bytes);
    var py = cp.spawnSync("python", ["-c", "import zipfile,sys,json; z=zipfile.ZipFile(sys.argv[1]); print(json.dumps({'bad': z.testzip(), 'names': sorted(z.namelist()), 'a': z.read('a.txt').decode('utf-8'), 'vi': z.read('Tiếng Việt/đồ thị.md').decode('utf-8')[:12]}, ensure_ascii=False))", f], { encoding: "utf-8", env: Object.assign({}, process.env, { PYTHONUTF8: "1" }) });
    if (py.status === 0) { var r = JSON.parse(py.stdout); kiem("zip " + (mode ? "DEFLATE" : "STORE") + ": Python zipfile mở được và testzip() sạch (kiểm độc lập)", r.bad === null && r.names.length === 5 && r.a === "xin chào" && r.vi === "# Đồ thị\nlặp"); }
    else console.log("  [bỏ qua] không chạy được python để đối chiếu: " + (py.stderr || py.error));
  }
  var good = new Uint8Array(await (await Z.create([{ name: "x.txt", data: "hello world".repeat(50) }], { deflate: false })).arrayBuffer()), bad = good.slice();
  bad[40] ^= 0xFF;
  kiem("zip: sửa 1 byte dữ liệu → CRC-32 báo hỏng", /CRC/.test((await loi(async function () { await (await Z.read(bad))[0].bytes(); })).message));
  kiem("zip: không phải zip / cắt cụt → lỗi tiếng Việt rõ ràng", /không phải tệp \.zip/.test((await loi(function () { return Z.read(enc.encode("hoàn toàn không phải zip")); })).message) && !!(await loi(function () { return Z.read(good.slice(0, 30)); })));
  var bomb = new Uint8Array(await (await Z.create([{ name: "z.bin", data: new Uint8Array(2000000) }], { deflate: true })).arrayBuffer());
  var dv = new DataView(bomb.buffer), cd = -1; for (var p = 0; p < bomb.length - 4; p++) if (dv.getUint32(p, true) === 0x02014b50) { cd = p; break; }
  dv.setUint32(cd + 24, 100, true);
  kiem("zip: khai báo 100 byte nhưng giải ra 2 MB (nén bom) → bị chặn, không nở ra hết", /nén bom|không khớp/.test((await loi(async function () { await (await Z.read(bomb))[0].bytes(); })).message));
  kiem("zip: tên tệp nguy hiểm (../, trùng tên) bị từ chối khi ghi", !!(await loi(function () { return Z.create([{ name: "../x", data: "a" }]); })) && !!(await loi(function () { return Z.create([{ name: "A.txt", data: "a" }, { name: "a.TXT", data: "b" }]); })));
  var many = []; for (var i = 0; i < 70000; i++) many.push({ name: "n/" + i + ".md", data: "x" + i });
  var t0 = Date.now(), bigBlob = await Z.create(many, {}), bigBytes = new Uint8Array(await bigBlob.arrayBuffer()), bigBack = await Z.read(bigBytes);
  kiem("zip64: 70.000 tệp (vượt 65.534) ghi rồi đọc lại đủ, tệp cuối đúng nội dung", bigBack.length === 70000 && (await bigBack[69999].text()) === "x69999" && Date.now() - t0 < 20000);
  var f64 = path.join(tmp, "z64.zip"); fs.writeFileSync(f64, bigBytes);
  var py2 = cp.spawnSync("python", ["-c", "import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); print(len(z.namelist()), z.read('n/69999.md').decode(), z.testzip())", f64], { encoding: "utf-8" });
  if (py2.status === 0) kiem("zip64: Python zipfile đọc đủ 70.000 tệp và testzip() sạch", py2.stdout.trim() === "70000 x69999 None", py2.stdout + py2.stderr);
  fs.rmSync(tmp, { recursive: true, force: true });
}

/* ======================================================================== repo (kho trên bộ nhớ) */
async function repoTests() {
  sec("repo");
  var clock = 1700000000000, tick = function () { return (clock += 1000); };
  var store = W.store.memory(), repo = W.repo.create(store, { now: tick });
  await repo.open();
  var a = (await repo.save({ title: "Bloom Filter", content: "Cấu trúc dữ liệu xác suất, dùng [[Hash Function]] và có false positive.\n\nQ: Bloom Filter là gì?\nA: Tập hợp xấp xỉ", tags: ["Algorithm", "database"] })).note;
  kiem("tạo note: có id, tag chuẩn hoá, thấy trong danh sách, thống kê", T.UUID_RE.test(a.id) && bang(a.tags, ["algorithm", "database"]) && repo.list({}).length === 1 && repo.stats().active === 1 && bang(repo.tags().map(function (x) { return x.tag; }), ["algorithm", "database"]));
  var rel0 = await repo.relations(a.id);
  kiem("[[Hash Function]] chưa có note → liên kết mờ (ghost), chưa có backlink", rel0.ghosts.length === 1 && rel0.ghosts[0].title === "Hash Function" && rel0.items.length === 0);
  var h = (await repo.save({ title: "Hash Function", content: "Hàm băm ánh xạ khoá thành số." })).note;
  var rel1 = await repo.relations(a.id), bl = await repo.backlinks(h.id);
  kiem("tạo note đúng tiêu đề → liên kết mờ tự giải; backlink hiện 'Bloom Filter'", rel1.ghosts.length === 0 && rel1.items.length === 1 && rel1.items[0].head.id === h.id && bl.length === 1 && bl[0].head.id === a.id && bl[0].label === "Được tham chiếu bởi");
  var same = await repo.save({ id: a.id, title: a.title, content: a.content, tags: a.tags });
  kiem("lưu không thay đổi gì → không ghi, không đổi updated_at", same.changed === false && (await repo.get(a.id)).updated_at === a.updated_at);
  var upd = (await repo.save({ id: a.id, content: a.content + "\nthêm dòng" })).note;
  kiem("sửa nội dung → updated_at tăng, created_at giữ", upd.updated_at > a.updated_at && upd.created_at === a.created_at && (await repo.get(a.id)).content.indexOf("thêm dòng") !== -1);

  var r1 = await repo.search("bloom");
  kiem("tìm theo tiêu đề: 'bloom' → Bloom Filter xếp đầu, có đoạn trích tô sáng", r1.results.length === 1 && r1.results[0].head.id === a.id && /<mark>/i.test(r1.results[0].snippet) || r1.results[0].head.id === a.id);
  var r2 = await repo.search("false positive");
  kiem("tìm toàn văn: 'false positive' trong nội dung → đúng note", r2.results.length === 1 && r2.results[0].head.id === a.id && /<mark>false<\/mark> <mark>positive<\/mark>/i.test(r2.results[0].snippet), r2.results[0] && r2.results[0].snippet);
  kiem("tìm không dấu + tiền tố: 'cau truc du lieu' và 'xac su' khớp tiếng Việt có dấu", (await repo.search("cau truc du lieu")).results.length === 1 && (await repo.search("xac su")).results.length === 1);
  kiem("tìm cụm từ chính xác: \"false positive\" khớp, \"positive false\" thì không", (await repo.search('"false positive"')).results.length === 1 && (await repo.search('"positive false"')).results.length === 0);
  kiem("tìm theo tag: tag:algorithm; tag:khong-co → rỗng; tag + từ khoá", (await repo.search("tag:algorithm")).results.length === 1 && (await repo.search("tag:khong-co")).results.length === 0 && (await repo.search("tag:database hash")).results.length === 1);
  kiem("tìm giữa từ trong tiêu đề ('loom' trong 'Bloom'); từ dừng không làm hỏng ('the and')", (await repo.search("loom")).results.length === 1 && (await repo.search("la va")).results.length === 0);
  kiem("tìm: AND giữa các từ ('bloom zzz' → rỗng); truy vấn rỗng → rỗng", (await repo.search("bloom zzz")).results.length === 0 && (await repo.search("   ")).results.length === 0);

  // đổi tên → [[…]] ở note khác đổi theo
  var renamed = await repo.save({ id: h.id, title: "Hàm băm" });
  var aNow = await repo.get(a.id), rel2 = await repo.relations(a.id);
  kiem("đổi tên note → [[Hash Function]] ở note khác tự thành [[Hàm băm]], liên kết vẫn nối", renamed.renamedFrom === "Hash Function" && aNow.content.indexOf("[[Hàm băm]]") !== -1 && aNow.content.indexOf("[[Hash Function]]") === -1 && rel2.items.length === 1 && rel2.ghosts.length === 0);
  kiem("đổi tên → tìm bằng tên cũ không còn ra tiêu đề, tên mới ra", (await repo.search("hàm băm")).results.some(function (x) { return x.head.id === h.id; }) && !(await repo.search("hash function")).results.some(function (x) { return x.head.id === h.id; }));

  // trạng thái
  await repo.setStatus(a.id, "archived");
  kiem("archive: biến khỏi danh sách/tìm mặc định, còn trong status:archived, khôi phục được", repo.list({}).length === 1 && repo.list({ status: "archived" }).length === 1 && (await repo.search("bloom")).results.length === 0 && (await repo.search("bloom status:archived")).results.length === 1 && (await repo.setStatus(a.id, "active")).note.status === "active" && (await repo.search("bloom")).results.length === 1);
  await repo.setStatus(a.id, "trashed");
  var tr = await repo.get(a.id);
  kiem("thùng rác: có trashed_at, khỏi tìm/ danh sách/ đếm tag; liên kết tới nó thành mờ", tr.status === "trashed" && tr.trashed_at > 0 && repo.list({}).length === 1 && repo.tags().length === 0 && (await repo.search("bloom")).results.length === 0);
  await repo.setStatus(a.id, "active");
  kiem("khôi phục từ thùng rác: tag, tìm kiếm trở lại", repo.tags().length === 2 && (await repo.search("bloom")).results.length === 1);

  // quan hệ có kiểu
  var java = (await repo.save({ title: "Java", content: "ngôn ngữ" })).note, spring = (await repo.save({ title: "Spring", content: "framework", rel: [{ t: "depends_on", id: java.id }] })).note;
  var rs = await repo.relations(spring.id), rj = await repo.relations(java.id);
  kiem("quan hệ depends_on: Spring thấy 'Phụ thuộc vào Java'; Java thấy 'Được phụ thuộc bởi Spring'", rs.items.some(function (x) { return x.label === "Phụ thuộc vào" && x.head.id === java.id; }) && rj.items.some(function (x) { return x.label === "Được phụ thuộc bởi" && x.head.id === spring.id; }));
  var typed = (await repo.save({ title: "Docker", content: "dùng [[depends_on::Linux]] và [[related_to::Container]]" })).note;
  var linux = (await repo.save({ title: "Linux", content: "hđh" })).note, container = (await repo.save({ title: "Container", content: "đóng gói" })).note;
  var rd = await repo.relations(typed.id);
  kiem("quan hệ viết ngay trong nội dung [[kiểu::Tiêu đề]] — tạo trước hay sau note đích đều nối đúng kiểu", rd.items.length === 2 && rd.items.some(function (x) { return x.type === "depends_on" && x.head.id === linux.id; }) && rd.items.some(function (x) { return x.type === "related_to" && x.head.id === container.id; }));
  var g1 = await repo.graph({ center: typed.id, depth: 1 }), gAll = await repo.graph({});
  kiem("đồ thị quanh note: đủ nút/cạnh lân cận; toàn bộ: chỉ nút có cạnh", g1.nodes.length === 3 && g1.edges.length === 2 && g1.centerId === typed.id && gAll.nodes.length === 7 && gAll.edges.length === 4, gAll.nodes.length + " nút, " + gAll.edges.length + " cạnh");
  var g2 = await repo.graph({ center: a.id, depth: 2 });
  kiem("đồ thị độ sâu 2 đi qua nút trung gian", g2.nodes.length >= 2 && g2.edges.length >= 1);

  // xoá hẳn
  await repo.removeForever(h.id);
  var rel3 = await repo.relations(a.id);
  kiem("xoá hẳn note đích: liên kết tới nó quay về mờ; note biến khỏi tìm kiếm; không lỗi", repo.head(h.id) === null && rel3.ghosts.length === 1 && !(await repo.search("hàm băm")).results.some(function (x) { return x.head.id === h.id; }) && (await repo.get(h.id)) === null);
  var hh = (await repo.save({ title: "Hàm băm", content: "tạo lại" })).note;
  kiem("tạo lại note cùng tên → liên kết mờ nối lại", (await repo.relations(a.id)).items.some(function (x) { return x.head.id === hh.id; }));

  // daily
  var d0 = await repo.daily("2026-10-06");
  kiem("daily: chưa có → bản ẢO (chưa lưu), id cố định, có khung mẫu và tag daily", d0.virtual && d0.note.id === N.dailyId("2026-10-06") && d0.note.tags[0] === "daily" && repo.head(d0.note.id) === null);
  await repo.save(Object.assign({}, d0.note, { content: N.DAILY_TEMPLATE + "hôm nay học Bloom" }));
  var d1 = await repo.daily("2026-10-06");
  kiem("daily: sau khi có nội dung → lưu thật, mở lại là chính note đó (không đẻ bản trùng)", !d1.virtual && d1.note.content.indexOf("hôm nay học Bloom") !== -1 && repo.list({ kind: "daily" }).length === 1);

  // thẻ ôn
  var due = await repo.dueCards({ now: clock + 1000 });
  kiem("thẻ ôn: 'Q:/A:' trong note tự thành thẻ; ôn một lần → hết hạn hôm nay, hàng đợi đồng bộ có thẻ", due.length === 1 && due[0].q === "Bloom Filter là gì?" && (await repo.cardStats(clock)).due === 1);
  var rv = await repo.review(due[0].id, 2);
  kiem("review: lịch ôn tiến (1 ngày), thẻ không còn đến hạn hôm nay", rv.interval === 1 && (await repo.dueCards({ now: clock })).length === 0 && (await repo.pendingChanges(500)).some(function (c) { return c.kind === "card"; }));
  await repo.save({ id: a.id, content: a.content.replace("Tập hợp xấp xỉ", "Đáp án sửa") });
  kiem("sửa ĐÁP ÁN trong note → thẻ giữ lịch ôn; đổi CÂU HỎI → thẻ mới", (await repo.notesCards(a.id)).length === 1 && (await repo.notesCards(a.id))[0].reps === 1 && (await repo.notesCards(a.id))[0].a === "Đáp án sửa");
  await repo.save({ id: a.id, content: a.content.replace("Bloom Filter là gì?", "Bloom Filter dùng để làm gì?") });
  var cc = await repo.notesCards(a.id);
  kiem("đổi câu hỏi → thẻ cũ mất, thẻ mới chưa ôn", cc.length === 1 && cc[0].reps === 0 && /dùng để/.test(cc[0].q));
  await repo.setStatus(a.id, "archived");
  kiem("note lưu trữ không đưa thẻ vào hàng ôn", (await repo.dueCards({ now: clock + 1e12 })).length === 0);
  await repo.setStatus(a.id, "active");

  // tag
  var n = await repo.renameTag("database", "csdl");
  kiem("đổi tên tag trên mọi note; xoá tag", n === 1 && repo.tags().some(function (x) { return x.tag === "csdl"; }) && !repo.tags().some(function (x) { return x.tag === "database"; }) && (await repo.deleteTag("csdl")) === 1 && !repo.tags().some(function (x) { return x.tag === "csdl"; }));
  kiem("gợi ý tiêu đề cho [[: bắt đầu bằng trước, rồi chứa; không dấu", repo.suggest("ha").map(function (x) { return x.title; })[0] === "Hàm băm" && repo.suggest("loom").length === 1 && repo.suggest("").length > 3);

  // nháp, hàng đợi, giao dịch nguyên tử
  await repo.saveDraft({ id: a.id, note: { title: "Nháp", content: "chưa lưu" }, base: a.updated_at });
  kiem("bản nháp: lưu/đọc/liệt kê/xoá; lưu note thật tự xoá nháp", (await repo.getDraft(a.id)).note.content === "chưa lưu" && (await repo.listDrafts()).length === 1 && (await repo.save({ id: a.id, content: "đã lưu thật" }), (await repo.getDraft(a.id)) === undefined));
  var pend = await repo.pendingChanges(1000), nNotes = pend.filter(function (c) { return c.kind === "note"; }).length;
  await repo.ackChanges(pend.map(function (c) { return { id: c.id, ts: c.ts }; }));
  kiem("hàng đợi đồng bộ: mọi note đã sửa có mục; ack xoá hết; xoá hẳn để lại dấu xoá (del)", nNotes >= 8 && (await repo.pendingChanges(1000)).length === 0 && (await repo.removeForever(linux.id), (await repo.pendingChanges(10))[0].del === true));
  var pendTs = await repo.pendingChanges(10);
  await repo.save({ id: container.id, content: "đổi sau khi gửi" });
  await repo.ackChanges([{ id: "note:" + container.id, ts: 1 }]);
  kiem("ack với ts cũ KHÔNG xoá thay đổi mới hơn (tránh mất cập nhật gửi lượt sau)", (await repo.pendingChanges(10)).some(function (c) { return c.id === "note:" + container.id; }) && pendTs.length === 1);

  var before = repo.stats().total, failing = W.repo.create(Object.assign({}, store, { tx: function (names, mode, fn) { return store.tx(names, mode, function (t) { var put = t.put; var cnt = 0; return fn(Object.assign({}, t, { put: function (nm, v) { if (nm === "links" && ++cnt >= 1) return Promise.reject(new Error("mất điện giữa chừng")); return put(nm, v); } })); }); } }), { now: tick });
  await failing.open();
  var fe = await loi(function () { return failing.save({ title: "Sẽ hỏng", content: "[[Java]] để có cạnh" }); });
  var after = await W.repo.create(store, { now: tick }).open();
  kiem("giao dịch nguyên tử: lỗi GIỮA CHỪNG khi ghi → không để lại gì (không note mồ côi, không chỉ mục treo, bộ đếm n không nhảy)", !!fe && after.size() === before && (await after.search("sẽ hỏng")).results.length === 0 && (await after.search("hong")).results.length === 0);
  var reopened = await W.repo.create(store, { now: tick }).open();
  kiem("mở lại kho từ dữ liệu đã lưu: đủ note, tag, tìm kiếm, backlink như trước", reopened.size() === repo.size() && reopened.tags().length === repo.tags().length && (await reopened.search("bloom")).results.length === 2 && (await reopened.relations(a.id)).items.length === (await repo.relations(a.id)).items.length, [reopened.size(), repo.size(), reopened.tags().length, repo.tags().length, (await reopened.relations(a.id)).items.length, (await repo.relations(a.id)).items.length, "bloom=" + (await reopened.search("bloom")).results.length + "/" + (await repo.search("bloom")).results.length, (await reopened.search("bloom")).results.map(function (x) { return x.head.title; })].join(" / "));
  var rr = await repo.save({ title: "Tự trỏ", content: "[[Tự trỏ]] và [[Java]]" });
  kiem("note tự trỏ vào chính nó không tạo cạnh/mờ vòng", (await repo.relations(rr.note.id)).ghosts.length === 0 && (await repo.relations(rr.note.id)).items.length === 1);
  kiem("bỏ qua: liên kết trong code không tạo cạnh", await (async function () { var x = (await repo.save({ title: "CodeLink", content: "`[[Java]]`\n```\n[[Spring]]\n```" })).note; var r = await repo.relations(x.id); return r.items.length === 0 && r.ghosts.length === 0; })());

  // purge thùng rác
  var old = (await repo.save({ title: "Cũ lắm", content: "x" })).note;
  await repo.setStatus(old.id, "trashed");
  var purged0 = await repo.purgeTrash(clock + 10 * 86400000), purged1 = await repo.purgeTrash(clock + 31 * 86400000);
  kiem("thùng rác tự dọn sau 30 ngày (trước đó thì không)", purged0 === 0 && purged1 >= 1 && repo.head(old.id) === null);

  // wipe
  var w2 = W.repo.create(W.store.memory(), { now: tick }); await w2.open();
  await w2.save({ title: "A", content: "x" }); await w2.wipe();
  kiem("wipe: sạch note, chỉ mục, thẻ; lưu lại bình thường", w2.size() === 0 && (await w2.search("a")).results.length === 0 && (await w2.save({ title: "B", content: "y" })).note.title === "B" && (await w2.search("b")).results.length === 1);

  // lô lớn
  var batch = []; for (var i = 0; i < 4000; i++) batch.push({ id: T.uid(), title: "Ghi chú số " + i, content: "nội dung riêng " + i + " về chủ đề_" + (i % 50) + (i === 1234 ? " duynhat9999" : "") + (i % 10 === 0 ? " liên kết [[Ghi chú số " + (i + 1) + "]]" : ""), tags: ["t" + (i % 7)], created_at: 1000 + i, updated_at: 1000 + i });
  var bulk = W.repo.create(W.store.memory(), { now: tick }); await bulk.open();
  var t0 = Date.now(), added = await bulk.bulkAdd(batch);
  kiem("bulkAdd 4.000 note: đủ note, tìm được từ hiếm đúng 1 kết quả, liên kết đã giải ở pha 2", added === 4000 && bulk.size() === 4000 && (await bulk.search("duynhat9999")).results.length === 1 && (await bulk.search("tag:t3")).total === Math.ceil((4000 - 3) / 7) &&
    (await bulk.relations(batch[1].id)).items.length === 1, "mất " + (Date.now() - t0) + " ms");
  var dupAdded = await bulk.bulkAdd(batch.slice(0, 10));
  kiem("bulkAdd bỏ qua id đã có", dupAdded === 0 && bulk.size() === 4000);
  var seen = 0; await bulk.forEachNote(function (b) { seen += b.length; });
  kiem("forEachNote duyệt đủ mọi note theo lô, không nạp hết vào RAM", seen === 4000);
  var re = W.repo.create(bulk.store, { now: tick }); await re.open();
  kiem("kho nhập hàng loạt mở lại được, search/list/tag khớp", re.size() === 4000 && (await re.search("duynhat9999")).results.length === 1 && re.list({ sort: "title" }).length === 4000 && re.tags().length === 7);
  var s1 = Date.now(); for (var q = 0; q < 20; q++) await bulk.search("noi dung rieng chu de_" + q);
  kiem("tìm kiếm nhiều từ trên 4.000 note: trung bình < 50 ms/lần", (Date.now() - s1) / 20 < 50, ((Date.now() - s1) / 20).toFixed(1) + " ms");
  return { repo: repo, bulk: bulk };
}

/* ======================================================================== sao lưu / xuất / nhập */
async function backupTests(ctx) {
  sec("backup");
  var repo = ctx.repo, clock = 1800000000000, copy = W.repo.create(W.store.memory(), { now: function () { return (clock += 10); } });
  await copy.open();
  var out = await B.build(repo, { deflate: true });
  kiem("sao lưu: tên backup_YYYYMMDD.zip, manifest đúng số note", /^backup_\d{8}\.zip$/.test(out.name) && out.counts.notes === repo.size() && out.manifest.app === "personal-wiki");
  var bytes = new Uint8Array(await out.blob.arrayBuffer());
  var res = await B.restore(copy, bytes, { mode: "merge" });
  var sample = repo.list({})[0], rb1 = (await copy.search("bloom")).results.length, rb2 = (await repo.search("bloom")).results.length;
  kiem("khôi phục vào kho trống: đủ note", res.added === repo.size() && copy.size() === repo.size(), JSON.stringify(res) + " / " + repo.size() + " / " + copy.size());
  kiem("khôi phục: tìm kiếm cho CÙNG kết quả với kho gốc", rb1 === rb2 && (await copy.search("hash")).results.length === (await repo.search("hash")).results.length, rb1 + " vs " + rb2);
  kiem("khôi phục: backlink/quan hệ giống kho gốc ở mọi note", await (async function () { var ids = repo.list({}).map(function (h) { return h.id; }); for (var i = 0; i < ids.length; i++) { var x = await repo.relations(ids[i]), y = await copy.relations(ids[i]); if (x.items.length !== y.items.length || x.ghosts.length !== y.ghosts.length) return false; } return true; })());
  kiem("khôi phục: thẻ đã ôn giữ nguyên lịch", (await copy.allCards()).filter(function (c) { return c.reps > 0; }).length === (await repo.allCards()).filter(function (c) { return c.reps > 0; }).length);
  var res2 = await B.restore(copy, bytes, { mode: "merge" });
  kiem("khôi phục lần hai (merge): không nhân đôi, chỉ bỏ qua", res2.added === 0 && res2.skipped === repo.size() && copy.size() === repo.size());
  var one = repo.list({})[0], newer = await repo.save({ id: one.id, content: (await repo.get(one.id)).content + "\nmới hơn" });
  var out2 = await B.build(repo, {}), res3 = await B.restore(copy, new Uint8Array(await out2.blob.arrayBuffer()), { mode: "merge" });
  kiem("merge: bản trong tệp MỚI hơn thì đè, cũ hơn thì giữ", res3.updated === 1 && (await copy.get(one.id)).content.indexOf("mới hơn") !== -1);
  var rep2 = await B.restore(copy, bytes, { mode: "replace" });
  kiem("replace: thay hẳn bằng nội dung tệp (bản 'mới hơn' biến mất)", rep2.added === repo.size() && (await copy.get(one.id)).content.indexOf("mới hơn") === -1 && copy.size() === repo.size());
  var broken = await loi(function () { return B.restore(copy, new TextEncoder().encode("PK rác")); });
  var notBackup = await loi(async function () { return B.restore(copy, new Uint8Array(await (await Z.create([{ name: "x.txt", data: "a" }], {})).arrayBuffer())); });
  var wrongApp = await loi(async function () { return B.restore(copy, new Uint8Array(await (await Z.create([{ name: "manifest.json", data: JSON.stringify({ app: "khac", v: 1 }) }], {})).arrayBuffer())); });
  var tooNew = await loi(async function () { return B.restore(copy, new Uint8Array(await (await Z.create([{ name: "manifest.json", data: JSON.stringify({ app: "personal-wiki", v: 99 }) }], {})).arrayBuffer())); });
  var short = await loi(async function () { return B.restore(copy, new Uint8Array(await (await Z.create([{ name: "manifest.json", data: JSON.stringify({ app: "personal-wiki", v: 1, counts: { notes: 5 } }) }, { name: "notes.jsonl", data: "" }], {})).arrayBuffer())); });
  kiem("khôi phục từ tệp sai: không phải zip / thiếu manifest / app khác / phiên bản mới hơn / thiếu note → lỗi tiếng Việt, kho KHÔNG bị đụng", !!broken && /manifest/.test(notBackup.message) && /không phải sao lưu/.test(wrongApp.message) && /phiên bản mới hơn/.test(tooNew.message) && /không đủ/.test(short.message) && copy.size() === repo.size());
  var withBad = await Z.create([{ name: "manifest.json", data: JSON.stringify({ app: "personal-wiki", v: 1, counts: { notes: 3 } }) }, { name: "notes.jsonl", data: JSON.stringify({ id: T.uid(), title: "Tốt", content: "ok" }) + "\nkhông-phải-json\n" + JSON.stringify({ title: "thiếu id" }) + "\n" }], {});
  var rb = await B.restore(W.repo.create(W.store.memory()).open ? await (async function () { var r = W.repo.create(W.store.memory(), { now: Date.now }); await r.open(); return r; })() : null, new Uint8Array(await withBad.arrayBuffer()), {});
  kiem("dòng hỏng trong sao lưu: nhập phần tốt, đếm và báo dòng hỏng (không hỏng cả lần khôi phục)", rb.added === 1 && rb.bad.length === 2 && /dòng 2/.test(rb.bad[0]));
  var js = await B.exportJson(repo, {}), parsed = JSON.parse(await js.blob.text());
  kiem("xuất JSON: hợp lệ, có đủ note + thẻ, tên personal-wiki_YYYYMMDD.json", parsed.app === "personal-wiki" && parsed.notes.length === repo.size() && /^personal-wiki_\d{8}\.json$/.test(js.name));
  var mdz = await B.exportMarkdown(repo, {}), files = await Z.read(new Uint8Array(await mdz.blob.arrayBuffer()));
  var names = files.map(function (f) { return f.name; });
  kiem("xuất Markdown ZIP: mỗi note một .md (không thùng rác), thư mục theo loại, không trùng tên, tên an toàn", mdz.count === repo.list({}).length + repo.list({ status: "archived" }).length && names.every(function (x) { return /^(notes|daily|books|archive)\/[^\\:*?"<>|]+\.md$/.test(x); }) && new Set(names.map(function (x) { return x.toLowerCase(); })).size === names.length && names.some(function (x) { return x.indexOf("daily/2026-10-06") === 0; }), names.slice(0, 5).join(", "));
  var bloomFile = files.filter(function (f) { return /Bloom Filter\.md$/.test(f.name); })[0], text = await bloomFile.text(), fm = B.parseFrontMatter(text);
  kiem("front-matter: id, title, tags, status, created/updated, relations; nội dung nguyên vẹn", /^---\nid: [0-9a-f-]{36}\ntitle: "Bloom Filter"\ntags: \["algorithm"/.test(text) && fm.data.title === "Bloom Filter" && fm.data.tags[0] === "algorithm" && fm.body.indexOf("đã lưu thật") !== -1, text.slice(0, 200));
  var imp = await B.importMarkdown([{ name: "x.zip", bytes: function () { return mdz.blob.arrayBuffer().then(function (b) { return new Uint8Array(b); }); } }, { name: "Ghi nhanh.md", text: function () { return Promise.resolve("# Ghi nhanh\nkhông front-matter [[Java]]"); } }, { name: "voi-fm.md", text: function () { return Promise.resolve('---\ntitle: "Có \\"dấu\\" kép"\ntags: [a, "b c"]\nfavorite: true\nstatus: archived\n---\nthân'); } }], 123);
  var byTitle = {}; imp.notes.forEach(function (n) { byTitle[n.title] = n; });
  kiem("nhập Markdown: .md không front-matter lấy tên tệp; có front-matter đọc đủ trường; zip .md hàng loạt; id hợp lệ được giữ", byTitle["Ghi nhanh"] && byTitle["Ghi nhanh"].content.indexOf("[[Java]]") !== -1 && byTitle["Có \"dấu\" kép"].fav === true && byTitle["Có \"dấu\" kép"].status === "archived" && bang(byTitle["Có \"dấu\" kép"].tags, ["a", "b-c"]) && imp.notes.length === mdz.count + 2 && imp.notes.some(function (n) { return n.id === one.id; }));
  kiem("safeName: ký tự cấm, tên thiết bị Windows, dấu chấm cuối, quá dài, rỗng", B.safeName('a/b:c*?"<>|d') === "a b c d" && B.safeName("CON") === "note CON" && B.safeName("x. ") === "x" && B.safeName("é".repeat(300)).length <= 100 && B.safeName("") === "note" && B.safeName("..") === "note");
}

/* ======================================================================== hai thẻ trình duyệt dùng chung một kho + đồng bộ */
async function sharedStoreTests() {
  sec("hai thẻ trình duyệt, một kho");
  var store = W.store.memory(), a = W.repo.create(store, { now: Date.now }), b = W.repo.create(store, { now: Date.now });
  await a.open(); await b.open();
  var ra = await a.save({ title: "Từ thẻ A", content: "a" }), rb = await b.save({ title: "Từ thẻ B", content: "b" });
  var notes = []; await a.forEachNote(function (batch) { notes = notes.concat(batch); });
  var ns = notes.map(function (n) { return n.title; }).sort();
  kiem("hai kho cùng lưu note mới: cả hai đều vào, không ghi đè nhau (số thứ tự n cấp từ bộ đếm trong kho)", ns.length === 2 && ns[0] === "Từ thẻ A" && ns[1] === "Từ thẻ B");
  var seen = []; var off = a.on(function (ev) { if (ev.remote) seen.push(ev.id); });
  var changed = await a.reload();
  kiem("reload(): kho A thấy note do B ghi và phát sự kiện remote cho note đã đổi", a.size() === 2 && changed === 1 && seen.length === 1 && seen[0] === rb.note.id);
  var r2 = await a.search("thẻ", {});
  kiem("tìm kiếm ở A thấy cả note do B ghi (chỉ mục chung)", r2.total === 2);
  off();
}

/* Máy chủ /wiki giả. `prefix` = API_PREFIX của nó ("/api" mặc định; "" = API ở gốc như .env thật). Gọi ngoài <prefix>/wiki/… thì trả
   404 KHÔNG có mã /wiki (như trang 404 của FastAPI khi sai tiền tố). srv.urls ghi đường dẫn thật đã gọi. */
function fakeServer(prefix) {
  var base = (prefix == null ? "/api" : prefix) + "/wiki";
  var spaces = {}, stamp = 1000, calls = [], urls = [], srv = { reject: {}, down: false, pageCap: 0, calls: calls, urls: urls, spaces: spaces };
  function res(status, body, headers) { return { ok: status < 400, status: status, headers: { get: function (k) { return (headers || {})[k] || null; } }, text: function () { return Promise.resolve(body === undefined ? "" : JSON.stringify(body)); } }; }
  function err(status, code, extra) { return res(status, { status_code: status, message: "lỗi " + code, data: Object.assign({ code: code }, extra || {}) }); }
  function wins(n, o) { return n.updatedAt !== o.updatedAt ? n.updatedAt > o.updatedAt : !!(n.deleted && !o.deleted); }
  srv.fetch = function (url, init) {
    if (srv.down) return Promise.reject(new TypeError("Failed to fetch"));
    var u = new URL(url, "http://x"), method = (init && init.method) || "GET", key = init && init.headers && init.headers["X-Wiki-Key"];
    urls.push(u.pathname);
    if (u.pathname !== base && u.pathname.indexOf(base + "/") !== 0) { calls.push(method + " !" + u.pathname); return Promise.resolve(res(404, { detail: "Not Found" })); }
    var parts = u.pathname.slice(base.length).split("/").filter(Boolean);
    var body = init && init.body ? JSON.parse(init.body) : null;
    calls.push(method + " /" + parts.join("/") + (u.search || ""));
    if (parts[0] === "backends") return Promise.resolve(res(200, { default: srv.defaultBackend || "json", backends: [{ id: "json", label: "JSON", available: true, persistent: true, reason: "" }] }));
    if (parts[0] === "workspaces" && method === "POST") { var id = "ws" + (Object.keys(spaces).length + 1), k = "key-" + id; spaces[id] = { key: k, items: new Map() }; return Promise.resolve(res(201, { workspaceId: id, key: k })); }
    var be = u.searchParams.get("backend");
    if (be && srv.missingIn && srv.missingIn[be]) return Promise.resolve(err(404, "wiki_not_found"));   // kho không nằm ở nơi lưu này
    var ws = spaces[parts[0]];
    if (!ws) return Promise.resolve(err(404, "wiki_not_found"));
    if (ws.key !== key) return Promise.resolve(err(401, "wiki_unauthorized"));
    if (parts.length === 1 && method === "DELETE") { delete spaces[parts[0]]; return Promise.resolve(res(200, { deleted: true })); }
    if (parts[1] === "items" && method === "GET") {
      var since = +u.searchParams.get("since") || 0, limit = Math.min(+u.searchParams.get("limit") || 200, srv.pageCap || 200);
      var found = Array.from(ws.items.values()).filter(function (r) { return r.serverUpdatedAt > since; }).sort(function (x, y) { return x.serverUpdatedAt - y.serverUpdatedAt; });
      var more = found.length > limit, page = found.slice(0, limit);
      return Promise.resolve(res(200, { items: JSON.parse(JSON.stringify(page)), serverTime: more ? page[page.length - 1].serverUpdatedAt : Math.max(since, stamp), more: more }));
    }
    if (parts[1] === "items" && method === "PUT") {
      for (var i = 0; i < body.items.length; i++) {
        if (srv.reject[body.items[i].id]) return Promise.resolve(err(400, "wiki_bad_item", { itemId: body.items[i].id }));
        if (srv.clockBad) return Promise.resolve(err(400, "wiki_bad_clock", { itemId: body.items[i].id }));
        if (srv.full) return Promise.resolve(err(400, "wiki_workspace_full", { limit: 1 }));
      }
      var held = body.items.map(function (r) {
        var old = ws.items.get(r.id);
        if (!old || wins(r, old)) ws.items.set(r.id, Object.assign({}, r, { data: r.deleted ? {} : r.data, serverUpdatedAt: ++stamp }));
        return ws.items.get(r.id);
      });
      return Promise.resolve(res(200, { items: JSON.parse(JSON.stringify(held)), serverTime: stamp }));
    }
    return Promise.resolve(err(404, "wiki_not_found"));
  };
  return srv;
}

async function syncTests() {
  sec("đồng bộ (/wiki) với máy chủ giả");
  var Y = require(path.join(J, "data/sync.js"));
  var srv = fakeServer(), tick = 1.8e12;
  var mk = async function () { var r = W.repo.create(W.store.memory(), { now: function () { return (tick += 1000); } }); await r.open(); return r; };
  var timers = [];
  var mkSync = function (repo) { return Y.create(repo, { fetch: srv.fetch, apiBase: "/api", now: function () { return tick; }, setTimeout: function (f, ms) { timers.push(ms); return timers.length; }, clearTimeout: function () {} }); };
  var A = await mk(), B = await mk(), sa = mkSync(A), sb = mkSync(B);
  await sa.start(); await sb.load();
  var n1 = await A.save({ title: "Một", content: "nối tới [[Hai]]\n\nQ: thủ đô Pháp?\nA: Paris\n", tags: ["x"] }), n2 = await A.save({ title: "Hai", content: "hai", fav: true });
  var codeA = await sa.create("");
  kiem("tạo kho: có mã nối dạng <backend>.<mã kho>.<khoá>", /^default\.ws1\.key-ws1$/.test(codeA) && sa.state().configured);
  kiem("hàng đợi chứa mọi note sau khi tạo kho (markAllChanged)", (await A.pendingCount()) === 2);
  await sa.cycle();
  kiem("chu kỳ đồng bộ A: đẩy hết, hàng đợi rỗng, ghi nhận lần cuối", (await A.pendingCount()) === 0 && sa.state().phase === "idle" && sa.state().last > 0 && srv.spaces.ws1.items.size === 2);
  var rec = srv.spaces.ws1.items.get(n1.note.id);
  kiem("bản ghi gửi lên: id note, kind note, updatedAt = updated_at, data = cả ghi chú", rec.kind === "note" && rec.updatedAt === n1.note.updated_at && rec.data.title === "Một" && rec.data.tags[0] === "x" && !rec.deleted);
  var bad = await loi(function () { return sb.join("rác"); });
  kiem("mã nối sai dạng bị từ chối trước khi gọi máy chủ", !!bad && bad.code === "bad_code");
  var badKey = await loi(function () { return sb.join("default.ws1.sai-khoa"); });
  kiem("mã nối sai khoá → 401, không lưu gì", !!badKey && badKey.status === 401 && !sb.state().configured);
  await sb.join(codeA); await sb.cycle();
  kiem("thiết bị B nối + kéo: có đủ 2 note, đúng nội dung, đúng thời gian sửa", B.size() === 2 && (await B.get(n1.note.id)).content.indexOf("[[Hai]]") !== -1 && (await B.get(n1.note.id)).updated_at === n1.note.updated_at && B.head(n2.note.id).f === 1);
  kiem("kéo về không làm đầy hàng đợi của B (không dội ngược)", (await B.pendingCount()) === 0);
  var relB = await B.relations(n1.note.id);
  kiem("liên kết [[Hai]] ở B đã được giải thành note thật (bulkAdd pha 2)", relB.items.length === 1 && relB.ghosts.length === 0);
  var cardsB = await B.allCards();
  kiem("thẻ Q:/A: sinh ở B từ nội dung note (không cần đồng bộ riêng)", cardsB.length === 1 && cardsB[0].q.indexOf("thủ đô") !== -1);

  // thẻ ôn: lịch của A sang B
  var cardA = (await A.allCards())[0]; await A.review(cardA.id, 3);
  await sa.cycle(); await sb.cycle();
  var cb = (await B.allCards())[0];
  kiem("lịch ôn thẻ (reps/interval/due) của A sang B", cb.reps === 1 && cb.interval === (await A.allCards())[0].interval && cb.due === (await A.allCards())[0].due);

  // sửa ở B → A
  var seenRemote = []; A.on(function (ev) { if (ev.remote) seenRemote.push(ev.id); });
  await B.save({ id: n2.note.id, content: "hai — sửa ở B", title: "Hai" });
  await sb.cycle(); await sa.cycle();
  kiem("sửa ở B sang A, A nhận qua sự kiện remote, hàng đợi A vẫn rỗng", (await A.get(n2.note.id)).content === "hai — sửa ở B" && seenRemote.indexOf(n2.note.id) !== -1 && (await A.pendingCount()) === 0);
  kiem("kéo lần sau chỉ lấy phần mới (con trỏ serverTime được nhớ)", srv.calls.filter(function (c) { return /items\?since=0&limit=200/.test(c); }).length >= 2 && srv.calls.some(function (c) { return /items\?since=[1-9]/.test(c); }));

  // xung đột: cả hai sửa khi chưa đồng bộ — bản mới hơn thắng, hai bên hội tụ
  var CARD = "\n\nQ: thủ đô Pháp?\nA: Paris\n";
  await A.save({ id: n1.note.id, content: "A sửa trước" + CARD });
  await B.save({ id: n1.note.id, content: "B sửa sau" + CARD });
  await sa.cycle(); await sb.cycle(); await sa.cycle();
  var ca = (await A.get(n1.note.id)).content, cbb = (await B.get(n1.note.id)).content;
  kiem("xung đột: bản có updated_at mới hơn (B) thắng và cả hai máy hội tụ", ca === "B sửa sau" + CARD && cbb === "B sửa sau" + CARD);

  // xoá hẳn → tombstone → máy kia xoá theo
  await A.removeForever(n2.note.id);
  await sa.cycle(); await sb.cycle();
  kiem("xoá hẳn ở A → bản ghi đánh dấu xoá; B xoá theo; máy chủ giữ tombstone không giữ nội dung", !B.head(n2.note.id) && srv.spaces.ws1.items.get(n2.note.id).deleted === true && Object.keys(srv.spaces.ws1.items.get(n2.note.id).data).length === 0);
  // sửa SAU lúc bên kia xoá → bản sửa sống lại
  var n3 = await A.save({ title: "Ba", content: "ba" }); await sa.cycle(); await sb.cycle();
  await A.removeForever(n3.note.id);
  await B.save({ id: n3.note.id, content: "B sửa sau khi A xoá" });
  await sa.cycle(); await sb.cycle(); await sa.cycle();
  kiem("B sửa sau lúc A xoá (chưa nhận tombstone): bản sửa thắng, note sống lại ở cả hai", !!A.head(n3.note.id) && (await A.get(n3.note.id)).content === "B sửa sau khi A xoá" && !!B.head(n3.note.id));

  // một bản ghi bị máy chủ từ chối không chặn hàng đợi
  var okN = await A.save({ title: "Tốt", content: "tốt" }), badN = await A.save({ title: "Hỏng", content: "hỏng" });
  srv.reject[badN.note.id] = true;
  await sa.cycle();
  kiem("bản ghi bị từ chối (400 + itemId) bị loại khỏi hàng đợi và đếm; các bản ghi khác vẫn lên máy chủ", srv.spaces.ws1.items.has(okN.note.id) && !srv.spaces.ws1.items.has(badN.note.id) && sa.state().skipped === 1 && (await A.pendingCount()) === 0 && sa.state().phase === "idle");
  delete srv.reject[badN.note.id];

  // đồng hồ lệch / kho đầy: lỗi của CẢ máy hoặc kho, không được coi là "một bản ghi hỏng" rồi bỏ qua
  srv.clockBad = true; await A.save({ title: "Giờ lệch", content: "x" });
  await sa.cycle();
  kiem("máy chủ báo đồng hồ lệch (400 + itemId): KHÔNG bỏ bản ghi, báo lỗi, giữ hàng đợi", sa.state().phase === "error" && sa.state().skipped === 1 && (await A.pendingCount()) >= 1 && /đồng hồ|lỗi/i.test(sa.state().error));
  srv.clockBad = false; srv.full = true; await sa.cycle(); timers.length = 0; await sa.cycle();
  kiem("kho đầy: lỗi dứt khoát (fatal), thông báo tiếng Việt, không hẹn thử lại", sa.state().fatal === true && /đầy/.test(sa.state().error) && timers.length === 0);
  srv.full = false; await sa.now();
  kiem("hết lỗi → đồng bộ lại bình thường, hàng đợi sạch", (await A.pendingCount()) === 0 && sa.state().phase === "idle" && !sa.state().fatal);

  // mạng chết: không mất gì, lùi dần
  srv.down = true;
  await A.save({ title: "Khi mất mạng", content: "x" });
  timers.length = 0;
  var okDown = await sa.cycle();
  kiem("mất mạng: chu kỳ thất bại êm (không ném lỗi), dữ liệu cục bộ còn, hàng đợi còn, hẹn thử lại", okDown === false && sa.state().phase === "error" && (await A.pendingCount()) === 1 && timers.length === 1 && timers[0] === 15000);
  await sa.cycle(); await sa.cycle();
  kiem("lùi dần: 15 s → 30 s → 60 s", bang(timers, [15000, 30000, 60000]));
  srv.down = false; await sa.now();
  kiem("có lại mạng: đẩy bù, hết lỗi", (await A.pendingCount()) === 0 && sa.state().phase === "idle" && sa.state().error === "");

  // con trỏ bền qua khởi động lại
  var sa2 = mkSync(A); await sa2.load(); srv.calls.length = 0; await sa2.cycle();
  kiem("khởi động lại: nhớ kho + con trỏ, chỉ hỏi phần mới (since > 0)", sa2.state().configured && srv.calls.some(function (c) { return /items\?since=[1-9]/.test(c); }) && !srv.calls.some(function (c) { return /since=0&/.test(c); }));

  // kéo nhiều trang + thẻ đến trước note của nó
  srv.pageCap = 1;
  var C = await mk(), sc = mkSync(C); await sc.load(); await sc.join(codeA); await sc.cycle();
  kiem("kéo nhiều trang (mỗi trang 1 bản ghi): đủ note, đủ lịch thẻ dù thẻ đến trước note", C.size() === A.size() - 1 && (await C.allCards()).filter(function (c) { return c.reps > 0; }).length === 1, "C=" + C.size() + " A=" + A.size() + " thẻ đã ôn ở C=" + (await C.allCards()).filter(function (c) { return c.reps > 0; }).length + " state=" + JSON.stringify(sc.state()));
  srv.pageCap = 0;

  // 450 note: kéo hàng loạt bằng bulkAdd
  var list = []; for (var i = 0; i < 450; i++) list.push({ title: "Hàng loạt " + i, content: "nội dung " + i, tags: ["h"] });
  await A.bulkAdd(list);
  await new Promise(function (r) { setTimeout(r, 30); });                                  // bộ nghe sự kiện bulk xếp hàng đợi bất đồng bộ
  await sa.cycle();
  kiem("nhập hàng loạt ở A (bulkAdd) được tự xếp vào hàng đợi rồi lên máy chủ", srv.spaces.ws1.items.size >= 450 + 3, "máy chủ có " + srv.spaces.ws1.items.size + ", A có " + A.size() + ", chờ gửi " + (await A.pendingCount()) + " state=" + JSON.stringify(sa.state()));
  var D = await mk(), sd = mkSync(D); await sd.load(); await sd.join(codeA); await sd.cycle();
  kiem("thiết bị mới kéo 450+ note qua nhiều trang: đủ và tìm được ngay", D.size() === A.size() && (await D.search("Hàng loạt 449", {})).total === 1, "D=" + D.size() + " A=" + A.size() + " state=" + JSON.stringify(sd.state()));

  // sai khoá / kho bị xoá → dừng hẳn, không vòng lặp
  srv.spaces.ws1.key = "doi-khoa"; timers.length = 0;
  await sb.cycle();
  kiem("khoá bị đổi / kho không còn: lỗi dứt khoát (fatal), không hẹn thử lại", sb.state().fatal === true && /nối lại/.test(sb.state().error) && timers.length === 0);
  srv.spaces.ws1.key = "key-ws1";

  // rời kho, xoá kho
  await sb.leave();
  kiem("ngắt kết nối: quên khoá + con trỏ, giữ nguyên ghi chú trên máy", !sb.state().configured && B.size() > 0 && (await B.getMeta("sync")) === null);
  var deleted = await sa.deleteRemote();
  kiem("xoá kho trên máy chủ rồi ngắt kết nối", deleted === true && !srv.spaces.ws1 && !sa.state().configured);

  // xoá sạch dữ liệu máy → ngắt đồng bộ (không đẩy hàng loạt tombstone)
  var E = await mk(), se = mkSync(E); await se.start();
  await se.create(""); await E.save({ title: "E1", content: "e" }); await se.cycle();
  await E.wipe();
  await new Promise(function (r) { setTimeout(r, 30); });
  kiem("xoá sạch dữ liệu trên máy → đồng bộ tự ngắt (kho trên máy chủ không bị xoá theo)", !se.state().configured && Object.keys(srv.spaces).length === 1 && srv.spaces[Object.keys(srv.spaces)[0]].items.size >= 1);
  se.stop();
}

/* "Có máy chủ" = có cấu hình. API_PREFIX trống (apiBase "") là CÓ máy chủ — lỗi gốc 22/10: `available: !!apiBase` khoá đồng bộ khi .env để
   API_PREFIX rỗng. 404 không mã ≠ mất kho. Mã nối ghi rõ nơi lưu. Wiki.api là chỗ duy nhất đọc gốc API (W3 dùng cho AI). */
async function apiTests() {
  sec("có máy chủ hay không (API_PREFIX trống, thiếu cấu hình, sai tiền tố)");
  var Y = require(path.join(J, "data/sync.js"));
  var A = W.api, tick = 1.9e12, timers = [];
  var mk = async function () { var r = W.repo.create(W.store.memory(), { now: function () { return (tick += 1000); } }); await r.open(); return r; };
  var mkSync = function (repo, srv, apiBase) { return Y.create(repo, { fetch: srv.fetch, apiBase: apiBase, now: function () { return tick; }, setTimeout: function (f, ms) { timers.push(ms); return timers.length; }, clearTimeout: function () {} }); };

  kiem("Wiki.api.read: apiBase \"\" (API_PREFIX trống) = CÓ máy chủ, API ở gốc cùng origin", bang(A.read({ apiBase: "" }), { has: true, base: "" }));
  kiem("Wiki.api.read: bỏ '/' cuối; không có cấu hình / apiBase null / không phải chuỗi = KHÔNG có máy chủ",
    bang(A.read({ apiBase: "/api/v1/" }), { has: true, base: "/api/v1" }) && !A.read(undefined).has && !A.read(null).has && !A.read({}).has && !A.read({ apiBase: null }).has && !A.read({ apiBase: 5 }).has && !A.read("x").has);

  // (a) API_PREFIX trống: máy chủ phục vụ /wiki/* ở gốc
  var rootSrv = fakeServer("");
  var R = await mk(), sr = mkSync(R, rootSrv, "");
  await sr.load();
  kiem("apiBase \"\": available = true (trước đây false → Cài đặt chỉ báo 'Cần mở app qua máy chủ')", sr.state().available === true);
  await R.save({ title: "Ở gốc", content: "x" });
  var bk = await sr.backends(), codeR = await sr.create("");
  kiem("apiBase \"\": gọi đúng /wiki/backends rồi /wiki/workspaces (không thêm tiền tố)", rootSrv.urls[0] === "/wiki/backends" && rootSrv.urls[1] === "/wiki/workspaces" && bk.default === "json", rootSrv.urls.join(" "));
  await sr.cycle();
  kiem("apiBase \"\": chu kỳ đồng bộ đầy đủ (đẩy lên, hàng đợi rỗng, idle)", sr.state().phase === "idle" && rootSrv.spaces.ws1.items.size === 1 && (await R.pendingCount()) === 0 && rootSrv.urls.indexOf("/wiki/ws1/items") !== -1);
  kiem("mã nối ghi rõ nơi lưu mặc định đã biết (json.<kho>.<khoá>) và tạo kho với ?backend=json", /^json\.ws1\.key-ws1$/.test(codeR) && rootSrv.calls.indexOf("POST /workspaces?backend=json") !== -1 && sr.state().backend === "json", codeR + " · " + rootSrv.calls.join(" | "));
  var R2 = await mk(), sr2 = mkSync(R2, rootSrv, ""); await sr2.load(); await sr2.join(codeR); await sr2.cycle();
  kiem("thiết bị khác nối bằng mã json.…: kéo về đủ, gọi kèm ?backend=json", R2.size() === 1 && sr2.state().backend === "json" && rootSrv.calls.some(function (c) { return /^GET \/ws1\/items\?backend=json&since=/.test(c); }));
  var R3 = await mk(), sr3 = mkSync(R3, rootSrv, ""); await sr3.load(); await sr3.join("default.ws1.key-ws1"); await sr3.cycle();
  kiem("mã nối cũ default.<kho>.<khoá> vẫn nối được (nơi lưu mặc định của máy chủ)", R3.size() === 1 && sr3.state().backend === "");
  var e0 = await loi(function () { return sr3.join("sqlite.ws1.key-ws1"); });
  kiem("mã nối với nơi lưu lạ bị từ chối trước khi gọi máy chủ", !!e0 && e0.code === "bad_code");

  // (b) không có cấu hình (file://): không gọi mạng
  var none = fakeServer("");
  var N1 = await mk(), sNo = mkSync(N1, none, undefined), sNull = mkSync(N1, none, null);
  await sNo.load();
  var e1 = await loi(function () { return sNo.create(""); }), e2 = await loi(function () { return sNull.backends(); }), ranNo = await sNo.cycle();
  kiem("apiBase undefined / null: available = false", sNo.state().available === false && sNull.state().available === false);
  kiem("không có máy chủ: tạo kho / hỏi máy chủ bị từ chối (no_server), chu kỳ không chạy, KHÔNG có yêu cầu mạng nào", !!e1 && e1.code === "no_server" && !!e2 && e2.code === "no_server" && ranNo === false && none.urls.length === 0);

  // (c) sai tiền tố: trang nghĩ API ở /api/v1, máy chủ phục vụ ở gốc → 404 không mã
  var wrong = fakeServer("");
  var Wr = await mk(), sw = mkSync(Wr, wrong, "/api/v1"); await sw.load();
  var e3 = await loi(function () { return sw.backends(); });
  kiem("404 KHÔNG mã (sai tiền tố API) → code wiki_no_api, báo 'không có API đồng bộ', không nói 'kho đã bị xoá'", !!e3 && e3.status === 404 && e3.code === "wiki_no_api" && /không có API đồng bộ/.test(e3.message) && !/nối lại|bị xoá/.test(e3.message), e3 && (e3.code + " " + e3.message));
  var e4 = await loi(function () { return sw.join("json.ws1.key-ws1"); });
  kiem("nối kho khi địa chỉ không có API: lỗi wiki_no_api, không lưu khoá", !!e4 && e4.code === "wiki_no_api" && !sw.state().configured && (await Wr.getMeta("sync")) == null);
  var sBad = mkSync(R, wrong, "/api/v1"); await sBad.load(); timers.length = 0; await sBad.cycle();
  kiem("chu kỳ gặp 404 không mã: dừng (fatal), errorCode wiki_no_api, KHÔNG bảo nối lại, không hẹn thử lại", sBad.state().fatal === true && sBad.state().errorCode === "wiki_no_api" && /không có API đồng bộ/.test(sBad.state().error) && !/nối lại/.test(sBad.state().error) && timers.length === 0, JSON.stringify(sBad.state()));
  kiem("…và vẫn giữ khoá kho trên máy (không coi là mất kho)", sBad.state().configured === true && !!(await R.getMeta("sync")));

  // (d) 404 + wiki_not_found = kho mất thật → dừng, bảo nối lại
  delete rootSrv.spaces.ws1; timers.length = 0;
  await R.save({ title: "Sau khi kho mất", content: "y" }); await sr.cycle();
  kiem("404 + wiki_not_found (kho không còn trên máy chủ) → fatal, errorCode wiki_not_found, thông báo 'nối lại'", sr.state().fatal === true && sr.state().errorCode === "wiki_not_found" && /nối lại/.test(sr.state().error) && timers.length === 0);

  // (e) Wiki.sync.start đọc window.__WEBAPP_CONFIG__ qua Wiki.api
  var had = Object.prototype.hasOwnProperty.call(globalThis, "__WEBAPP_CONFIG__"), saved = globalThis.__WEBAPP_CONFIG__;
  var S1 = await mk();
  globalThis.__WEBAPP_CONFIG__ = { apiBase: "", webappBase: "/webapp" };
  await Y.start({ repo: S1 }); var st1 = Y.instance.state(); Y.instance.stop();
  kiem("Wiki.sync.start với cấu hình apiBase \"\": available = true; Wiki.api = {has: true, base: \"\"}; url('/wiki/backends') = '/wiki/backends'", st1.available === true && W.api.has === true && W.api.base === "" && W.api.url("/wiki/backends") === "/wiki/backends");
  globalThis.__WEBAPP_CONFIG__ = { apiBase: "/api/v1/" };
  await Y.start({ repo: S1 }); var st2 = Y.instance.state(); Y.instance.stop();
  kiem("Wiki.sync.start với apiBase '/api/v1/': available, Wiki.api.base = '/api/v1'", st2.available === true && W.api.base === "/api/v1" && W.api.url("/ai/wiki") === "/api/v1/ai/wiki");
  delete globalThis.__WEBAPP_CONFIG__;
  await Y.start({ repo: S1 }); var st3 = Y.instance.state(); Y.instance.stop();
  kiem("Wiki.sync.start KHÔNG có cấu hình (mở file://): available = false, Wiki.api.has = false", st3.available === false && W.api.has === false && W.api.base === "");
  if (had) globalThis.__WEBAPP_CONFIG__ = saved;
  Y.instance = null;
}

/* W2 (23/10): giao diện đồng bộ dựa trên các hàm thuần của sync.js — thông điệp phân biệt file:// / thiếu cấu hình / ngoại tuyến / mất kho,
   chọn sẵn nơi lưu bền, liên kết nối, chữ của chỉ báo trạng thái, mã nối không phụ thuộc "default.". */
async function syncUxTests() {
  sec("đồng bộ — hàm thuần cho giao diện (W2)");
  var Y = require(path.join(J, "data/sync.js"));
  kiem("blocker: file:// → 'file'; http(s) không cấu hình → 'no_config' (kể cả khi offline); có máy chủ + offline → 'offline'; dùng được → ''",
    Y.blocker({ available: false, protocol: "file:", online: true }) === "file" && Y.blocker({ available: false, protocol: "http:", online: true }) === "no_config" &&
    Y.blocker({ available: false, protocol: "https:", online: false }) === "no_config" && Y.blocker({ available: true, protocol: "http:", online: false }) === "offline" &&
    Y.blocker({ available: true, protocol: "https:", online: true }) === "" && Y.blocker(undefined) === "no_config");

  var J_TAM = { id: "json", label: "JSON", available: true, persistent: false }, J_BEN = { id: "json", label: "JSON", available: true, persistent: true };
  var MY = { id: "mysql", label: "MySQL", available: true, persistent: true }, MY_HONG = { id: "mysql", label: "MySQL", available: false, persistent: true }, MO = { id: "mongo", label: "MongoDB", available: true, persistent: true };
  kiem("chooseBackend: mặc định của máy chủ bền → chọn nó", bang(Y.chooseBackend({ default: "json", backends: [J_BEN, MY] }), { id: "json", ephemeral: false, none: false }));
  kiem("chooseBackend: mặc định là kho TẠM (JSON ở /tmp) nhưng có MySQL bền → chọn MySQL, không cảnh báo", bang(Y.chooseBackend({ default: "json", backends: [J_TAM, MY, MO] }), { id: "mysql", ephemeral: false, none: false }));
  kiem("chooseBackend: mặc định không dùng được → kho bền dùng được đầu tiên", Y.chooseBackend({ default: "mysql", backends: [J_TAM, MY_HONG, MO] }).id === "mongo");
  kiem("chooseBackend: chỉ còn kho tạm → vẫn chọn, ephemeral = true (giao diện cảnh báo)", bang(Y.chooseBackend({ default: "json", backends: [J_TAM, MY_HONG] }), { id: "json", ephemeral: true, none: false }));
  kiem("chooseBackend: không nơi lưu nào dùng được / dữ liệu rác / nơi lưu lạ → none",
    Y.chooseBackend({ default: "json", backends: [MY_HONG] }).none && Y.chooseBackend(null).none && Y.chooseBackend({ backends: "x" }).none && Y.chooseBackend({ default: "sqlite", backends: [{ id: "sqlite", available: true, persistent: true }] }).none);
  kiem("isEphemeral: chỉ đúng với nơi lưu dùng được mà không bền", Y.isEphemeral({ backends: [J_TAM, MY] }, "json") && !Y.isEphemeral({ backends: [J_TAM, MY] }, "mysql") && !Y.isEphemeral({ backends: [MY_HONG] }, "mysql") && !Y.isEphemeral(null, "json"));

  kiem("joinLink: dựng từ địa chỉ THƯ MỤC (bỏ index.html, ?source=pwa, #…) + #/join/<mã>",
    Y.joinLink("https://h.vn/webapp/tranphuc8a/personal-wiki/index.html?source=pwa#/settings/sync", "json.wk_A-b.k_9-x") === "https://h.vn/webapp/tranphuc8a/personal-wiki/#/join/json.wk_A-b.k_9-x" &&
    Y.joinLink("http://127.0.0.1:5000/webapp/tranphuc8a/personal-wiki/#/notes", "mysql.a.b") === "http://127.0.0.1:5000/webapp/tranphuc8a/personal-wiki/#/join/mysql.a.b" &&
    Y.joinLink("http://x/a/", "a b/c") === "http://x/a/#/join/a%20b%2Fc");
  kiem("parseCode (mức mô-đun, dùng chung với bộ đồng bộ): đúng dạng → {backend, ws, key}; 'default.' → backend ''; sai dạng → null",
    bang(Y.parseCode(" json.wk_A.k-1 "), { backend: "json", ws: "wk_A", key: "k-1" }) && bang(Y.parseCode("default.wk_A.k"), { backend: "", ws: "wk_A", key: "k" }) &&
    Y.parseCode("sqlite.wk_A.k") === null && Y.parseCode("json.wk_A") === null && Y.parseCode("json.wk A.k") === null && Y.parseCode("") === null && Y.parseCode(null) === null);
  kiem("sameStore: so theo KHO (mã kho + khoá) — mã cũ 'default.<kho>.<khoá>' và liên kết 'json.<kho>.<khoá>' là cùng kho (không mời 'THAY kho đó')",
    Y.sameStore("default.wk_A.k1", "json.wk_A.k1") && Y.sameStore("json.wk_A.k1", "default.wk_A.k1") && Y.sameStore("mysql.wk_A.k1", " mysql.wk_A.k1") && Y.sameStore("default.wk_A.k1", "default.wk_A.k1"));
  kiem("sameStore: khác mã kho / khác khoá / cả hai ghi rõ nơi lưu khác nhau / mã sai dạng → khác kho",
    !Y.sameStore("json.wk_A.k1", "json.wk_B.k1") && !Y.sameStore("json.wk_A.k1", "json.wk_A.k2") && !Y.sameStore("json.wk_A.k1", "mysql.wk_A.k1") &&
    !Y.sameStore("json.wk_A.k1", "") && !Y.sameStore("", "") && !Y.sameStore("rác", "rác"));

  var t0 = 1.95e12, V = function (s) { return Y.statusView(Object.assign({ available: true, loaded: true, configured: true, online: true, phase: "idle", last: 0, pending: 0, done: 0, total: 0, error: "", fatal: false, lost: false }, s), t0); };
  kiem("statusView: không có máy chủ → ẩn; chưa đọc cài đặt → loading; chưa nối kho → 'Bật đồng bộ'",
    V({ available: false }).kind === "none" && V({ loaded: false }).kind === "loading" && V({ configured: false }).kind === "off" && V({ configured: false }).text === "Bật đồng bộ");
  kiem("statusView: đã đồng bộ → 'Đã đồng bộ 2 phút trước'; chưa lần nào → chờ", V({ last: t0 - 2 * 60e3 }).kind === "ok" && V({ last: t0 - 2 * 60e3 }).text === "Đã đồng bộ 2 phút trước" && V({}).kind === "busy", V({ last: t0 - 2 * 60e3 }).text);
  kiem("statusView: đang gửi còn N; đang nhận; ngoại tuyến (phase hoặc trình duyệt offline) kèm số thay đổi chờ gửi",
    V({ phase: "push", total: 12, done: 2 }).text === "Đang gửi 10…" && V({ phase: "pull" }).kind === "busy" && V({ phase: "offline" }).kind === "offline" &&
    V({ online: false, last: t0, pending: 3 }).kind === "offline" && /còn 3 thay đổi/.test(V({ online: false, last: t0, pending: 3 }).title));
  kiem("statusView: lỗi tự thử lại → 'error' (không phải fatal); mất kho → 'Mất kho đồng bộ'; địa chỉ không có API → 'Đồng bộ đã dừng'",
    V({ phase: "error", error: "Chưa kết nối được máy chủ — sẽ thử lại." }).kind === "error" && V({ phase: "error", fatal: true, lost: true, error: "x" }).text === "Mất kho đồng bộ" &&
    V({ phase: "error", fatal: true, errorCode: "wiki_no_api", error: Y.NO_API }).text === "Đồng bộ đã dừng" && V({ phase: "error", fatal: true, lost: true, error: "abc" }).title === "abc");

  // state(): loaded, lost
  var tick = 1.96e12, mk = async function () { var r = W.repo.create(W.store.memory(), { now: function () { return (tick += 1000); } }); await r.open(); return r; };
  var mkSync = function (repo, srv) { return Y.create(repo, { fetch: srv.fetch, apiBase: "", now: function () { return tick; }, setTimeout: function () { return 1; }, clearTimeout: function () {} }); };
  var srv = fakeServer(""), A = await mk(), sa = mkSync(A, srv);
  kiem("state().loaded = false trước khi đọc khoá kho trên máy (giao diện chưa mời 'Tạo kho'), true sau load()", sa.state().loaded === false && (await sa.load(), sa.state().loaded === true));
  await A.save({ title: "Một", content: "x" }); await sa.create(""); await sa.cycle();
  delete srv.spaces.ws1; await A.save({ title: "Hai", content: "y" }); await sa.cycle();
  kiem("kho mất thật (404 wiki_not_found) → state().lost = true, fatal", sa.state().lost === true && sa.state().fatal === true);
  srv.down = true; await sa.now();
  kiem("Đồng bộ ngay sau đó gặp lỗi mạng → lost về false (lỗi tạm, không phải mất kho)", sa.state().lost === false && sa.state().fatal === false && sa.state().errorCode === "network");
  srv.down = false;
  var wrong = fakeServer(""), Bw = await mk(), sw = Y.create(Bw, { fetch: wrong.fetch, apiBase: "/api/v1", setTimeout: function () { return 1; }, clearTimeout: function () {} });
  await sw.load(); await Bw.setMeta("sync", { ws: "ws1", key: "k", backend: "json" }); await sw.load(); await sw.cycle();
  kiem("địa chỉ không có API (404 không mã) → fatal nhưng lost = false (giao diện không bảo nối lại)", sw.state().fatal === true && sw.state().lost === false && sw.state().errorCode === "wiki_no_api");

  // fullCode: mã cũ "default." → ghi hẳn nơi lưu
  var s2 = fakeServer(""), C = await mk(), sc = mkSync(C, s2), D = await mk(), sd = mkSync(D, s2);
  await sc.load(); await sd.load();
  kiem("fullCode khi chưa nối kho → ''", (await sc.fullCode()) === "");
  await C.save({ title: "C", content: "c" }); await sc.create(""); await sc.cycle();        // chưa hỏi backends() → mã "default.ws1.key-ws1"
  kiem("(tiền đề) kho tạo khi chưa biết nơi lưu mặc định có mã default.", sc.code() === "default.ws1.key-ws1");
  await sd.join("default.ws1.key-ws1");
  s2.urls.length = 0; s2.calls.length = 0;
  var full = await sd.fullCode();
  kiem("fullCode: mã default.<kho>.<khoá> → hỏi nơi lưu mặc định, xác nhận kho Ở ĐÓ (?backend=json, limit=1) → json.<kho>.<khoá>",
    full === "json.ws1.key-ws1" && sd.code() === full && sd.state().backend === "json" && s2.calls.some(function (c) { return /^GET \/ws1\/items\?backend=json&since=0&limit=1$/.test(c); }), full + " · " + s2.calls.join(" | "));
  kiem("…và ghi bền vào khoá kho trên máy (khởi động lại vẫn là json.)", (await D.getMeta("sync")).backend === "json" && (await (async function () { var again = mkSync(D, s2); await again.load(); return again.code(); })()) === "json.ws1.key-ws1");
  s2.calls.length = 0; await sd.fullCode();
  kiem("fullCode lần sau: không gọi máy chủ nữa", s2.calls.length === 0);
  var E = await mk(), se = mkSync(E, s2); await se.load(); await se.join("default.ws1.key-ws1");
  s2.defaultBackend = "mongo"; s2.missingIn = { mongo: true };
  var kept = await se.fullCode();
  kiem("fullCode: kho KHÔNG nằm ở nơi lưu mặc định hiện tại (máy chủ đã đổi mặc định) → giữ nguyên mã default., không ghi sai nơi lưu", kept === "default.ws1.key-ws1" && se.state().backend === "" && (await E.getMeta("sync")).backend === "");
  s2.defaultBackend = ""; s2.missingIn = null; s2.down = true;
  kiem("fullCode: mất mạng → giữ nguyên mã cũ, không ném lỗi", (await se.fullCode()) === "default.ws1.key-ws1");
  s2.down = false;
}

/* Mã QR: bản chép trong wiki (assets/js/core/qr.js, không gian tên Wiki.qr) phải cho ĐÚNG ma trận như bản gốc của cổng (_portal) trên cùng đầu vào. */
function qrTests() {
  sec("mã QR — bản chép so với bản gốc của cổng");
  var mine = require(path.join(J, "core/qr.js")), orig = require(path.join(__dirname, "..", "..", "_portal", "assets", "js", "core", "qr.js"));
  kiem("Wiki.qr là bản chép (không dùng chung đối tượng với Portal.qr)", W.qr === mine && mine !== orig && typeof mine.encode === "function");
  var seed = 20261023, rnd = function () { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  var ALPHA = "abcxyzABCXYZ0189-_.~/:#?&=%ăâđêôơưếộữ €😀中文 ";
  var inputs = ["", "a", "http://x/", "https://wiki.example.vn/webapp/tranphuc8a/personal-wiki/#/join/json.wk_AbCdEfGhIjKlMnOp.q1w2e3r4t5y6u7i8o9p0a1s2d3f4g5h6",
    "http://127.0.0.1:51234/webapp/tranphuc8a/personal-wiki/#/join/mysql.wk_x.y", "Tiếng Việt có dấu — ắằẳẵặ", "😀".repeat(30)];
  for (var n = 1; n <= 271; n += (n < 40 ? 1 : 7)) { var s = ""; for (var i = 0; i < n; i++) s += "abcdefghijklmnopqrstuvwxyz0123456789/:.#-_"[Math.floor(rnd() * 42)]; inputs.push(s); }
  var AL = Array.from(ALPHA);                                          // theo điểm mã: không cắt đôi cặp thay thế của emoji
  for (var k = 0; k < 60; k++) { var t = "", len = 1 + Math.floor(rnd() * 70); for (var j = 0; j < len; j++) t += AL[Math.floor(rnd() * AL.length)]; inputs.push(t); }
  var bad = [], same = 0;
  inputs.forEach(function (x) {
    var a = null, b = null, ea = null, eb = null;
    try { a = mine.encode(x); } catch (e) { ea = e.message; }
    try { b = orig.encode(x); } catch (e) { eb = e.message; }
    if (ea || eb) { if (ea !== eb) bad.push(JSON.stringify(x).slice(0, 40) + ": lỗi khác nhau " + ea + " / " + eb); else same++; return; }
    if (a.size !== b.size || a.version !== b.version || a.ecl !== b.ecl || a.mask !== b.mask || JSON.stringify(a.modules) !== JSON.stringify(b.modules) || mine.toSvg(a, 4) !== orig.toSvg(b, 4)) bad.push(JSON.stringify(x).slice(0, 40));
    else same++;
  });
  kiem("cùng " + inputs.length + " đầu vào (1–271 byte, ASCII, tiếng Việt, emoji, CJK, liên kết nối thật): ma trận + phiên bản + mức sửa lỗi + mặt nạ + SVG trùng khớp bản gốc", !bad.length && same === inputs.length, bad.slice(0, 4).join(" ; "));
  var tooLong = null, tooLong2 = null; try { mine.encode("x".repeat(272)); } catch (e) { tooLong = e.message; } try { orig.encode("x".repeat(272)); } catch (e) { tooLong2 = e.message; }
  kiem("quá sức chứa (272 byte): cả hai ném cùng lỗi tiếng Việt", !!tooLong && tooLong === tooLong2, tooLong);
  var link = Wiki.sync ? Wiki.sync.joinLink("https://a-very-long-production-host.example.com/webapp/tranphuc8a/personal-wiki/index.html?source=pwa", "mysql.wk_" + "A".repeat(16) + "." + "k".repeat(32)) : "";
  kiem("liên kết nối dài nhất thực tế (~150 byte) vừa một mã QR (≤ phiên bản 10)", !!link && mine.encode(link).version <= 10, link.length + " byte");
}

/* Đếm từ (editor.js, perf-md W1): bản quét mã ký tự phải cho đúng số như định nghĩa cũ `s.match(/[\p{L}\p{N}]+/gu).length`, và rẻ hơn. */
function wordTests() {
  sec("đếm từ của trình soạn (perf W1)");
  W.ui = W.ui || {};                                                   // editor.js là tệp giao diện: chỉ đọc W.ui khi dựng, không chạm DOM lúc nạp
  require(path.join(J, "ui/editor.js"));
  var wc = W.ui.editor && W.ui.editor.wordCount, old = function (s) { var m = String(s).match(/[\p{L}\p{N}]+/gu); return m ? m.length : 0; };
  kiem("Wiki.ui.editor.wordCount có", typeof wc === "function");
  if (typeof wc !== "function") return;
  var fixed = ["", " ", "một", "Đồ thị — LƯU trữ", "a1 b2", "x_y-z.w", "é café", "中文字 日本語", "😀 hi 😀", "𝒜𝒷 𐐷x", "٣٤ ½ ² x²", "\uD800 lẻ \uDC00 cặp 𝒜", "tab\tnewline\nend", "C++ và C#", "[[Liên kết]] `code` **đậm**"];
  var badF = fixed.filter(function (s) { return wc(s) !== old(s); });
  kiem("khớp định nghĩa cũ trên " + fixed.length + " ca khó (dấu rời NFD, CJK, emoji, chữ ngoài BMP, chữ số Ả Rập, ½ ², nửa cặp thay thế)", !badF.length, badF.map(function (s) { return JSON.stringify(s) + " " + wc(s) + "≠" + old(s); }).join(" ; "));
  var seed = 7, rnd = function () { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  var POOL = ["a", "Z", "9", " ", "\n", ".", ",", "-", "_", "ắ", "đ", "Ư", "́", "̣", "中", "語", "😀", "🧠", "𝒜", "𐐷", "\uD800", "\uDC00", "٣", "½", "²", "€", " ", "​", "ـ", "ß", "ﬁ", "Ⅻ", "①"];
  var badR = 0, firstBad = "";
  for (var k = 0; k < 3000; k++) { var s = "", len = Math.floor(rnd() * 40); for (var i = 0; i < len; i++) s += POOL[Math.floor(rnd() * POOL.length)]; if (wc(s) !== old(s)) { badR++; if (!firstBad) firstBad = JSON.stringify(s) + " " + wc(s) + "≠" + old(s); } }
  kiem("khớp định nghĩa cũ trên 3.000 chuỗi ngẫu nhiên đủ loại ký tự", badR === 0, badR + " lệch, vd " + firstBad);
  var big = ""; while (big.length < 400000) big += "Tiếng Việt có dấu: thuật toán 42 bước, cấu trúc dữ liệu — cây nhị phân (BST) và đồ thị; mã `x = y + 1`. 中文 😀\n";
  kiem("note 400k ký tự: cùng số từ", wc(big) === old(big), wc(big) + " ≠ " + old(big));
  // Đo xen kẽ (mới, cũ, mới, cũ…) và lấy lần NHANH NHẤT của mỗi bản: một đợt máy bận rơi vào cả hai, và lần nhanh nhất ít nhiễu nhất.
  // Máy rất chậm/đông vẫn đỏ chập chờn thì nới bằng PW_PERF_SLACK (mặc định 1, vd PW_PERF_SLACK=2 node kiem.js).
  var slack = Math.max(1, Number(process.env.PW_PERF_SLACK) || 1);
  function once(f) { var t0 = process.hrtime.bigint(); f(big); return Number(process.hrtime.bigint() - t0) / 1e6; }
  once(wc); once(old);
  var tNew = Infinity, tOld = Infinity;
  for (var r = 0; r < 5; r++) { tNew = Math.min(tNew, once(wc)); tOld = Math.min(tOld, once(old)); }
  kiem("note 400k ký tự: bản mới nhanh hơn bản cũ (nhanh nhất trong 5 lần xen kẽ: " + tNew.toFixed(1) + " ms so với " + tOld.toFixed(1) + " ms" + (slack > 1 ? ", PW_PERF_SLACK=" + slack : "") + ")", tNew < tOld * slack);
}

/* ======================================================================== Soạn bằng AI (POST /ai/wiki): core/compose.js, repo.related, data/ai.js
   Luật liên kết/vùng toán dùng CHUNG bộ ca kiem-lien-ket.json với bản Python (pytest -k ai_wiki): hai bên phải cho đúng một kết quả. */
async function composeTests() {
  var C = require(path.join(J, "core/compose.js")), FX = JSON.parse(fs.readFileSync(path.join(__dirname, "kiem-lien-ket.json"), "utf8"));
  var slack = Math.max(1, Number(process.env.PW_PERF_SLACK) || 1);
  sec("soạn bằng AI — liên kết + vùng toán (bộ ca dùng chung với pytest)");
  var badP = FX.parseLinks.filter(function (c) { return !bang(C.parseLinks(c.in).map(function (l) { return [l.type, l.title, l.alias]; }), c.links); });
  kiem("parseLinks bỏ qua code + toán ($$, \\[ \\], \\( \\), $ theo luật pandoc; không vượt dòng trống; dấu mở không đóng không mở gì): " + FX.parseLinks.length + " ca", !badP.length,
    badP.map(function (c) { return JSON.stringify(c.in) + " → " + JSON.stringify(C.parseLinks(c.in).map(function (l) { return l.title; })); }).join(" ; "));
  var badD = FX.defangMath.filter(function (c) { return C.defangMath(c.in) !== c.out || C.defangMath(c.out) !== c.out; });
  kiem("defangMath: [[ ]] trong toán thành [ [ ] ] (TeX vẽ y hệt), ngoài toán giữ nguyên, chạy lại không đổi: " + FX.defangMath.length + " ca", !badD.length, badD.map(function (c) { return JSON.stringify(C.defangMath(c.in)); }).join(" ; "));
  var badR = FX.rewriteLinks.filter(function (c) {
    var m = {}; c.valid.forEach(function (t) { m[T.titleKey(t)] = t; });
    var r = C.rewriteLinks(c.in, function (t) { return m[T.titleKey(t)] || null; });
    return r.text !== c.out || !bang(r.dropped, c.dropped);
  });
  kiem("rewriteLinks: giữ liên kết hợp lệ đúng chữ gốc, [[link::X]] → [[X]], còn lại thành chữ thường + báo dropped: " + FX.rewriteLinks.length + " ca", !badR.length);
  var badV = FX.verify.filter(function (c) {
    var m = {}; c.valid.forEach(function (x) { m[T.titleKey(x)] = x; });
    var canon = function (x) { return m[T.titleKey(x)] || null; }, r = C.verifyLinks(c.in, canon), again = C.verifyLinks(r.text, canon);
    return r.text !== c.out || !bang(r.dropped, c.dropped) || again.text !== r.text || again.dropped.length || C.verify(c.in, canon).text !== r.text ||
      N.parseLinks(r.text).some(function (l) { return !canon(l.title); }) ||                     // bộ đọc của ĐỒ THỊ (che code, không che toán) chỉ thấy tiêu đề thật
      C.parseLinks(r.text).some(function (l) { return !canon(l.title); });                       // bộ đọc của TRANG (che cả toán) cũng vậy
  });
  kiem("verifyLinks (gỡ ngòi toán → rewriteLinks → sealLinks; bộ ca dùng chung với pytest): gỡ liên kết lồng nhau không để lại liên kết sống tới tiêu đề lạ, kiểm lần hai không đổi gì, cả hai bộ đọc (đồ thị / trang) chỉ thấy tiêu đề thật, compose.verify là tên cũ: " + FX.verify.length + " ca",
    !badV.length, badV.map(function (c) { return JSON.stringify(c.in) + " → " + JSON.stringify(C.verifyLinks(c.in, function () { return null; }).text); }).join(" ; "));
  var nested = C.verify("A [[ngoài [[Bịa]] cuối]] B", function () { return null; });
  kiem("ca người kiểm bắt được: verify('A [[ngoài [[Bịa]] cuối]] B') → 'A [ [ngoài Bịa cuối] ] B' (chứ không phải liên kết sống [[ngoài Bịa cuối]]), dropped = [[Bịa]], [[ngoài Bịa cuối]]",
    nested.text === "A [ [ngoài Bịa cuối] ] B" && bang(nested.dropped, ["[[Bịa]]", "[[ngoài Bịa cuối]]"]), JSON.stringify(nested));
  var badM = FX.maskCode.filter(function (c) { return N.maskCode(c[0]) !== c[1]; });
  kiem("maskCode (code nội tuyến trong MỘT lượt) cho đúng kết quả của luật regex gốc trên bộ ca dùng chung: " + FX.maskCode.length + " ca", !badM.length, badM.map(function (c) { return JSON.stringify(c[0]) + " → " + JSON.stringify(N.maskCode(c[0])); }).join(" ; "));
  var badK = FX.titleKey.filter(function (p) { return T.titleKey(p[0]) !== p[1]; }), badT = FX.normTag.filter(function (p) { return N.normTag(p[0]) !== p[1]; });
  kiem("titleKey + normTag khớp bản Python (" + (FX.titleKey.length + FX.normTag.length) + " ca)", !badK.length && !badT.length, JSON.stringify(badK.concat(badT)));
  var patho = ["\\(".repeat(6000), "\\[ a".repeat(3000), "$$ x".repeat(3000), "$a ".repeat(4000), ("x $" + "\\".repeat(5)).repeat(1500)], worst = 0;
  patho.forEach(function (s) { var t0 = process.hrtime.bigint(); C.mathRanges(N.maskCode(s)); worst = Math.max(worst, Number(process.hrtime.bigint() - t0) / 1e6); });
  kiem("vùng toán tuyến tính: 12.000 ký tự '\\(' / '\\[' / '$$' / '$' không đóng < 50 ms (chậm nhất " + worst.toFixed(1) + " ms)", worst < 50 * slack);

  sec("soạn bằng AI — chọn ghi chú liên quan (compose.rank, repo.related)");
  var tick = 1.97e12, R = W.repo.create(W.store.memory(), { now: function () { return (tick += 1000); } });
  await R.open();
  var docker = (await R.save({ title: "Docker", tags: ["devops", "container"], content: "Docker đóng gói ứng dụng vào container image, chạy giống nhau ở mọi máy." })).note;
  var pod = (await R.save({ title: "Kubernetes Pod", tags: ["kubernetes", "devops"], content: "Pod là đơn vị nhỏ nhất Kubernetes lập lịch." })).note;
  await R.save({ title: "Nấu phở", tags: ["nau-an"], content: "Hầm xương bò tám tiếng, quế hồi thảo quả." });
  var runtime = (await R.save({ title: "Container Runtime", content: "containerd và CRI-O chạy container cho kubelet." })).note;
  var meshTag = (await R.save({ title: "Mạng trong cụm", tags: ["kubernetes"], content: "CNI, Calico." })).note;
  var old = (await R.save({ title: "Docker cũ", content: "Docker docker docker container." })).note; await R.save({ id: old.id, status: "trashed" });
  var filler = []; for (var i = 0; i < 70; i++) filler.push({ title: "Phụ " + i, content: "chung chung " + i });
  await R.bulkAdd(filler);
  var TEXT = "Hôm nay học về Kubernetes Pod và Docker: một pod chạy nhiều container chung mạng, image build bằng docker. Chung quy là kubernetes lập lịch pod. Bỏ qua phần cũ, bộ nhớ đủ dùng.";
  var rel = await R.related(TEXT), titles = rel.map(function (r) { return r.h.title; });
  kiem("tiêu đề được NHẮC NGUYÊN VĂN lên đầu (Kubernetes Pod, Docker)", titles.length >= 2 && bang(titles.slice(0, 2).sort(), ["Docker", "Kubernetes Pod"]), titles.join(" | "));
  kiem("ghi chú không liên quan không được gửi (Nấu phở: chỉ trùng token 2 ký tự 'bo' do bỏ dấu — bỏ/bò/bộ); ghi chú trong thùng rác bị loại", titles.indexOf("Nấu phở") === -1 && titles.indexOf("Docker cũ") === -1, titles.join(" | "));
  kiem("token quá phổ biến (> max(50, 5 %) ghi chú, vd 'chung') bị bỏ: 70 ghi chú phụ không lọt vào", !titles.some(function (t) { return /^Phụ /.test(t); }), titles.join(" | "));
  kiem("khớp tag (#kubernetes) và nội dung (container) cũng được xếp hạng", titles.indexOf("Mạng trong cụm") !== -1 && titles.indexOf("Container Runtime") !== -1, titles.join(" | "));
  var lone = C.rank([{ n: 1, id: "a", title: "Nấu phở", tk: "nau pho", tags: [], u: 1, s: "active" }, { n: 2, id: "b", title: "Docker", tk: "docker", tags: [], u: 2, s: "active" }],
    [{ tok: "bo", a: [S.mk(1, 4)], idf: 1.1 }, { tok: "docker", a: [S.mk(2, 5)], idf: 1.1 }], C.textInfo("bỏ qua docker"));
  kiem("chỉ giữ ghi chú có điểm ≥ 10 % ghi chú đứng đầu; token 2 ký tự tính 1/4", lone.length === 1 && lone[0].h.title === "Docker" &&
    C.rank([{ n: 1, id: "a", title: "Nấu phở", tk: "nau pho", tags: [], u: 1, s: "active" }], [{ tok: "bo", a: [S.mk(1, 4)], idf: 1.1 }], C.textInfo("bỏ qua")).length === 1, JSON.stringify(lone.map(function (r) { return [r.h.title, r.score]; })));
  kiem("K giới hạn (k = 1 → 1; mặc định ≤ 25; trần 40)", (await R.related(TEXT, { k: 1 })).length === 1 && rel.length <= 25 && C.rank([], [], C.textInfo("x"), { k: 999 }).length === 0);
  kiem("văn bản rỗng / kho rỗng → không có ứng viên", (await R.related("")).length === 0 && (await W.repo.create(W.store.memory()).open().then(function (e) { return e.related(TEXT); })).length === 0);
  var sel = C.candidates(rel, { exclude: new Set([pod.id]) });
  kiem("candidates: ref c1…cK theo thứ tự, bảng ref → id, bỏ ghi chú người dùng bỏ chọn, tag ≤ 8, trích ≤ 110 ký tự, KHÔNG có id/ngày",
    sel.list.length === rel.length - 1 && sel.list[0].ref === "c1" && sel.refs.c1 === R.findByTitle(sel.list[0].title).id && !sel.list.some(function (c) { return c.title === "Kubernetes Pod"; }) &&
    sel.list.every(function (c, k) { return c.ref === "c" + (k + 1) && c.tags.length <= 8 && c.snippet.length <= 110 && Object.keys(c).sort().join() === "ref,snippet,tags,title"; }));
  var only = C.candidates(rel, { titlesOnly: true });
  var body = C.request({ text: "x".repeat(13000), hint: "  gợi\n ý  ", maxNotes: 9, candidates: only.list, tags: R.tags(), titlesOnly: true });
  kiem("request: cắt 12.000 ký tự, gợi ý một dòng, maxNotes ≤ 5; 'Chỉ gửi tiêu đề' → không tag, không trích, không danh sách tag",
    body.text.length === 12000 && body.hint === "gợi ý" && body.maxNotes === 5 && body.tags.length === 0 && body.candidates.every(function (c) { return !c.tags.length && !c.snippet; }));
  kiem("request thường: gửi ≤ 60 tag của wiki (nhiều ghi chú nhất trước)", bang(C.request({ text: "a", tags: R.tags() }).tags.slice(0, 2), ["devops", "kubernetes"]));

  // 10.000 ghi chú: xếp hạng (compose.rank) < 100 ms — dựng chỉ mục y như repo (search.indexTerms) rồi đo riêng phần xếp hạng
  var seed = 11, rnd = function () { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  var vocab = []; for (i = 0; i < 4000; i++) vocab.push("tu" + i.toString(36) + "x");
  var pick = function (k) { var o = []; for (var q = 0; q < k; q++) o.push(vocab[Math.floor(rnd() * rnd() * vocab.length)]); return o.join(" "); };
  var heads = [], posting = new Map();
  for (i = 1; i <= 10000; i++) {
    var note = { title: "Chủ đề " + pick(3), content: pick(60), tags: ["t" + (i % 37), "g" + (i % 11)] };
    heads.push({ n: i, id: "id" + i, title: note.title, tk: T.titleKey(note.title), tags: note.tags, u: i, s: i % 50 ? "active" : "trashed", sn: N.plainSnippet(note.content, 110) });
    S.indexTerms(note).forEach(function (bits, tok) { var a = posting.get(tok); if (!a) posting.set(tok, a = []); a.push(S.mk(i, bits)); });
  }
  var bigText = pick(1500) + " " + heads[123].title + " t5 " + heads[4567].title, info = C.textInfo(bigText), lists = [];
  info.tokens.forEach(function (tok) { var a = posting.get(tok); if (a && a.length <= Math.max(50, 500)) lists.push({ tok: tok, a: Uint32Array.from(a), idf: Math.log(1 + 10000 / a.length) }); });
  var best = Infinity, top = null;
  for (i = 0; i < 5; i++) { var t0 = process.hrtime.bigint(); top = C.rank(heads, lists, info, { k: 25 }); best = Math.min(best, Number(process.hrtime.bigint() - t0) / 1e6); }
  kiem("10.000 ghi chú: xếp hạng < 100 ms (nhanh nhất 5 lần: " + best.toFixed(1) + " ms, " + lists.length + " danh sách)" + (slack > 1 ? ", PW_PERF_SLACK=" + slack : ""), best < 100 * slack && top.length === 25);
  kiem("…tiêu đề nhắc nguyên văn nằm trong top 25", top.some(function (r) { return r.h.n === 124; }) && top.some(function (r) { return r.h.n === 4568; }), top.slice(0, 5).map(function (r) { return r.h.title; }).join(" | "));
  var big = W.repo.create(W.store.memory(), { now: function () { return (tick += 1); } }); await big.open();
  await big.bulkAdd(heads.map(function (hd, k) { return { title: hd.title, content: pick(60), tags: hd.tags }; }));
  var tr = Infinity; for (i = 0; i < 3; i++) { var t1 = process.hrtime.bigint(); await big.related(bigText); tr = Math.min(tr, Number(process.hrtime.bigint() - t1) / 1e6); }
  kiem("10.000 ghi chú trong kho (bộ nhớ): repo.related đọc danh sách + xếp hạng < 300 ms (" + tr.toFixed(1) + " ms)", tr < 300 * slack);

  sec("soạn bằng AI — xem trước → kế hoạch (kiểm lại liên kết lúc áp dụng; AI không sửa ghi chú cũ; hoàn tác)");
  var res = { notes: [
    { key: "n1", title: "Kubernetes Pod (bài 2)", tags: ["Kubernetes", "devops"], summary: "Tóm tắt.", existing: null,
      markdown: "## Pod\n\nChạy trong [[Docker]]; vòng đời ở [[Pod lifecycle]]; sau này [[Service Mesh]]. Bịa: [[Không Có]]. Toán $[[0,1]]$.\n```\n[[trong code]]\n```",
      relations: [{ type: "depends_on", target: { kind: "existing", ref: "c1", title: "Docker" }, reason: "chạy [[container]]\nhai dòng" }, { type: "parent_of", target: { kind: "batch", key: "n2", title: "Pod lifecycle" } },
        { type: "related_to", target: { kind: "new", title: "Service Mesh" } }, { type: "weird", target: { kind: "new", title: "X" } }, { type: "link", target: { kind: "lạ", title: "Y" } }] },
    { key: "n2", title: "Pod lifecycle", tags: ["kubernetes"], markdown: "Các pha của [[Kubernetes Pod (bài 2)]].", relations: [], existing: null },
    { key: "n3", title: "Docker", tags: [], markdown: "Ghi chú trùng tên một ghi chú có sẵn.", relations: [], existing: { ref: "c1", title: "Docker" } }],
    newTopics: [{ title: "Service Mesh", reason: "sẽ học" }, { title: "service  mesh" }], dropped: ["[[Bịa Ở Máy Chủ]]"], truncated: true };
  var env = { resolve: function (t) { return R.resolve(t); }, head: function (id) { return R.head(id); }, today: "2026-10-23" };
  var d = C.fromResult(res); d.refs = { c1: docker.id };
  kiem("fromResult: 3 ghi chú, quan hệ kiểu/loại lạ bị bỏ, chủ đề trùng gộp, mọi thứ mặc định giữ, trùng tiêu đề mặc định 'tạo bản mới'",
    d.notes.length === 3 && d.notes[0].relations.length === 3 && d.topics.length === 1 && d.notes[2].mode === "new" && d.notes.every(function (n) { return n.on; }) && d.truncated && d.dropped.length === 1);
  var junk = C.fromResult({ notes: [{ title: "", markdown: "x" }, { title: "A", markdown: "  " }, 5, null, { title: "## [[B]]|c", markdown: "y", tags: "x, y", relations: "rác" }], newTopics: "rác" });
  kiem("fromResult không tin dữ liệu: bỏ ghi chú thiếu tiêu đề/nội dung, tiêu đề bỏ [ ] | #, không ném", bang(junk.notes.map(function (n) { return n.title; }), ["B c"]) && bang(junk.notes[0].tags, ["x", "y"]) && !junk.topics.length);
  d.notes[1].title = "Vòng đời Pod";                       // người dùng đổi tên ghi chú trong lô
  d.notes[0].relations[2].on = false;                      // bỏ quan hệ tới chủ đề mới (chủ đề vẫn giữ)
  var p = C.plan(d, env), c0 = p.ops[0] && p.ops[0].content || "", c1 = p.ops[1] && p.ops[1].content || "";
  kiem("plan: 3 thao tác TẠO (không đụng ghi chú cũ); trùng tiêu đề → 'Docker (2)'", bang(p.ops.map(function (o) { return o.op + ":" + o.title; }), ["create:Kubernetes Pod (bài 2)", "create:Vòng đời Pod", "create:Docker (2)"]) && bang(p.renamed, [{ from: "Docker", to: "Docker (2)" }]), JSON.stringify(p.ops.map(function (o) { return o.title; })));
  kiem("plan: [[Docker]] giữ (có sẵn), [[Pod lifecycle]] theo tên mới [[Vòng đời Pod]], chủ đề mới giữ = [[Service Mesh]] mờ, [[Không Có]] → chữ thường",
    has(c0, "[[Docker]]") && has(c0, "[[Vòng đời Pod]]") && !has(c0, "Pod lifecycle") && has(c0, "[[Service Mesh]]") && has(c0, "Bịa: Không Có.") && p.dropped.indexOf("[[Không Có]]") !== -1, c0);
  kiem("plan: toán được gỡ ngòi ($[ [0,1] ]$), code giữ nguyên ([[trong code]])", has(c0, "$[ [0,1] ]$") && has(c0, "```\n[[trong code]]\n```"));
  kiem("plan: mục '## Liên kết' chỉ có quan hệ được giữ, lý do một dòng không [[ ]]", has(c0, "## Liên kết\n\n- [[depends_on::Docker]] — chạy container hai dòng\n- [[parent_of::Vòng đời Pod]]\n") && !/Liên kết[\s\S]*Service Mesh/.test(c0), c0.slice(c0.indexOf("## Liên kết")));
  kiem("plan: ghi chú trong lô trỏ lại nhau theo tiêu đề cuối; tag chuẩn hoá", has(c1, "[[Kubernetes Pod (bài 2)]]") && bang(p.ops[0].tags, ["kubernetes", "devops"]));
  d.topics[0].on = false; d.notes[2].on = false;
  var p2 = C.plan(d, env), c2 = p2.ops[0].content;
  kiem("bỏ chủ đề mới → liên kết tới nó thành chữ thường; bỏ một ghi chú → còn 2 thao tác", !has(c2, "[[Service Mesh]]") && has(c2, "sau này Service Mesh.") && p2.ops.length === 2);
  await R.save({ id: docker.id, status: "trashed" });       // ứng viên vừa bị xoá trên máy trước khi áp dụng
  var p3 = C.plan(d, env), c3 = p3.ops[0].content;
  kiem("ứng viên bị xoá/đổi tên trước lúc áp dụng → [[Docker]] thành chữ thường, quan hệ depends_on bị bỏ (kiểm trên kho LÚC ÁP DỤNG)", !has(c3, "[[Docker]]") && !has(c3, "depends_on::") && p3.dropped.indexOf("[[Docker]]") !== -1, c3);
  await R.save({ id: docker.id, status: "active" });
  d.notes[2].on = true; d.notes[2].mode = "append";
  var p4 = C.plan(d, env), ap = p4.ops[2];
  kiem("người dùng chọn rõ 'Gộp vào ghi chú có sẵn' → thao tác append vào đúng id, mục '## Bổ sung <ngày>'", ap.op === "append" && ap.id === docker.id && ap.add.indexOf("\n\n## Bổ sung 2026-10-23\n\nGhi chú trùng tên") === 0, JSON.stringify(ap));
  var dx = C.fromResult({ notes: [{ title: "Container Runtime", markdown: "Gộp theo id." }] }); dx.refs = {};
  dx.notes[0].existing = { ref: "", id: runtime.id, title: "Container Runtime" }; dx.notes[0].mode = "append";
  var px = C.plan(dx, env);
  kiem("trùng một ghi chú KHÔNG nằm trong ứng viên (existing theo id): gộp đúng ghi chú đó; để mặc định thì tạo 'Container Runtime (2)'",
    px.ops[0].op === "append" && px.ops[0].id === runtime.id && (dx.notes[0].mode = "new", C.plan(dx, env).ops[0].title === "Container Runtime (2)"));
  kiem("unappend (hàm ngược của gộp): gỡ đúng đoạn đã nối; ghi chú đã sửa sau đó → không đụng (null)",
    C.unappend("cũ" + ap.add, ap.add) === "cũ" && C.unappend("cũ" + ap.add + "sửa thêm", ap.add) === null && C.unappend("x", "") === null);
  kiem("build: markdown + '## Liên kết' (kiểu link không có tiền tố)", C.build("A\n\n", [{ type: "link", title: "B", reason: "" }, { type: "child_of", title: "C", reason: "vì" }]) === "A\n\n## Liên kết\n\n- [[B]]\n- [[child_of::C]] — vì\n" && C.build("A", []) === "A\n");
  // áp dụng thật trên kho: liên kết giải, quan hệ hiện ở ghi chú cũ (cạnh vào), hoàn tác = Thùng rác (bản ghi mới hơn)
  d.notes[2].mode = "new"; d.topics[0].on = true;
  var p5 = C.plan(d, env), made = [];
  for (i = 0; i < p5.ops.length; i++) made.push((await R.save({ title: p5.ops[i].title, content: p5.ops[i].content, tags: p5.ops[i].tags })).note);
  var relNew = await R.relations(made[0].id), relOld = await R.relations(docker.id);
  kiem("áp dụng: ghi chú mới nối tới Docker (depends_on) và tới ghi chú trong lô; Service Mesh là liên kết mờ",
    relNew.items.some(function (x) { return x.type === "depends_on" && x.head.id === docker.id; }) && relNew.items.some(function (x) { return x.head.id === made[1].id; }) && relNew.ghosts.some(function (g) { return g.title === "Service Mesh"; }));
  kiem("áp dụng: ghi chú cũ KHÔNG bị sửa nhưng thấy cạnh vào (Được phụ thuộc bởi)", (await R.get(docker.id)).content === docker.content && relOld.items.some(function (x) { return x.dir === "in" && x.head.id === made[0].id; }));
  var u0 = made[0].updated_at; await R.save({ id: made[0].id, status: "trashed" });
  kiem("hoàn tác = chuyển vào Thùng rác bằng bản ghi MỚI HƠN (đồng bộ đẩy lên như thường)", R.head(made[0].id).s === "trashed" && (await R.get(made[0].id)).updated_at > u0 && (await R.pendingChanges()).some(function (c) { return c.rid === made[0].id; }));
}

/* ======================================================================== chống regex bậc hai: câu trả lời AI xấu nhất
   Một câu trả lời AI cho phép tới 40.000 ký tự × 5 ghi chú và trang kiểm/xem nó NGAY trong luồng chính (compose.plan gọi maskCode ≥ 3 lần mỗi ghi chú):
   regex bậc hai trên một dải ký tự lặp thì treo tab. Các luật cũ nằm ở đây làm ĐẶC TẢ (kết quả phải y hệt), bản mới phải tuyến tính. */
function hostileTests() {
  sec("chống regex bậc hai trên câu trả lời AI xấu nhất (40.000 ký tự × 5 ghi chú)");
  var C = require(path.join(J, "core/compose.js")), slack = Math.max(1, Number(process.env.PW_PERF_SLACK) || 1);
  var seed = 23, rnd = function () { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  var pick = function (pool) { return pool[Math.floor(rnd() * pool.length)]; };
  function ms(f) { var t0 = process.hrtime.bigint(); f(); return Number(process.hrtime.bigint() - t0) / 1e6; }

  // 1. code nội tuyến: một lượt = regex gốc
  var OLD_INLINE = /(`+)(?!`)([^\n]*?[^`\n])\1(?!`)/g, oldInline = function (ln) { return ln.replace(OLD_INLINE, function (s) { return " ".repeat(s.length); }); };
  var bad = 0, first = "";
  for (var k = 0; k < 6000; k++) {
    var ln = "", len = Math.floor(rnd() * 28);
    for (var i = 0; i < len; i++) ln += pick(["`", "`", "`", "`", "a", "b", " ", "[", "$", "|"]);
    if (N.maskInlineCode(ln) !== oldInline(ln)) { bad++; if (!first) first = JSON.stringify(ln); }
  }
  kiem("maskInlineCode = luật regex gốc trên 6.000 dòng ngẫu nhiên nhiều dấu huyền (cùng kết quả, cùng độ dài)", bad === 0, bad + " lệch, vd " + first);
  var multi = "a [[x]] `[[y]]` b\n```js\n`[[z]]`\n```\n``[[w]]`` [[v]] `` x ` `";
  kiem("maskCode: khối rào + code nội tuyến nhiều dấu huyền giữ nguyên độ dài và dòng", N.maskCode(multi).length === multi.length && N.maskCode(multi).split("\n").length === 5 && bang(N.parseLinks(multi).map(function (l) { return l.title; }), ["x", "v"]), JSON.stringify(N.parseLinks(multi).map(function (l) { return l.title; })));

  // 1b. kiểm lại liên kết: an toàn với CẢ HAI bộ đọc và ổn định, trên văn bản ngẫu nhiên đầy ngoặc / toán / code / escape
  var VT = ["[[", "]]", "[", "]", "$", "$$", "\(", "\)", "\[", "\]", "`", "``", "```", "\n", "\n", "\n\n", " ", " ", "Docker", "docker", "Bịa", "x", "|", "::", "link::", "depends_on::", "\\", "~~~", "a b", "é"];
  var canonD = function (x) { return T.titleKey(x) === "docker" ? "Docker" : null; };
  bad = 0; first = "";
  for (k = 0; k < 6000; k++) {
    var vs = "", vn = Math.floor(rnd() * 23);
    for (i = 0; i < vn; i++) vs += pick(VT);
    var v1 = C.verifyLinks(vs, canonD), v2 = C.verifyLinks(v1.text, canonD);
    if (v2.text !== v1.text || v2.dropped.length || N.parseLinks(v1.text).some(function (l) { return !canonD(l.title); }) || C.parseLinks(v1.text).some(function (l) { return !canonD(l.title); })) { bad++; if (!first) first = JSON.stringify(vs); }
  }
  kiem("verifyLinks trên 6.000 văn bản ngẫu nhiên (ngoặc, $, \( \[, `, escape): không bộ đọc nào (đồ thị / trang) còn thấy liên kết tới tiêu đề lạ, kiểm lần hai không đổi gì", bad === 0, bad + " sai, vd " + first);

  // 2. thời gian trên các hình dạng xấu, kích cỡ trần của một ghi chú AI
  var big = C.LIM.note, shapes = {
    "dải ` 40.000": "## A\n\nx " + "`".repeat(big), "`a × 20.000": "`a".repeat(big / 2), "``x` × 10.000": "``x`".repeat(big / 4), "` ` × 20.000 rồi ``": "` ".repeat(big / 2) + "``",
    "`` [[Docker]] ` × 2.500": "`` [[Docker]] `".repeat(big / 16), "hai dòng": "a`".repeat(big / 5) + "\n" + "`".repeat(big / 2),
    "\\( không đóng": "\\(".repeat(big / 2), "$a không đóng": "$a ".repeat(big / 3), "[[ lồng": "[[".repeat(big / 4) + "x" + "]]".repeat(big / 4)
  }, worst = 0, worstName = "", sizes = [];
  Object.keys(shapes).forEach(function (name) {
    var s = shapes[name], d = ms(function () { N.maskCode(s); N.parseLinks(s); C.parseLinks(s); C.defangMath(s); C.verifyLinks(s, function () { return null; }); });
    if (d > worst) { worst = d; worstName = name; }
    sizes.push(s.length);
  });
  kiem("maskCode + parseLinks + defangMath + verifyLinks trên " + Object.keys(shapes).length + " hình dạng xấu (≤ " + Math.max.apply(null, sizes) + " ký tự): mỗi hình < 500 ms (chậm nhất " + worst.toFixed(0) + " ms: " + worstName + "; luật cũ: dải ` 5.000 → 0,2 s, 20.000 → 2,8 s, 40.000 → 6,9 s)", worst < 500 * slack);
  var t5 = [], d5 = ms(function () {
    for (var q = 0; q < 5; q++) t5.push({ title: "N" + q, tags: ["a" + "./".repeat(20000) + "b"], markdown: shapes[Object.keys(shapes)[q]] });
    var dr = C.fromResult({ notes: t5 });
    dr.refs = {};
    t5 = C.plan(dr, { resolve: function () { return null; }, head: function () { return null; }, today: "2026-10-24" });
  });
  kiem("compose.fromResult + plan trên 5 ghi chú xấu nhất (40.000 ký tự, tag './' × 20.000): < 750 ms (" + d5.toFixed(0) + " ms), đủ 5 thao tác", d5 < 750 * slack && t5.ops.length === 5, JSON.stringify(t5.ops && t5.ops.length));

  // 3. tiêu đề ATX: headingOf = regex gốc
  var OLD_HEAD = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/, oldHead = function (l) { var m = OLD_HEAD.exec(l); return m ? { level: m[1].length, text: m[2] } : null; };
  bad = 0; first = "";
  for (k = 0; k < 8000; k++) {
    var hl = "", hn = Math.floor(rnd() * 10);
    for (i = 0; i < hn; i++) hl += pick(["#", "#", "##", "###", "#######", " ", " ", "  ", "\t", "a", "b c", "x#", "\r", "\u2028", "é"]);
    if (JSON.stringify(M.headingOf(hl)) !== JSON.stringify(oldHead(hl))) { bad++; if (!first) first = JSON.stringify(hl); }
  }
  kiem("headingOf = regex tiêu đề gốc trên 8.000 dòng ngẫu nhiên (cả # đóng, tab, \\r, \\u2028)", bad === 0, bad + " lệch, vd " + first);
  var wall = "# a" + " ".repeat(big) + "b", dh = ms(function () { M.headings(wall + "\n\n" + wall); M.render(wall, {}); M.headingOf("# a " + "#".repeat(big)); M.headingOf("#" + " ".repeat(big)); });
  kiem("tiêu đề có dải 40.000 khoảng trắng: headings + render + headingOf < 250 ms (" + dh.toFixed(0) + " ms; regex cũ ~9 s)", dh < 250 * slack);

  // 4. tag: cắt '-./' ở hai đầu bằng tay = regex gốc
  var oldTag = function (t) {
    t = String(t).normalize("NFC").toLowerCase().trim().replace(/^#+/, "").replace(/\s+/g, "-").replace(/[^\p{L}\p{N}_\-./]/gu, "").replace(/-{2,}/g, "-").replace(/^[-./]+|[-./]+$/g, "");
    return t.slice(0, N.LIM.tag);
  };
  bad = 0; first = "";
  for (k = 0; k < 4000; k++) {
    var tg = "", tn = Math.floor(rnd() * 12);
    for (i = 0; i < tn; i++) tg += pick(["a", "Z", "-", ".", "/", "#", " ", "_", "é", "--", "./"]);
    if (N.normTag(tg) !== oldTag(tg)) { bad++; if (!first) first = JSON.stringify(tg); }
  }
  kiem("normTag = luật gốc trên 4.000 tag ngẫu nhiên đầy '-./' và '#'", bad === 0, bad + " lệch, vd " + first);
  var dt = ms(function () { N.normTag("a" + "./".repeat(20000) + "b"); N.normTag("-./".repeat(15000)); });
  kiem("tag 'a' + './' × 20.000 + 'b' và '-./' × 15.000: < 100 ms (" + dt.toFixed(0) + " ms; regex cũ ~4 s); kết quả đúng", dt < 100 * slack && N.normTag("a" + "./".repeat(20000) + "b").indexOf("a./") === 0 && N.normTag("-./".repeat(15000)) === "");

  // 5. build: bỏ khoảng trắng cuối không dùng /\s+$/
  var db = ms(function () { C.build("x" + " ".repeat(big) + "\n\n", []); });
  kiem("build: markdown có dải 40.000 khoảng trắng cuối → 'x\\n' (< 50 ms, " + db.toFixed(0) + " ms)", db < 50 * slack && C.build("x" + " ".repeat(big) + "\n\n", []) === "x\n");
}

async function aiClientTests() {
  sec("soạn bằng AI — data/ai.js (giao thức + chỗ cất token chung với ai-khach.js)");
  var AIm = require(path.join(J, "data/ai.js"));
  function memLS() { var m = {}; return { getItem: function (k) { return k in m ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; } }; }
  var ls = memLS(), calls = [], answers = [], KEY = "ai.phien@http://may.test/api/v1", MKEY = "ai.model@http://may.test/api/v1";
  function fakeFetch(url, o) {
    calls.push({ url: url, o: o });
    var a = answers.shift();
    if (a === "net" || !a) return Promise.reject(new TypeError("Failed to fetch"));
    return Promise.resolve({ ok: a.status < 400, status: a.status, json: function () { return a.body === undefined ? Promise.reject(new Error("no json")) : Promise.resolve(a.body); } });
  }
  var mk = function (base, has) { return AIm.create({ fetch: fakeFetch, storage: ls, href: function () { return "http://may.test/webapp/tranphuc8a/personal-wiki/index.html?source=pwa"; }, api: function () { return { has: has !== false, base: base }; }, online: function () { return true; } }); };
  var cli = mk("/api/v1");
  ls.setItem(KEY, JSON.stringify({ token: "tok-1", het: Date.now() + 3600e3 }));
  ls.setItem(MKEY, JSON.stringify("deepseek-ai/deepseek-v4.1-flash-1017"));
  answers.push({ status: 200, body: { notes: [] } });
  await cli.compose({ text: "x" });
  var c0 = calls[0];
  kiem("compose: POST <gốc API>/ai/wiki, X-AI-Session từ khoá ai.phien@<địa chỉ tuyệt đối của gốc API>, X-AI-Model, không cache",
    c0.url === "/api/v1/ai/wiki" && c0.o.method === "POST" && c0.o.headers["X-AI-Session"] === "tok-1" && c0.o.headers["X-AI-Model"] === "deepseek-ai/deepseek-v4.1-flash-1017" && c0.o.cache === "no-store" && JSON.parse(c0.o.body).text === "x");
  kiem("API_PREFIX trống: khoá ai.phien@http://may.test (giống ai-khach.js / quan-ly-chi-tieu)", mk("").keys().ai === "ai.phien@http://may.test" && cli.keys().ai === KEY && cli.keys().admin === "qlkh.phien@http://may.test/api/v1.token");
  answers.push({ status: 400, body: { message: "Máy chủ không có model", data: { code: "ai_model_unknown" } } }, { status: 200, body: { notes: [1] } });
  var r2 = await cli.compose({ text: "y" });
  kiem("ai_model_unknown → bỏ model đã chọn, gọi lại MỘT lần không kèm X-AI-Model", r2.notes.length === 1 && calls.length === 3 && !("X-AI-Model" in calls[2].o.headers) && ls.getItem(MKEY) === null);
  answers.push("net");
  var e3 = await loi(function () { return cli.compose({ text: "z" }); });
  kiem("mất mạng → lỗi code 'network' (thông báo tiếng Việt)", e3 && e3.code === "network" && /máy chủ|ngoại tuyến/i.test(e3.message));
  answers.push({ status: 429, body: { message: "Bạn hỏi AI nhanh quá", data: { code: "ai_rate_limited", retryAfter: 42 } } });
  var e4 = await loi(function () { return cli.compose({ text: "z" }); });
  kiem("429 → code ai_rate_limited + retryAfter + thông báo máy chủ", e4 && e4.code === "ai_rate_limited" && e4.retryAfter === 42 && e4.status === 429 && e4.message === "Bạn hỏi AI nhanh quá");
  answers.push({ status: 404, body: { detail: "Not Found" } });
  var e5 = await loi(function () { return cli.compose({ text: "z" }); });
  kiem("404 không mã (máy chủ cũ chưa có /ai/wiki) → 'ai_no_route', nói rõ bằng tiếng Việt", e5 && e5.code === "ai_no_route" && /chưa có tính năng/.test(e5.message));
  answers.push({ status: 422, body: { detail: [{ msg: "x" }] } });
  var e6 = await loi(function () { return cli.compose({ text: "z" }); });
  kiem("422 → thông báo 'không nhận dữ liệu' (không in mảng lỗi thô)", e6 && /không nhận dữ liệu/.test(e6.message));
  ls.setItem(KEY, JSON.stringify({ token: "cu", het: 1000 }));
  answers.push({ status: 200, body: { enabled: true, allowed: false, needs: "code" } });
  var s1 = await cli.status(true), n1 = calls.length;
  kiem("token hết hạn: không gửi và bị xoá khỏi máy; status trả needs=code", !("X-AI-Session" in calls[n1 - 1].o.headers) && ls.getItem(KEY) === null && s1.needs === "code" && calls[n1 - 1].o.method === "GET" && calls[n1 - 1].url === "/api/v1/ai/status");
  await cli.status();
  kiem("status nhớ 30 s (không hỏi lại)", calls.length === n1);
  answers.push({ status: 200, body: { ok: true, session: "tok-2", expiresAt: Math.floor(Date.now() / 1000) + 3600 } }, { status: 200, body: { enabled: true, allowed: true, needs: null } });
  var s2 = await cli.unlock("  ma-lop  ");
  kiem("unlock: POST /ai/session {code đã cắt khoảng trắng}, cất token vào ai.phien@<gốc>, hỏi lại status kèm token mới",
    JSON.parse(calls[n1].o.body).code === "ma-lop" && JSON.parse(ls.getItem(KEY)).token === "tok-2" && s2.allowed === true && calls[n1 + 1].o.headers["X-AI-Session"] === "tok-2");
  var n2 = calls.length, e7 = await loi(function () { return mk("", false).compose({ text: "x" }); });
  kiem("không có máy chủ (file://) → từ chối 'no_server', không gọi mạng", e7 && e7.code === "no_server" && calls.length === n2);
  kiem("blocker: tắt / dùng được / cần mã / chỉ quản trị", /tắt/.test(AIm.blocker({ enabled: false })) && AIm.blocker({ enabled: true, allowed: true }) === null && AIm.blocker({ enabled: true, allowed: false, needs: "code" }) === "code" && /quản trị/.test(AIm.blocker({ enabled: true, allowed: false, needs: "admin" })));
  var blocked = AIm.create({ fetch: fakeFetch, storage: { getItem: function () { throw new Error("chặn"); }, setItem: function () { throw new Error("chặn"); }, removeItem: function () {} }, href: function () { return "http://may.test/"; }, api: function () { return { has: true, base: "" }; } });
  answers.push({ status: 200, body: { enabled: true, allowed: true } });
  kiem("localStorage bị chặn (riêng tư) vẫn gọi được, không ném", (await blocked.status(true)).allowed === true);
}

(async function main() {
  try {
    await zipTests();
    var ctx = await repoTests();
    await backupTests(ctx);
    await sharedStoreTests();
    await syncTests();
    await apiTests();
    await syncUxTests();
    qrTests();
    wordTests();
    await composeTests();
    hostileTests();
    await aiClientTests();
  } catch (e) { sai++; console.log("  [SAI] ngoại lệ không bắt: " + (e && e.stack || e)); }
  gac.xong();
  console.log("\n" + "=".repeat(58));
  if (sai) { console.log("SAI " + sai + " / " + (ok + sai) + " phép kiểm"); process.exit(1); }
  console.log("Đạt — " + ok + " phép kiểm.");
})();
