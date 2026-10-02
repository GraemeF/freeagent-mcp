import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { FreeAgentClient, FreeAgentApiError } from "./client.js";

let mockFetch: ReturnType<typeof vi.fn>;

beforeEach(() => {
  mockFetch = vi.fn();
  vi.stubGlobal("fetch", mockFetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function mockOk(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    text: async () => JSON.stringify(body),
  } as Response;
}

function mockError(status: number, body: unknown): Response {
  return {
    ok: false,
    status,
    text: async () =>
      typeof body === "string" ? body : JSON.stringify(body),
  } as Response;
}

describe("FreeAgentClient - GET", () => {
  it("sends Authorization header", async () => {
    mockFetch.mockResolvedValueOnce(mockOk({ data: "ok" }));
    const client = new FreeAgentClient("test-token");
    await client.get("/v2/test");

    const [url, opts] = mockFetch.mock.calls[0];
    expect(url).toContain("/v2/test");
    expect(opts.headers.Authorization).toBe("Bearer test-token");
  });

  it("sends Accept and User-Agent headers", async () => {
    mockFetch.mockResolvedValueOnce(mockOk({ data: "ok" }));
    const client = new FreeAgentClient("token");
    await client.get("/v2/test");

    const opts = mockFetch.mock.calls[0][1] as RequestInit;
    expect((opts.headers as Record<string, string>).Accept).toBe(
      "application/json"
    );
    expect((opts.headers as Record<string, string>)["User-Agent"]).toBe(
      "freeagent-mcp-server"
    );
  });

  it("appends query params", async () => {
    mockFetch.mockResolvedValueOnce(mockOk({ data: "ok" }));
    const client = new FreeAgentClient("token");
    await client.get("/v2/test", { foo: "bar", limit: "10" });

    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("foo=bar");
    expect(url).toContain("limit=10");
  });

  it("uses default production base URL", async () => {
    mockFetch.mockResolvedValueOnce(mockOk({ data: "ok" }));
    const client = new FreeAgentClient("token");
    await client.get("/v2/company");

    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("api.freeagent.com");
    expect(url).not.toContain("sandbox");
  });

  it("uses custom base URL when provided", async () => {
    mockFetch.mockResolvedValueOnce(mockOk({ data: "ok" }));
    const client = new FreeAgentClient(
      "token",
      "https://api.sandbox.freeagent.com/v2"
    );
    await client.get("/v2/company");

    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("api.sandbox.freeagent.com");
  });

  it("handles empty response body", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      text: async () => "",
    } as Response);
    const client = new FreeAgentClient("token");
    const result = await client.get("/v2/test");
    expect(result).toEqual({});
  });
});

describe("FreeAgentClient - POST", () => {
  it("sends JSON body for postJson", async () => {
    mockFetch.mockResolvedValueOnce(mockOk({ data: "ok" }));
    const client = new FreeAgentClient("token");
    await client.postJson("/v2/test", { invoice: { amount: 100 } });

    const opts = mockFetch.mock.calls[0][1] as RequestInit;
    expect(opts.method).toBe("POST");
    expect(
      (opts.headers as Record<string, string>)["Content-Type"]
    ).toBe("application/json");
    expect(opts.body).toBe('{"invoice":{"amount":100}}');
  });

  it("sends form body for postForm", async () => {
    mockFetch.mockResolvedValueOnce(mockOk({ data: "ok" }));
    const client = new FreeAgentClient("token");
    await client.postForm("/v2/test", { key: "value" });

    const opts = mockFetch.mock.calls[0][1] as RequestInit;
    expect(
      (opts.headers as Record<string, string>)["Content-Type"]
    ).toBe("application/x-www-form-urlencoded");
    expect(opts.body).toBe("key=value");
  });
});

describe("FreeAgentClient - PUT", () => {
  it("sends JSON body for putJson", async () => {
    mockFetch.mockResolvedValueOnce(mockOk({ data: "ok" }));
    const client = new FreeAgentClient("token");
    await client.putJson("/v2/test/123", { contact: { name: "Sam" } });

    const opts = mockFetch.mock.calls[0][1] as RequestInit;
    expect(opts.method).toBe("PUT");
    expect(
      (opts.headers as Record<string, string>)["Content-Type"]
    ).toBe("application/json");
  });
});

describe("FreeAgentClient - DELETE", () => {
  it("sends DELETE request", async () => {
    mockFetch.mockResolvedValueOnce(mockOk({}));
    const client = new FreeAgentClient("token");
    await client.deleteReq("/v2/test/123");

    const opts = mockFetch.mock.calls[0][1] as RequestInit;
    expect(opts.method).toBe("DELETE");
  });
});

describe("FreeAgentClient - token provider", () => {
  it("accepts an async function as token provider", async () => {
    mockFetch.mockResolvedValueOnce(mockOk({ data: "ok" }));
    const provider = async () => "dynamic-token";
    const client = new FreeAgentClient(provider);
    await client.get("/v2/test");

    const opts = mockFetch.mock.calls[0][1] as RequestInit;
    expect((opts.headers as Record<string, string>).Authorization).toBe(
      "Bearer dynamic-token"
    );
  });

  it("calls provider on each request", async () => {
    let callCount = 0;
    const provider = async () => `token-${++callCount}`;
    const client = new FreeAgentClient(provider);

    mockFetch.mockResolvedValueOnce(mockOk({ data: "ok" }));
    await client.get("/v2/test1");

    mockFetch.mockResolvedValueOnce(mockOk({ data: "ok" }));
    await client.get("/v2/test2");

    const opts1 = mockFetch.mock.calls[0][1] as RequestInit;
    const opts2 = mockFetch.mock.calls[1][1] as RequestInit;
    expect((opts1.headers as Record<string, string>).Authorization).toBe(
      "Bearer token-1"
    );
    expect((opts2.headers as Record<string, string>).Authorization).toBe(
      "Bearer token-2"
    );
  });

  it("still works with a plain string token", async () => {
    mockFetch.mockResolvedValueOnce(mockOk({ data: "ok" }));
    const client = new FreeAgentClient("static-token");
    await client.get("/v2/test");

    const opts = mockFetch.mock.calls[0][1] as RequestInit;
    expect((opts.headers as Record<string, string>).Authorization).toBe(
      "Bearer static-token"
    );
  });
});

