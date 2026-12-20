# Bàn giao nhanh — Quản lý chi tiêu, đợt 2026-12-20 (rà lỗi + skin + báo cáo thông minh + nhập hàng loạt)

Tiếp nối `tasks/2610/261004/quan-ly-chi-tieu/ban-giao.md` (đợt 06–17/10). Nhánh `lab/261220-chi-tieu` (tạo từ `lab/261010_2`), **chưa commit**.
Chủ dự án đã cho **nâng trần dung lượng**: 360 KB → **520 KB** (hiện JS 408 KB + CSS 49 KB, `selftest/static_checks.py`).

## Đã làm

### 1. Lỗi đã sửa (đều có phép kiểm hồi quy)
| Vùng | Lỗi | Sửa |
| --- | --- | --- |
| `store.js` | Ổ đầy: `saveConn` vẫn ghi revision mới dù sổ chưa ghi được → mở lại là "sổ cũ + revision mới", lần lưu sau **đè mất dữ liệu máy khác** | `saveConn` chỉ ghi khi `saveDoc` thành công |
| `model.js` | Bản ghi mặc định của sổ mới (số dư đầu kỳ, "Tôi", danh mục) mang mốc *bây giờ* → thắng "mới hơn thắng" khi gộp, làm mất số dư đã sửa | `emptyDoc()` đóng dấu `EPOCH` (1970) |
| `store.js`, `dialogs.js` | Hoàn tác "thay cả sổ" / nhập CSV là **ảnh chụp** → không bia mộ, máy khác làm sống lại; khoá hoàn tác không hết hạn | `model.revert(cur, before, after)` = hàm ngược tạo bản ghi mới hơn + bia mộ; khoá hoàn tác bị xoá ở lần `mutate` kế tiếp |
| `model.js`, `ledger.js` | Định kỳ: hai máy cùng xác nhận → 2 giao dịch; `lastDoneOn` lùi sau gộp → đòi ghi lại | id tất định `t_<rule>_<ngày>` (`recurringTxId`) + `dueRecurring` bỏ qua lần đã có giao dịch |
| `csv.js` | Hai tên bỏ dấu trùng ("Hà"/"Ha") ghi đè phần chia → mất nợ; `loai=constructor` nổ | cộng dồn; bảng tra `Object.create(null)` / `hasOwnProperty` |
| `parser.js`, `money.js` | `50.000đ`, `1tr2`, `2tr5`, `2 triệu rưỡi`, `2k5` không đọc được; `tháng 12/2026` thành 12.000; SĐT `0912…` thành tiền; "nhận hàng"/"lái xe"/"hoàn thành" thành thu; `1.2.3` thành 123.000; `compact(999950)` = "1000k" | xem `NUM`, `CURRENCY`, `isIncome`, `readNumber`, `compact` |
| `ui.js` | Toast nằm **dưới** hộp thoại (điện thoại: không bấm được "Hoàn tác"); thả chuột ra nền sau khi kéo chọn chữ làm mất form; các hộp chồng nhau trùng `id="dlg-t"` | toast vào hộp trên cùng; chỉ đóng khi `mousedown` cũng ở nền; id riêng; `opt.dirty()` hỏi trước khi bỏ |
| `dialogs.js`, `views.js` | Giao dịch có danh mục đã ẩn không lưu được; sửa danh mục reset biểu tượng về 💵; toast hứa nút "Xoá dữ liệu mẫu" không tồn tại; nhãn "Chủ đề" bọc nút → bấm chữ đổi giao diện; `#tx-date` không nhãn; hàng số Báo cáo tràn ở 360 px | sửa từng chỗ |
| Backend | Người tên "Minh" bị hiểu là "tôi"; đầu ra AI lệch khuôn → **500** sau khi đã tốn lượt; NaN trong `data` làm hỏng workspace | tên đã biết thắng đại từ; `ask` bắt mọi lỗi `parse` → 502; `allow_nan=False` |

### 2. Giao diện (skin) — `assets/theme.js` + `assets/themes.css`
- **23 skin** (22 + mặc định) × sáng/tối: Material, Ant Design, Blueprint, **Liquid Glass** (độ trong suốt 0–85 % + độ nhoè 0–40 px), Developer, Thiên nhiên, Đại dương, Hoàng hôn, Hoa anh đào, Giấy, Đen tuyệt đối (chỉ tối), Tương phản cao, GitHub, Dracula, Nord, Solarized, Gruvbox, Tokyo Night, Catppuccin, Rosé Pine, One Dark, Monokai (chỉ tối). Thêm: màu nhấn tự chọn, mật độ Thoáng/Gọn.
- Cài đặt → "Giao diện": lưới có **ảnh xem trước thật** (mỗi ô mang `data-skin` nên lấy token của chính skin). Cài đặt nằm trong `doc.settings` (`skin, glass, blur, accent, density`) nên **đồng bộ giữa các máy**; bản nhớ nhỏ `localStorage["qlct.look"]` giúp áp skin trước khi vẽ (không nháy).
- Quy ước: `kieu.css` **không viết màu cứng** — chỉ dùng token (`--bg --surface … --card-bd --bf --radius-btn`…). Thêm skin = 1 dòng trong `SKINS` + 2 khối token trong `themes.css`; `kiem.js` kiểm hai nơi khớp nhau, `static_checks.skins()` kiểm tương phản AA (kể cả kính trong suốt nhất, từng mảng màu nền).
- Màu chữ các skin đã được chỉnh vừa đủ đạt 4,5:1 (script một lần, xem diff `themes.css`).

