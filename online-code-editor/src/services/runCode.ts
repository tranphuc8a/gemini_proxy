export type RunLanguage = "cpp" | "java" | "javascript";

export type RunStage = {
  ran: boolean;
  ok: boolean;
  stdout: string;
  stderr: string;
  code: number | null;
  signal: string | null;
  ms: number;
  memoryKb?: number | null;
  timedOut: boolean;
  truncated: boolean;
};

export type RunResponse = {
  ok: boolean;
  provider: string;
  language: RunLanguage;
  version: string;
  compile: RunStage | null;
  run: RunStage;
  error: { code: string; message: string } | null;
  warnings: string[];
};

type ProviderInfo = {
  id: string;
  available: boolean;
  languages: string[];
  needsSession: boolean;
  reason?: string;
};

type ProvidersResponse = {
  providers: ProviderInfo[];
  default: string;
};

declare global {
  interface Window {
    __WEBAPP_CONFIG__?: {
      apiBase?: string;
    };
  }
}

function getApiBase() {
  const configuredBase =
    window.__WEBAPP_CONFIG__?.apiBase ?? import.meta.env.VITE_API_BASE ?? "";
  return configuredBase.replace(/\/+$/, "");
}

async function readJson<T>(response: Response): Promise<T> {
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const data =
      body && typeof body === "object" && "data" in body
        ? (body as { data?: unknown }).data
        : null;
    const message =
      body && typeof body === "object" && "message" in body &&
      typeof (body as { message?: unknown }).message === "string"
        ? (body as { message: string }).message
        : data && typeof data === "object" && "message" in data &&
            typeof (data as { message?: unknown }).message === "string"
          ? (data as { message: string }).message
          : `Yêu cầu chạy mã thất bại (HTTP ${response.status}).`;
    throw new Error(message);
  }
  if (body === null) throw new Error("Máy chủ trả về JSON không hợp lệ.");
  return body as T;
}

async function getProvider(language: RunLanguage): Promise<string> {
  const response = await fetch(`${getApiBase()}/run/providers`, {
    headers: { Accept: "application/json" },
  });
  const providers = await readJson<ProvidersResponse>(response);
  if (!Array.isArray(providers.providers)) {
    throw new Error("Phản hồi danh sách môi trường chạy không hợp lệ.");
  }

  const usable = providers.providers.filter(
    (provider) =>
      provider.available &&
      !provider.needsSession &&
      provider.languages.includes(language),
  );
  const selected =
    usable.find((provider) => provider.id === providers.default) ?? usable[0];
  if (!selected) {
    throw new Error(
      `Không có môi trường chạy công khai nào đang hoạt động cho ${language}.`,
    );
  }
  return selected.id;
}

export async function runCode(
  language: RunLanguage,
  fileName: string,
  sourceCode: string,
  stdin: string,
): Promise<RunResponse> {
  const provider = await getProvider(language);
  const response = await fetch(`${getApiBase()}/run`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      provider,
      language,
      files: [{ name: fileName, content: sourceCode }],
      mainFile: fileName,
      stdin,
    }),
  });
  return readJson<RunResponse>(response);
}