describe("FreeAgentClient - path safety", () => {
  it("rejects absolute URLs that would override the base", async () => {
    mockFetch.mockResolvedValueOnce(mockOk({ data: "ok" }));
    const client = new FreeAgentClient("token");

    await expect(
      client.get("https://evil.com/steal")
    ).rejects.toThrow();
  });

  it("rejects paths with traversal sequences", async () => {
    mockFetch.mockResolvedValueOnce(mockOk({ data: "ok" }));
    const client = new FreeAgentClient("token");

    await expect(
      client.get("/contacts/../../users/me")
    ).rejects.toThrow();
  });

  it("allows normal API paths", async () => {
    mockFetch.mockResolvedValueOnce(mockOk({ data: "ok" }));
    const client = new FreeAgentClient("token");

    await client.get("/contacts/123");
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("api.freeagent.com");
    expect(url).toContain("/contacts/123");
  });
});

describe("FreeAgentClient - error handling", () => {
  it("throws FreeAgentApiError with parsed fields", async () => {
    mockFetch.mockResolvedValueOnce(
      mockError(400, { error: "invalid_param", message: "bad request" })
    );

    const client = new FreeAgentClient("token");
    try {
      await client.get("/v2/test");
      expect.fail("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(FreeAgentApiError);
      const err = e as FreeAgentApiError;
      expect(err.status).toBe(400);
      expect(err.errorCode).toBe("invalid_param");
    }
  });

  it("handles nested error format", async () => {
    mockFetch.mockResolvedValueOnce(
      mockError(422, {
        errors: { error: { message: "Contact is required" } },
      })
    );

    const client = new FreeAgentClient("token");
    try {
      await client.get("/v2/test");
      expect.fail("should have thrown");
    } catch (e) {
      const err = e as FreeAgentApiError;
      expect(err.status).toBe(422);
    }
  });

  it("returns safe fallback for malformed error body", async () => {
    mockFetch.mockResolvedValueOnce(mockError(500, "not json"));

    const client = new FreeAgentClient("token");
    try {
      await client.get("/v2/test");
      expect.fail("should have thrown");
    } catch (e) {
      const err = e as FreeAgentApiError;
      expect(err.errorCode).toBe("unknown");
      expect(err.message).not.toContain("not json");
    }
  });
});

describe("FreeAgentClient - getPage", () => {
  function mockPage(body: unknown, totalCount?: number): Response {
    const headers = new Headers();
    if (totalCount !== undefined) headers.set("X-Total-Count", String(totalCount));
    return {
      ok: true,
      status: 200,
      headers,
      text: async () => JSON.stringify(body),
    } as Response;
  }

  it("asks for the first page of 100 when no paging is given", async () => {
    mockFetch.mockResolvedValueOnce(mockPage({ contacts: [] }, 0));
    const client = new FreeAgentClient("token");
    await client.getPage("/contacts", { view: "active" });

    const url = new URL(mockFetch.mock.calls[0][0] as string);
    expect(url.searchParams.get("page")).toBe("1");
    expect(url.searchParams.get("per_page")).toBe("100");
    expect(url.searchParams.get("view")).toBe("active");
  });

  it("asks for the page and page size it is given", async () => {
    mockFetch.mockResolvedValueOnce(mockPage({ contacts: [] }, 0));
    const client = new FreeAgentClient("token");
    await client.getPage("/contacts", {}, 3, 10);

    const url = new URL(mockFetch.mock.calls[0][0] as string);
    expect(url.searchParams.get("page")).toBe("3");
    expect(url.searchParams.get("per_page")).toBe("10");
  });

  it("names the next page when the total runs past this page", async () => {
    mockFetch.mockResolvedValueOnce(mockPage({ bank_transactions: [{ id: 1 }] }, 47));
    const client = new FreeAgentClient("token");
    const result = await client.getPage("/bank_transactions", {}, 2, 10);

    expect(result).toEqual({
      bank_transactions: [{ id: 1 }],
      pagination: { page: 2, per_page: 10, total_count: 47, next_page: 3 },
    });
  });

  it("names no next page on the page that completes the set", async () => {
    mockFetch.mockResolvedValueOnce(mockPage({ bank_transactions: [] }, 47));
    const client = new FreeAgentClient("token");
    const result = await client.getPage("/bank_transactions", {}, 5, 10);

    expect(result.pagination).toEqual({ page: 5, per_page: 10, total_count: 47, next_page: null });
  });

  it("reports the total as unknown when FreeAgent sends none", async () => {
    mockFetch.mockResolvedValueOnce(mockPage({ users: [] }));
    const client = new FreeAgentClient("token");
    const result = await client.getPage("/users");

    expect(result.pagination).toEqual({ page: 1, per_page: 100, total_count: null, next_page: null });
  });
});
