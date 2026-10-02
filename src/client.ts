import { MAX_PER_PAGE } from "./utils.js";

const DEFAULT_BASE_URL = "https://api.freeagent.com/v2";

export interface Pagination {
  page: number;
  per_page: number;
  total_count: number | null;
  next_page: number | null;
}

export class FreeAgentApiError extends Error {
  public readonly status: number;
  public readonly errorCode: string;

  constructor(status: number, errorCode: string, message: string) {
    super(`FreeAgent API error (${status}): ${errorCode} - ${message}`);
    this.name = "FreeAgentApiError";
    this.status = status;
    this.errorCode = errorCode;
  }
}

function parseApiError(status: number, body: string): FreeAgentApiError {
  try {
    const parsed = JSON.parse(body);
    const code = parsed?.error ?? parsed?.code ?? "unknown";
    const message =
      parsed?.message ??
      parsed?.error_description ??
      parsed?.errors?.error?.message ??
      `HTTP ${status}`;
    return new FreeAgentApiError(status, code, message);
  } catch {
    return new FreeAgentApiError(status, "unknown", `HTTP ${status} error`);
  }
}

function encodeFormBody(data: Record<string, string>): string {
  return new URLSearchParams(data).toString();
}

export class FreeAgentClient {
  private getAccessToken: () => Promise<string>;
  private baseUrl: string;

  constructor(
    tokenOrProvider: string | (() => Promise<string>),
    baseUrl?: string
  ) {
    this.getAccessToken =
      typeof tokenOrProvider === "function"
        ? tokenOrProvider
        : async () => tokenOrProvider;
    this.baseUrl = baseUrl || DEFAULT_BASE_URL;
  }

  async get<T = unknown>(
    path: string,
    params?: Record<string, string>
  ): Promise<T> {
    return this.request<T>("GET", path, undefined, undefined, params);
  }

  async getPage<T extends object = Record<string, unknown>>(
    path: string,
    params: Record<string, string> = {},
    page = 1,
    perPage = MAX_PER_PAGE
  ): Promise<T & { pagination: Pagination }> {
    const response = await this.send("GET", path, undefined, undefined, {
      ...params,
      page: String(page),
      per_page: String(perPage),
    });
    const header = response.headers.get("X-Total-Count");
    const totalCount = header === null ? null : Number(header);
    const nextPage = totalCount !== null && page * perPage < totalCount ? page + 1 : null;
    return {
      ...(await parseBody<T>(response)),
      pagination: { page, per_page: perPage, total_count: totalCount, next_page: nextPage },
    };
  }

  async postForm<T = unknown>(
    path: string,
    body?: Record<string, string>
  ): Promise<T> {
    return this.request<T>("POST", path, body, "form");
  }

  async postJson<T = unknown>(path: string, body: unknown): Promise<T> {
    return this.request<T>("POST", path, body, "json");
  }

  async putForm<T = unknown>(
    path: string,
    body?: Record<string, string>
  ): Promise<T> {
    return this.request<T>("PUT", path, body, "form");
  }

  async putJson<T = unknown>(path: string, body: unknown): Promise<T> {
    return this.request<T>("PUT", path, body, "json");
  }

  async patchJson<T = unknown>(path: string, body: unknown): Promise<T> {
    return this.request<T>("PATCH", path, body, "json");
  }

  async deleteReq<T = unknown>(
    path: string,
    params?: Record<string, string>
  ): Promise<T> {
    return this.request<T>("DELETE", path, undefined, undefined, params);
  }

  private async request<T = unknown>(
    method: string,
    path: string,
    body?: unknown,
    bodyType?: "form" | "json",
    params?: Record<string, string>
  ): Promise<T> {
    return parseBody<T>(await this.send(method, path, body, bodyType, params));
  }

  private async send(
    method: string,
    path: string,
    body?: unknown,
    bodyType?: "form" | "json",
    params?: Record<string, string>
  ): Promise<Response> {
    const base = this.baseUrl.endsWith("/") ? this.baseUrl : this.baseUrl + "/";
    const fullPath = path.startsWith("/") ? path.slice(1) : path;

    if (/\.\.[\\/]/.test(fullPath) || /^[a-z]+:\/\//i.test(fullPath)) {
      throw new Error(`Unsafe API path rejected: ${fullPath}`);
    }

    const url = new URL(fullPath, base);

    if (url.origin !== new URL(base).origin) {
      throw new Error(`Resolved URL origin does not match base: ${url.origin}`);
    }

    if (params) {
      for (const [k, v] of Object.entries(params)) {
        url.searchParams.set(k, v);
      }
    }

    const accessToken = await this.getAccessToken();
    const headers: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
      "User-Agent": "freeagent-mcp-server",
    };

    let encodedBody: string | undefined;

    if (body && bodyType === "json") {
      headers["Content-Type"] = "application/json";
      encodedBody = JSON.stringify(body);
    } else if (body && bodyType === "form") {
      headers["Content-Type"] = "application/x-www-form-urlencoded";
      encodedBody = encodeFormBody(body as Record<string, string>);
    }

    const response = await fetch(url.toString(), {
      method,
      headers,
      body: encodedBody,
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw parseApiError(response.status, errorBody);
    }

    return response;
  }
}

async function parseBody<T>(response: Response): Promise<T> {
  const text = await response.text();
  if (!text) return {} as T;
  return JSON.parse(text) as T;
}
