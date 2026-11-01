import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completeFromList,
} from "@codemirror/autocomplete";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import {
  bracketMatching,
  defaultHighlightStyle,
  syntaxHighlighting,
} from "@codemirror/language";
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import {
  openSearchPanel,
  search,
  searchKeymap,
} from "@codemirror/search";
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { oneDark } from "@codemirror/theme-one-dark";
import { useLanguageExtension } from "./editor/useLanguageExtension";
import { type SourceFile, useWorkspace } from "./workspace/useWorkspace";
import {
  runCode,
  type RunLanguage,
  type RunResponse,
} from "./services/runCode";

function getCompletions(fileName: string) {
  const extension = fileName.split(".").pop()?.toLowerCase();
  const suggestions =
    extension === "cpp" || extension === "h" || extension === "hpp"
      ? ["#include", "std", "cout", "cin", "vector", "string", "return", "int"]
      : extension === "java"
        ? ["public", "private", "static", "void", "class", "String", "System"]
        : extension === "json"
          ? ["true", "false", "null"]
          : extension === "py"
            ? ["def", "class", "import", "from", "return", "print"]
            : ["const", "let", "function", "return", "console", "log", "map"];

  return completeFromList(
    suggestions.map((label) => ({ label, type: "keyword" })),
  );
}

function getFileType(fileName: string) {
  const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
  const className =
    extension === "cpp" || extension === "cc" || extension === "cxx" ||
    extension === "h" || extension === "hpp"
      ? "file-type-cpp"
      : extension === "java"
        ? "file-type-java"
        : extension === "json" || extension === "js" || extension === "jsx" ||
            extension === "ts" || extension === "tsx"
          ? "file-type-js"
          : extension === "py"
            ? "file-type-python"
            : "file-type-plain";

  return { className, label: extension.toUpperCase() || "TXT" };
}

type CodeEditorProps = {
  file: SourceFile;
  languageExtension: Extension;
  theme: "dark" | "light";
  onChange: (content: string) => void;
  onViewReady: (view: EditorView | null) => void;
};

function CodeEditor({
  file,
  languageExtension,
  theme,
  onChange,
  onViewReady,
}: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onViewReadyRef = useRef(onViewReady);
  const themeCompartment = useRef(new Compartment());

  useEffect(() => {
    onChangeRef.current = onChange;
    onViewReadyRef.current = onViewReady;
  }, [onChange, onViewReady]);

  useEffect(() => {
    if (!hostRef.current) return;

    const state = EditorState.create({
      doc: file.content,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        history(),
        drawSelection(),
        highlightActiveLine(),
        bracketMatching(),
        closeBrackets(),
        keymap.of([
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...historyKeymap,
          ...searchKeymap,
          indentWithTab,
        ]),
        search(),
        autocompletion({ override: [getCompletions(file.name)] }),
        languageExtension,
        themeCompartment.current.of(getThemeExtension(theme)),
        EditorView.lineWrapping,
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;
    onViewReadyRef.current(view);
    return () => {
      viewRef.current = null;
      onViewReadyRef.current(null);
      view.destroy();
    };
  }, [file.id, file.name, languageExtension]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: themeCompartment.current.reconfigure(getThemeExtension(theme)),
    });
  }, [theme]);

  return <div ref={hostRef} className="editor-host h-full min-h-0" />;
}

function getThemeExtension(theme: "dark" | "light"): Extension {
  if (theme === "dark") return oneDark;
  return [
    syntaxHighlighting(defaultHighlightStyle),
    EditorView.theme({
      "&": { color: "#24292f", backgroundColor: "#ffffff" },
      ".cm-content": { caretColor: "#0969da" },
      ".cm-cursor, .cm-dropCursor": { borderLeftColor: "#0969da" },
      "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": {
        backgroundColor: "#b6e3ff",
      },
      ".cm-gutters": {
        color: "#6e7781",
        backgroundColor: "#f6f8fa",
        borderRight: "1px solid #d0d7de",
      },
      ".cm-activeLine": { backgroundColor: "#f6f8fa" },
      ".cm-activeLineGutter": { backgroundColor: "#eaeef2" },
      ".cm-tooltip": {
        color: "#24292f",
        backgroundColor: "#ffffff",
        border: "1px solid #d0d7de",
      },
      ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
        color: "#ffffff",
        backgroundColor: "#0969da",
      },
      ".cm-searchMatch": { backgroundColor: "#fff8c5" },
      ".cm-searchMatch-selected": { backgroundColor: "#ffdf5d" },
    }, { dark: false }),
  ];
}

