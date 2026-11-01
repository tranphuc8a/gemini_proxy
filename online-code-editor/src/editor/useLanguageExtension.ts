import { useEffect, useState } from "react";
import type { Extension } from "@codemirror/state";

type LanguageResult = {
  extension: Extension;
  name: string;
};

type LanguageState = {
  fileName: string;
  extension: Extension | null;
  languageName: string;
  loading: boolean;
  error: string | null;
};

function getFileExtension(fileName: string) {
  return fileName.split(".").pop()?.toLowerCase() ?? "";
}

async function loadLanguage(fileName: string): Promise<LanguageResult> {
  switch (getFileExtension(fileName)) {
    case "cpp":
    case "cc":
    case "cxx":
    case "h":
    case "hpp": {
      const { cpp } = await import("@codemirror/lang-cpp");
      return { extension: cpp(), name: "C++" };
    }
    case "java": {
      const { java } = await import("@codemirror/lang-java");
      return { extension: java(), name: "Java" };
    }
    case "js":
    case "jsx":
    case "ts":
    case "tsx": {
      const { javascript } = await import("@codemirror/lang-javascript");
      const extension = getFileExtension(fileName);
      return {
        extension: javascript({
          jsx: extension === "jsx" || extension === "tsx",
          typescript: extension === "ts" || extension === "tsx",
        }),
        name: extension === "ts" || extension === "tsx" ? "TypeScript" : "JavaScript",
      };
    }
    case "json": {
      const { json } = await import("@codemirror/lang-json");
      return { extension: json(), name: "JSON" };
    }
    case "py": {
      const { python } = await import("@codemirror/lang-python");
      return { extension: python(), name: "Python" };
    }
    default:
      return { extension: [], name: "Plain text" };
  }
}

export function useLanguageExtension(fileName: string): LanguageState {
  const [state, setState] = useState<LanguageState>({
    fileName: "",
    extension: null,
    languageName: "",
    loading: true,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;
    setState({
      fileName,
      extension: null,
      languageName: "",
      loading: true,
      error: null,
    });

    loadLanguage(fileName)
      .then(({ extension, name }) => {
        if (!cancelled) {
          setState({
            fileName,
            extension,
            languageName: name,
            loading: false,
            error: null,
          });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          const reason =
            error instanceof Error ? error.message : "Lỗi không xác định";
          setState({
            fileName,
            extension: null,
            languageName: "",
            loading: false,
            error: `Không tải được hỗ trợ ngôn ngữ cho ${fileName}: ${reason}`,
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [fileName]);

  return state.fileName === fileName
    ? state
    : {
        fileName,
        extension: null,
        languageName: "",
        loading: true,
        error: null,
      };
}
