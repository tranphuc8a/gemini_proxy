import { useMemo, useReducer, useRef, useState } from "react";

export type SourceFile = {
  id: string;
  name: string;
  content: string;
};

export type Workspace = {
  files: SourceFile[];
  openFileIds: string[];
  activeFileId: string | null;
};

const STORAGE_KEY = "codespace.workspace.v1";

export const initialFiles: SourceFile[] = [
  {
    id: "main-cpp",
    name: "main.cpp",
    content: `#include <iostream>
#include <vector>
using namespace std;

int main() {
    vector<int> numbers = {4, 8, 15, 16, 23, 42};

    for (const int number : numbers) {
        cout << number << " ";
    }

    cout << endl;
    return 0;
}`,
  },
  {
    id: "solution-java",
    name: "Solution.java",
    content: `import java.util.Arrays;

public class Solution {
    public static void main(String[] args) {
        int[] numbers = {4, 8, 15, 16, 23, 42};
        System.out.println(Arrays.toString(numbers));
    }
}`,
  },
  {
    id: "config-json",
    name: "config.json",
    content: `{
  "name": "code-space",
  "version": "1.0.0",
  "editor": {
    "theme": "dark",
    "tabSize": 2
  }
}`,
  },
  {
    id: "script-js",
    name: "script.js",
    content: `const numbers = [4, 8, 15, 16, 23, 42];

const doubled = numbers.map((number) => number * 2);
console.log("Doubled:", doubled);`,
  },
];

const initialWorkspace: Workspace = {
  files: initialFiles,
  openFileIds: ["main-cpp", "script-js"],
  activeFileId: "main-cpp",
};

type Action =
  | { type: "open-file"; fileId: string }
  | { type: "close-tab"; fileId: string }
  | { type: "update-file"; fileId: string; content: string }
  | { type: "add-file"; file: SourceFile }
  | { type: "delete-file"; fileId: string };

function workspaceReducer(state: Workspace, action: Action): Workspace {
  switch (action.type) {
    case "open-file":
      return {
        ...state,
        openFileIds: state.openFileIds.includes(action.fileId)
          ? state.openFileIds
          : [...state.openFileIds, action.fileId],
        activeFileId: action.fileId,
      };
    case "close-tab": {
      const tabIndex = state.openFileIds.indexOf(action.fileId);
      const openFileIds = state.openFileIds.filter(
        (fileId) => fileId !== action.fileId,
      );
      return {
        ...state,
        openFileIds,
        activeFileId:
          state.activeFileId === action.fileId
            ? (openFileIds[Math.max(0, tabIndex - 1)] ?? null)
            : state.activeFileId,
      };
    }
    case "update-file":
      return {
        ...state,
        files: state.files.map((file) =>
          file.id === action.fileId
            ? { ...file, content: action.content }
            : file,
        ),
      };
    case "add-file":
      return {
        ...state,
        files: [...state.files, action.file],
        openFileIds: [...state.openFileIds, action.file.id],
        activeFileId: action.file.id,
      };
    case "delete-file": {
      const files = state.files.filter((file) => file.id !== action.fileId);
      const openFileIds = state.openFileIds.filter(
        (fileId) => fileId !== action.fileId,
      );
      return {
        files,
        openFileIds,
        activeFileId:
          state.activeFileId === action.fileId
            ? (openFileIds[0] ?? null)
            : state.activeFileId,
      };
    }
  }
}

function isWorkspace(value: unknown): value is Workspace {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<Workspace>;
  return (
    Array.isArray(candidate.files) &&
    candidate.files.every(
      (file) =>
        file &&
        typeof file.id === "string" &&
        typeof file.name === "string" &&
        typeof file.content === "string",
    ) &&
    Array.isArray(candidate.openFileIds) &&
    candidate.openFileIds.every((id) => typeof id === "string") &&
    (typeof candidate.activeFileId === "string" ||
      candidate.activeFileId === null)
  );
}

function normalizeWorkspace(workspace: Workspace): Workspace {
  const files = workspace.files;
  const fileIds = new Set(files.map((file) => file.id));
  const openFileIds = [...new Set(workspace.openFileIds)].filter((id) =>
    fileIds.has(id),
  );
  const activeFileId =
    workspace.activeFileId && openFileIds.includes(workspace.activeFileId)
      ? workspace.activeFileId
      : (openFileIds[0] ?? null);

  return { files, openFileIds, activeFileId };
}

function getInitialWorkspace(): {
  workspace: Workspace;
  error: string | null;
  persisted: boolean;
} {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === null) {
      return { workspace: initialWorkspace, error: null, persisted: false };
    }

    const parsed: unknown = JSON.parse(stored);
    if (!isWorkspace(parsed)) {
      return {
        workspace: initialWorkspace,
        error: "Dữ liệu workspace đã lưu không hợp lệ; đang dùng file mẫu.",
        persisted: false,
      };
    }
    return {
      workspace: normalizeWorkspace(parsed),
      error: null,
      persisted: true,
    };
  } catch {
    return {
      workspace: initialWorkspace,
      error: "Không thể đọc workspace từ LocalStorage.",
      persisted: false,
    };
  }
}

function createFileId() {
  return globalThis.crypto?.randomUUID?.() ??
    `file-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function useWorkspace() {
  const [loaded] = useState(getInitialWorkspace);
  const [workspace, dispatch] = useReducer(
    workspaceReducer,
    loaded.workspace,
  );
  const [feedback, setFeedback] = useState(loaded.error);
  const savedSnapshot = useRef(
    loaded.persisted ? JSON.stringify(loaded.workspace) : "",
  );
  const snapshot = useMemo(() => JSON.stringify(workspace), [workspace]);
  const isDirty = snapshot !== savedSnapshot.current;

  const createFile = (name: string) => {
    const normalizedName = name.trim();
    if (!/^[\w.-]+\.[A-Za-z0-9]+$/.test(normalizedName)) {
      setFeedback("Tên file cần có phần mở rộng, ví dụ: test.py.");
      return false;
    }
    if (
      workspace.files.some(
        (file) => file.name.toLowerCase() === normalizedName.toLowerCase(),
      )
    ) {
      setFeedback(`File "${normalizedName}" đã tồn tại.`);
      return false;
    }

    dispatch({
      type: "add-file",
      file: { id: createFileId(), name: normalizedName, content: "" },
    });
    setFeedback(null);
    return true;
  };

  const saveWorkspace = () => {
    try {
      window.localStorage.setItem(STORAGE_KEY, snapshot);
      savedSnapshot.current = snapshot;
      setFeedback("Đã lưu workspace vào LocalStorage.");
      return true;
    } catch {
      setFeedback("Không thể lưu workspace vào LocalStorage.");
      return false;
    }
  };

  return {
    ...workspace,
    feedback,
    isDirty,
    openFile: (fileId: string) => dispatch({ type: "open-file", fileId }),
    closeTab: (fileId: string) => dispatch({ type: "close-tab", fileId }),
    updateFile: (fileId: string, content: string) =>
      dispatch({ type: "update-file", fileId, content }),
    createFile,
    deleteFile: (fileId: string) => {
      dispatch({ type: "delete-file", fileId });
      setFeedback("Đã xóa file khỏi workspace. Lưu workspace để giữ thay đổi.");
    },
    saveWorkspace,
  };
}