function formatCode(file: SourceFile) {
  if (file.name.toLowerCase().endsWith(".json")) {
    try {
      return JSON.stringify(JSON.parse(file.content), null, 2);
    } catch {
      throw new Error("JSON không hợp lệ; không thể định dạng.");
    }
  }

  const normalized = file.content
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();

  return normalized ? `${normalized}\n` : "";
}

function getRunLanguage(fileName: string): RunLanguage | null {
  const extension = fileName.split(".").pop()?.toLowerCase();
  switch (extension) {
    case "cpp":
    case "cc":
    case "cxx":
      return "cpp";
    case "java":
      return "java";
    case "js":
      return "javascript";
    default:
      return null;
  }
}

function formatExecutionTime(ms: number) {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} s`;
}

function formatMemory(memory: number | null | undefined) {
  return typeof memory === "number" ? `${memory} KB` : "Không có dữ liệu";
}

export default function App() {
  const {
    files,
    openFileIds,
    activeFileId,
    feedback,
    isDirty,
    openFile,
    closeTab,
    updateFile,
    createFile,
    deleteFile,
    saveWorkspace,
  } = useWorkspace();
  const [showNewFileForm, setShowNewFileForm] = useState(false);
  const [newFileName, setNewFileName] = useState("");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [stdin, setStdin] = useState("");
  const [runResult, setRunResult] = useState<RunResponse | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [runLoading, setRunLoading] = useState(false);
  const [formatMessage, setFormatMessage] = useState("");
  const editorViewRef = useRef<EditorView | null>(null);
  const runInProgressRef = useRef(false);
  const activeFile = files.find((file) => file.id === activeFileId);
  const language = useLanguageExtension(activeFile?.name ?? "");

  const handleFormat = () => {
    if (!activeFile || !editorViewRef.current) return;
    try {
      const formatted = formatCode(activeFile);
      editorViewRef.current.dispatch({
        changes: {
          from: 0,
          to: editorViewRef.current.state.doc.length,
          insert: formatted,
        },
      });
      setFormatMessage("Đã định dạng code.");
    } catch (error) {
      setFormatMessage(
        error instanceof Error ? error.message : "Không thể định dạng code.",
      );
    }
  };

  const handleRun = async () => {
    if (!activeFile) return;
    setConsoleOpen(true);
    setRunResult(null);
    setRunError(null);
    const languageId = getRunLanguage(activeFile.name);
    if (!languageId) {
      setRunError("API chạy hiện hỗ trợ C++, Java và JavaScript.");
      return;
    }
    if (runInProgressRef.current) return;

    runInProgressRef.current = true;
    setRunLoading(true);
    try {
      const result = await runCode(
        languageId,
        activeFile.name,
        activeFile.content,
        stdin,
      );
      setRunResult(result);
    } catch (error) {
      setRunError(
        error instanceof TypeError
          ? "Không thể kết nối API thực thi. Kiểm tra backend /run và cấu hình API base."
          : error instanceof Error
            ? error.message
            : "Đã xảy ra lỗi khi chạy mã.",
      );
    } finally {
      runInProgressRef.current = false;
      setRunLoading(false);
    }
  };

  const openSearch = () => {
    if (editorViewRef.current) openSearchPanel(editorViewRef.current);
  };

  const submitNewFile = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (createFile(newFileName)) {
      setNewFileName("");
      setShowNewFileForm(false);
    }
  };

  return (
    <main
      data-theme={theme}
      className="app-shell flex h-dvh min-h-[420px] flex-col overflow-hidden bg-[#0b0e14] text-slate-200"
    >
      <header className="topbar flex h-14 shrink-0 items-center justify-between border-b border-white/[0.07] px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="brand-mark flex h-8 w-8 items-center justify-center rounded-lg text-sm font-bold">
            {"</>"}
          </div>
          <span className="text-sm font-semibold tracking-wide text-slate-100">
            CodeSpace
          </span>
          <span className="hidden text-slate-700 sm:inline">/</span>
          <span className="hidden text-sm text-slate-400 sm:inline">
            playground
          </span>
        </div>
        <div
          className="flex items-center gap-2 text-xs text-slate-400"
          aria-live="polite"
        >
          <span
            className={`h-2 w-2 rounded-full ${
              isDirty ? "bg-amber-400" : "bg-emerald-400"
            }`}
          />
          <span className="hidden sm:inline">
            {isDirty ? "Unsaved changes" : "Workspace saved"}
          </span>
          <span className="sm:hidden">{isDirty ? "Unsaved" : "Saved"}</span>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="sidebar hidden w-60 shrink-0 flex-col border-r border-white/[0.07] sm:flex">
          <div className="flex h-12 items-center justify-between px-4">
            <h2 className="text-[11px] font-semibold tracking-[0.16em] text-slate-500">
              EXPLORER
            </h2>
            <button
              type="button"
              onClick={() => setShowNewFileForm(true)}
              aria-label="Thêm file mới"
              title="Thêm file mới"
              className="rounded px-2 py-1 text-sm text-slate-400 transition hover:bg-white/[0.06] hover:text-white"
            >
              +
            </button>
          </div>
          <div className="flex items-center gap-2 px-4 pb-2 text-xs font-medium text-slate-400">
            <span className="text-[10px]">⌄</span>
            <span>PLAYGROUND</span>
          </div>
          <nav aria-label="Danh sách tệp" className="space-y-0.5 px-2">
            {files.map((file) => {
              const { className, label } = getFileType(file.name);
              const selected = activeFileId === file.id;

              return (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => openFile(file.id)}
                  aria-current={selected ? "page" : undefined}
                  className={`file-row flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-[13px] transition-colors ${
                    selected
                      ? "file-row-active text-slate-100"
                      : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                  }`}
                >
                  <span className={`file-type ${className}`}>{label}</span>
                  <span>{file.name}</span>
                </button>
              );
            })}
          </nav>
          <div className="mt-auto border-t border-white/[0.06] px-4 py-3 text-[11px] text-slate-600">
            {files.length} files in workspace
          </div>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-11 shrink-0 items-stretch justify-between border-b border-white/[0.07]">
            <div
              className="tabbar flex min-w-0 items-stretch overflow-x-auto"
              role="tablist"
              aria-label="Tệp đang mở"
            >
              {openFileIds.map((fileId) => {
                const file = files.find((item) => item.id === fileId);
                if (!file) return null;

                const { className, label } = getFileType(file.name);
                const selected = activeFileId === file.id;

                return (
                  <div
                    key={file.id}
                    role="presentation"
                    className={`tab-item group relative flex shrink-0 items-center gap-2 border-r border-white/[0.05] px-3 ${
                      selected ? "tab-item-active" : ""
                    }`}
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => openFile(file.id)}
                      className="flex h-full items-center gap-2 text-xs text-slate-400 group-hover:text-slate-200"
                    >
                      <span className={`file-type ${className}`}>{label}</span>
                      {file.name}
                    </button>
                    <button
                      type="button"
                      aria-label={`Đóng ${file.name}`}
                      onClick={() => closeTab(file.id)}
                      className="tab-close flex h-5 w-5 items-center justify-center rounded text-sm text-slate-500 opacity-0 transition hover:bg-white/10 hover:text-slate-100 group-hover:opacity-100 focus:opacity-100"
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="flex shrink-0 items-center gap-1 px-2">
              <button
                type="button"
                onClick={() => setShowNewFileForm(true)}
                className="rounded px-2 py-1 text-xs text-slate-400 transition hover:bg-white/[0.06] hover:text-white sm:hidden"
              >
                + File
              </button>
              <button
                type="button"
                onClick={saveWorkspace}
                className="rounded border border-white/[0.1] px-2 py-1 text-xs text-slate-300 transition hover:border-sky-400/40 hover:bg-sky-400/10"
              >
                Lưu file
              </button>
              <button
                type="button"
                disabled={!activeFile}
                onClick={() => activeFile && deleteFile(activeFile.id)}
                className="rounded px-2 py-1 text-xs text-rose-300 transition hover:bg-rose-400/10 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Xóa file
              </button>
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col">
            {activeFile ? (
              <>
                <div className="editor-toolbar flex h-10 shrink-0 items-center justify-between border-b border-white/[0.05] px-4">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span>playground</span>
                    <span className="text-slate-700">/</span>
                    <span className="text-slate-300">{activeFile.name}</span>
                  </div>
                  <span className="rounded border border-white/[0.08] px-2 py-1 text-[10px] text-slate-500">
                    {language.loading ? "Loading…" : language.languageName}
                  </span>
                </div>
                <div className="editor-actions flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-1.5 sm:px-4">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={openSearch}
                      disabled={language.loading || Boolean(language.error)}
                      title="Tìm kiếm và thay thế (Ctrl/Cmd+F)"
                      className="toolbar-button"
                    >
                      <span aria-hidden="true">⌕</span>
                      <span className="hidden sm:inline">Tìm</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleFormat}
                      disabled={!activeFile || language.loading}
                      className="toolbar-button"
                    >
                      <span aria-hidden="true">⤢</span>
                      <span>Format</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRun}
                      disabled={!activeFile || language.loading || runLoading}
                      className="toolbar-button toolbar-run"
                    >
                      <span aria-hidden="true">{runLoading ? "◌" : "▶"}</span>
                      <span>{runLoading ? "Đang chạy…" : "Run Code"}</span>
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    {formatMessage && (
                      <span role="status" className="hidden text-[11px] text-slate-400 md:inline">
                        {formatMessage}
                      </span>
                    )}
                    <label className="flex items-center gap-2 text-xs text-slate-400">
                      <span className="hidden sm:inline">Theme</span>
                      <select
                        aria-label="Chọn theme"
                        value={theme}
                        onChange={(event) =>
                          setTheme(event.target.value as "dark" | "light")
                        }
                        className="theme-select"
                      >
                        <option value="dark">Dark</option>
                        <option value="light">Light</option>
                      </select>
                    </label>
                  </div>
                </div>
                {language.error ? (
                  <div
                    role="alert"
                    className="m-4 rounded border border-rose-400/20 bg-rose-400/10 p-3 text-sm text-rose-200"
                  >
                    {language.error}
                  </div>
                ) : language.loading || language.extension === null ? (
                  <div className="flex flex-1 items-center justify-center text-sm text-slate-500">
                    Loading editor language…
                  </div>
                ) : (
                  <CodeEditor
                    key={activeFile.id}
                    file={activeFile}
                    languageExtension={language.extension}
                    theme={theme}
                    onChange={(content) => updateFile(activeFile.id, content)}
                    onViewReady={(view) => {
                      editorViewRef.current = view;
                    }}
                  />
                )}
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
                <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-xl text-slate-500">
                  {"</>"}
                </div>
                <p className="text-sm font-medium text-slate-300">
                  No file is open
                </p>
                <p className="text-xs text-slate-500">
                  Choose a file from the explorer or create a new file.
                </p>
                <button
                  type="button"
                  onClick={() => setShowNewFileForm(true)}
                  className="mt-2 rounded-md bg-sky-400/15 px-3 py-2 text-xs text-sky-200 hover:bg-sky-400/25"
                >
                  Thêm file mới
                </button>
              </div>
            )}
            {consoleOpen && (
              <section className="console-panel flex h-56 shrink-0 flex-col border-t border-white/[0.08]">
                <div className="flex h-9 shrink-0 items-center justify-between border-b border-white/[0.06] px-4">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-emerald-400" aria-hidden="true">
                      ▸
                    </span>
                    <h2 className="font-medium text-slate-300">Console</h2>
                    <span className="text-[10px] text-slate-600">EXECUTION OUTPUT</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRunResult(null);
                        setRunError(null);
                      }}
                      className="text-[11px] text-slate-500 hover:text-slate-200"
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      aria-label="Đóng Console"
                      onClick={() => setConsoleOpen(false)}
                      className="rounded px-1.5 text-sm text-slate-500 hover:bg-white/10 hover:text-white"
                    >
                      ×
                    </button>
                  </div>
                </div>
                <div className="flex min-h-0 flex-1 flex-col md:flex-row">
                  <div className="stdin-pane flex shrink-0 flex-col border-b border-white/[0.06] p-3 md:w-52 md:border-b-0 md:border-r">
                    <label
                      htmlFor="program-stdin"
                      className="mb-1.5 text-[10px] font-semibold tracking-wider text-slate-500"
                    >
                      STDIN
                    </label>
                    <textarea
                      id="program-stdin"
                      value={stdin}
                      onChange={(event) => setStdin(event.target.value)}
                      placeholder="Input cho chương trình…"
                      className="min-h-12 flex-1 resize-none rounded border border-white/[0.08] bg-black/10 p-2 font-mono text-xs text-slate-300 outline-none placeholder:text-slate-600 focus:border-sky-400/40"
                    />
                    <button
                      type="button"
                      disabled={!activeFile || runLoading}
                      onClick={handleRun}
                      className="mt-2 self-start rounded border border-emerald-400/20 px-2 py-1 text-[10px] text-emerald-300 hover:bg-emerald-400/10 disabled:opacity-40"
                    >
                      {runLoading ? "Đang chạy…" : "Chạy lại"}
                    </button>
                  </div>
                  <div
                    aria-live="polite"
                    className="min-h-0 flex-1 overflow-auto px-4 py-2 font-mono text-xs leading-5"
                  >
                    {runLoading ? (
                      <p className="text-sky-300">
                        {activeFile &&
                        ["cpp", "cc", "cxx", "java"].includes(
                          activeFile.name.split(".").pop()?.toLowerCase() ?? "",
                        )
                          ? "Đang gửi mã nguồn để biên dịch…"
                          : "Đang gửi mã nguồn để chạy…"}
                      </p>
                    ) : runError ? (
                      <p role="alert" className="whitespace-pre-wrap text-rose-300">
                        {runError}
                      </p>
                    ) : runResult ? (
                      <div className="space-y-2">
                        <div
                          className={`font-sans text-xs font-medium ${
                            runResult.ok ? "text-emerald-300" : "text-rose-300"
                          }`}
                        >
                          {runResult.error?.code === "compile_timeout"
                            ? `Compilation timed out${runResult.error.message ? `: ${runResult.error.message}` : ""}`
                            : runResult.error?.code === "compile_error" ||
                                (runResult.compile && !runResult.compile.ok)
                              ? `Compilation Error${runResult.error?.message ? `: ${runResult.error.message}` : ""}`
                            : runResult.ok
                              ? `Hoàn tất · ${runResult.provider}${runResult.version ? ` (${runResult.version})` : ""}`
                              : runResult.error?.message ?? "Chương trình chạy thất bại."}
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 font-sans text-[10px] text-slate-500">
                          {runResult.compile?.ran && (
                            <span>
                              Compile: {formatExecutionTime(runResult.compile.ms)}
                            </span>
                          )}
                          <span>
                            Run: {formatExecutionTime(runResult.run.ms)}
                          </span>
                          <span>
                            Memory: {formatMemory(runResult.run.memoryKb)}
                          </span>
                          {runResult.run.timedOut && (
                            <span className="text-amber-300">Timeout</span>
                          )}
                          {(runResult.run.truncated ||
                            runResult.compile?.truncated) && (
                            <span className="text-amber-300">
                              Output đã bị cắt
                            </span>
                          )}
                        </div>
                        {runResult.compile?.stderr && (
                          <pre className="whitespace-pre-wrap text-amber-200">
                            {runResult.compile.stderr}
                          </pre>
                        )}
                        {runResult.run.stdout && (
                          <pre className="whitespace-pre-wrap text-slate-200">
                            {runResult.run.stdout}
                          </pre>
                        )}
                        {runResult.run.stderr && (
                          <pre className="whitespace-pre-wrap text-rose-300">
                            {runResult.run.stderr}
                          </pre>
                        )}
                        {runResult.warnings.map((warning, index) => (
                          <p key={`${index}-${warning}`} className="text-amber-300">
                            {warning}
                          </p>
                        ))}
                        {!runResult.compile?.stderr &&
                          !runResult.run.stdout &&
                          !runResult.run.stderr && (
                            <p className="text-slate-500">(không có output)</p>
                          )}
                      </div>
                    ) : (
                      <p className="text-slate-600">
                        Nhập stdin nếu cần, sau đó chọn Run Code.
                      </p>
                    )}
                  </div>
                </div>
              </section>
            )}
          </div>
          <footer className="flex h-7 shrink-0 items-center justify-between border-t border-white/[0.07] px-3 text-[10px] text-slate-500">
            <span className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
              {feedback ?? (isDirty ? "Unsaved changes" : "Ready")}
            </span>
            <span>
              {language.languageName || "No file"}{" "}
              <span className="mx-2">·</span> UTF-8
            </span>
          </footer>
        </section>
      </div>

      {showNewFileForm && (
        <div
          className="dialog-backdrop fixed inset-0 z-10 flex items-center justify-center bg-black/60 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowNewFileForm(false);
              setNewFileName("");
            }
          }}
        >
          <form
            onSubmit={submitNewFile}
            className="w-full max-w-sm rounded-xl border border-white/10 bg-[#151a24] p-5 shadow-2xl"
            aria-labelledby="new-file-title"
          >
            <h2 id="new-file-title" className="text-sm font-semibold text-white">
              Thêm file mới
            </h2>
            <label
              htmlFor="new-file-name"
              className="mt-4 block text-xs text-slate-400"
            >
              Tên file kèm phần mở rộng
            </label>
            <input
              id="new-file-name"
              autoFocus
              value={newFileName}
              onChange={(event) => setNewFileName(event.target.value)}
              placeholder="test.py"
              className="mt-2 w-full rounded-md border border-white/10 bg-[#0b0e14] px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-sky-400/60"
            />
            {feedback && (
              <p role="alert" className="mt-2 text-xs text-rose-300">
                {feedback}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowNewFileForm(false);
                  setNewFileName("");
                }}
                className="rounded-md px-3 py-2 text-xs text-slate-400 hover:bg-white/[0.06] hover:text-white"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="rounded-md bg-sky-400 px-3 py-2 text-xs font-medium text-slate-950 hover:bg-sky-300"
              >
                Tạo file
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
