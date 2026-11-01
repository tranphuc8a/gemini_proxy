# CodeSpace — Online Code Editor

Ứng dụng SPA React + TypeScript dùng Vite, Tailwind CSS v4 và CodeMirror 6.

## Chạy ứng dụng

```bash
npm install
npm run dev
```

Mở URL Vite hiển thị trong terminal. Tạo bản production bằng `npm run build`.

## Cấu trúc

```text
online-code-editor/
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig.json
└── src/
    ├── App.tsx
    ├── editor/
    │   └── useLanguageExtension.ts # Tải động parser theo phần mở rộng
    ├── workspace/
    │   └── useWorkspace.ts         # State file/tab và lưu workspace cục bộ
    ├── index.css
    └── main.tsx
```

Workspace được giữ trong React state khi chỉnh sửa. Nút **Lưu** ghi danh sách file,
tab mở và file đang chọn vào `localStorage` (`codespace.workspace.v1`); lần mở
tiếp theo sẽ khôi phục dữ liệu đã lưu. Có thể tạo file với đuôi `.cpp`, `.java`,
`.js`, `.jsx`, `.ts`, `.tsx`, `.json` hoặc `.py`; các đuôi khác mở dưới dạng text.

## Toolbar editor

- **Theme** chuyển giữa One Dark và theme sáng.
- **Tìm** mở Search & Replace của CodeMirror; `Ctrl+F` / `Cmd+F` mở cùng bảng tìm.
- **Format** pretty-print JSON hợp lệ; các file khác được chuẩn hoá khoảng trắng cuối dòng và newline cuối file.
- **Run Code** gửi mã và stdin tới backend `/run`; chương trình được chạy bởi provider đã cấu hình trên backend.

## Luồng chạy mã

```text
CodeMirror + stdin
    │ bấm Run Code
    ▼
src/App.tsx (loading / lỗi / kết quả trong Console)
    │
    ▼
src/services/runCode.ts
    ├── GET  {apiBase}/run/providers  → chọn provider công khai hỗ trợ ngôn ngữ
    └── POST {apiBase}/run            → {provider, language, files, mainFile, stdin}
                                            │
                                            ▼
                                    FastAPI /run
                                            │
                                            ▼
                              Provider chạy trên backend (Piston/Judge0/...)
                                            │
                                            ▼
stdout, stderr, compile error, thời gian, memoryKb (nếu provider trả)
    └── Console
```

`apiBase` được lấy từ `window.__WEBAPP_CONFIG__.apiBase`, sau đó là
`VITE_API_BASE`, mặc định cùng origin. Khi chạy Vite riêng, đặt `VITE_API_BASE`
trong `.env.local` trỏ tới backend phù hợp với cấu hình của bạn. Không đặt API
key của Judge0 hay provider nào trong frontend; cấu hình credential ở backend.

Ngôn ngữ chạy hiện được ánh xạ từ `.cpp`/`.cc`/`.cxx`, `.java` và `.js`.
`memoryKb` chỉ hiển thị khi provider gửi số liệu; backend hiện chuyển tiếp số
đo này từ Judge0, các provider khác có thể không cung cấp. Lỗi biên dịch là kết
quả nghiệp vụ HTTP 200 (`error.code: "compile_error"`), còn lỗi hạ tầng/đầu vào
dùng HTTP status lỗi và được trình bày riêng trong Console.

## Gói chính

- `react`, `react-dom`: giao diện SPA.
- `@codemirror/state`, `@codemirror/view`, `@codemirror/language`: lõi editor.
- `@codemirror/lang-cpp`, `@codemirror/lang-java`, `@codemirror/lang-javascript`, `@codemirror/lang-json`, `@codemirror/lang-python`: parser và tô màu tải động theo phần mở rộng.
- `@codemirror/autocomplete`, `@codemirror/commands`: gợi ý cơ bản, undo/redo và đóng ngoặc.
- `@codemirror/theme-one-dark`: giao diện tối.
- `tailwindcss`, `@tailwindcss/vite`: utility CSS và tích hợp Vite.