### 3. Báo cáo thông minh — `assets/insights.js` (thuần, không mạng)
`QL.insights.analyze(doc, per, today)`: so với **trung bình 3 kỳ trước**, dự báo cuối kỳ, danh mục tăng/giảm mạnh, khoản lớn bất thường (≥ 3× median danh mục), ngày chi vọt, ngân sách sắp chạm (+ chi tối đa/ngày), khoản lặp hằng tháng chưa có quy tắc (nút **＋ Định kỳ** mở sẵn biểu mẫu), chuỗi ngày không chi, **điểm sức khoẻ 0–100** (tiết kiệm 40 + ngân sách 30 + ổn định 30, mỗi phần có lời giải thích; thiếu dữ liệu thì bỏ phần đó). Tổng quan có bản 3 dòng; Báo cáo có cột "So thường lệ", bấm danh mục → sang Giao dịch đã lọc.
- **AI viết nhận xét** (tuỳ chọn): `POST /ai/spending/report` — client gửi `figures` (tên + số của kỳ, ≤ 12 KB, không id/số dư/toàn bộ giao dịch); trả `{headline, summary, insights[], actions[], answer}`, hiển thị **chỉ dạng chữ** (`esc`). Có ô hỏi tự do về kỳ đang xem. Không cache.

### 4. Nhập hàng loạt — `assets/batch.js` (thay hộp "Nhập từ văn bản")
Văn bản dài (tối đa 200.000 ký tự) được cắt (`parser.chunkText`: ≤ 4.000 ký tự, ≤ 30 dòng/phần) **và/hoặc ảnh** (thả, dán Ctrl+V, chọn; ≤ 20 ảnh, thu nhỏ JPEG ≤ 1.800 px trên máy) → gọi `/ai/spending` **lần lượt**: kết quả hiện dần theo nguồn, **Dừng / Đọc tiếp / Thử lại phần lỗi**, tự chờ khi 429. Xem trước: bỏ chọn, đổi danh mục từng dòng, đặt tài khoản cho cả lô, đánh dấu **trùng sổ** và **trùng trong lô** (`markBatchDuplicates`), người mới ở nhiều phần chỉ là một (`fromAi(..., carry)`). Đóng hộp khi còn kết quả AI chưa nhập → hỏi lại. Backend nhận `images:[{mime,data}]` (≤ 4 ảnh, JPEG/PNG/WebP, ≤ 3 MB gộp, kiểm trước khi tốn lượt), tính `spending_scan`, hiểu tin nhắn biến động số dư ngân hàng (`-150,000VND` = chi).

## Kiểm (tất cả xanh)
```bash
node backend/fastapi/webapp/tranphuc8a/quan-ly-chi-tieu/kiem.js            # 590 phép (trước: 520)
cd backend/fastapi && .venv-ubuntu/bin/python -m pytest -q                 # 2492 đạt, gồm 17 test mới
backend/fastapi/.venv-ubuntu/bin/python quan-ly-chi-tieu/selftest/run.py   # tĩnh + node + pytest + API + Chrome: 283 đạt, 0 sai, 1 bỏ qua (Mongo thật)
```
`selftest/nang_cap.py` mới (skin × 44 bản, báo cáo thông minh, AI giả, nhập lô + ảnh PNG thật, lỗi UI). `run.py` nay chọn `sys.executable` ngoài Windows. Selftest dùng `.venv-ubuntu` (Linux); `.venv` là của Windows.

## Cạm bẫy / lưu ý
- Máy này **không có Edge**, selftest chạy trên Chrome; chưa thử Safari/Firefox/iOS thật. Liquid Glass cần `backdrop-filter` (Safari cần tiền tố `-webkit-`, đã có); máy yếu: kéo độ nhoè về 0.
- `emptyDoc()` không còn nhận `now` mặc định bằng giờ hiện tại — sổ cũ trên đĩa vẫn giữ mốc cũ của nó (không ảnh hưởng).
- `model.revert` giả định thao tác chỉ đổi qua `upsert/remove` các bộ `COLLECTIONS` + `settings`.
- Giới hạn tốc độ AI theo IP là 12 lượt/phút/IP (trong tiến trình): lô lớn sẽ tự chờ vài giây giữa các đợt — đừng nâng cho khách ẩn danh. Header `X-Forwarded-For` vẫn tin vô điều kiện (`admin_auth.client_address`) — chưa sửa, ngoài phạm vi.
- Nhận xét AI/nhập ảnh **chưa thử với Gemini thật** (cần chủ dự án đồng ý, tốn quota): chất lượng đọc hoá đơn / ảnh chụp app ngân hàng tiếng Việt chưa đo. Chỉ có test với model giả.

## Còn nợ / gợi ý tiếp
1. Thử Gemini thật: 10 ảnh hoá đơn + 10 ảnh sao kê, đo tỷ lệ đúng số tiền/ngày; chỉnh `IMAGE_TASK`.
2. Backend còn trong danh sách rà (chưa sửa): không giới hạn tốc độ/kích thước thân yêu cầu cho `/spending/*`; `X-Forwarded-For` giả được; lỗi 500 trả `str(exc)`; kho JSON ghi cả tệp mỗi PUT; phong bì lỗi của `/spending` không có `data.code`.
3. Ý tưởng: ngân sách theo tuần/tháng tự đề xuất từ "mức thường"; OCR tại máy (không gửi ảnh) khi có WebGPU; xuất báo cáo PDF đẹp theo skin; skin tự đổi theo giờ.
