import { EventEmitter } from "node:events";
import https from "node:https";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchCityForecast,
  MAX_UPSTREAM_BYTES,
  resetForecastCacheForTests,
} from "@/server/forecast";
import { ipv4HttpsGet } from "@/server/forecast-transport";

class FakeHttpResponse extends EventEmitter {
  statusCode: number;
  headers: Record<string, string>;
  constructor(statusCode: number, headers: Record<string, string> = {}) {
    super();
    this.statusCode = statusCode;
    this.headers = headers;
  }
}

class FakeClientRequest extends EventEmitter {
  destroy(err?: Error) {
    if (err) this.emit("error", err);
    this.emit("close");
    return this;
  }
}

describe("Forecast IPv4 HTTPS transport & in-flight deduplication", () => {
  beforeEach(() => {
    resetForecastCacheForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it.each([204, 205, 304])(
    "handles upstream bodyless HTTP %s without an uncaught exception",
    async (status) => {
      vi.spyOn(https, "get").mockImplementation(((
        _url: unknown,
        _opts: unknown,
        callback: unknown,
      ) => {
        const request = new FakeClientRequest();
        queueMicrotask(() => {
          const response = new FakeHttpResponse(status);
          (callback as (r: FakeHttpResponse) => void)(response);
          response.emit("end");
        });
        return request as unknown as ReturnType<typeof https.get>;
      }) as typeof https.get);
      expect((await fetchCityForecast("delhi")).mode).toBe("unavailable");
    },
  );

  it.each(["error", "aborted"])("maps response %s to an unavailable snapshot", async (event) => {
    vi.spyOn(https, "get").mockImplementation(((
      _url: unknown,
      _opts: unknown,
      callback: unknown,
    ) => {
      const request = new FakeClientRequest();
      queueMicrotask(() => {
        const response = new FakeHttpResponse(200);
        (callback as (r: FakeHttpResponse) => void)(response);
        response.emit(event, new Error("secret upstream failure"));
      });
      return request as unknown as ReturnType<typeof https.get>;
    }) as typeof https.get);
    const snapshot = await fetchCityForecast("delhi");
    expect(snapshot.mode).toBe("unavailable");
    expect(snapshot.reason).not.toContain("secret");
  });

  it("does not open a socket for an already-aborted request", async () => {
    const spy = vi.spyOn(https, "get");
    await expect(
      ipv4HttpsGet("https://example.invalid", { signal: AbortSignal.abort() }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("aborts a stalled upstream request at its configured deadline", async () => {
    vi.useFakeTimers();
    const request = new FakeClientRequest();
    const destroy = vi.spyOn(request, "destroy");
    vi.spyOn(https, "get").mockReturnValue(request as unknown as ReturnType<typeof https.get>);
    const result = fetchCityForecast("delhi", { timeoutMs: 100 });
    await vi.advanceTimersByTimeAsync(100);
    expect((await result).mode).toBe("unavailable");
    expect((await result).reason).toContain("timed out");
    expect(destroy).toHaveBeenCalledOnce();
  });

  it("deduplicates concurrent default HTTPS forecast requests and handles valid JSON", async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const payload = JSON.stringify({
      hourly: {
        time: [nowSec, nowSec + 3600],
        pm2_5: [120, 60],
        us_aqi: [180, 90],
      },
    });

    const spy = vi.spyOn(https, "get").mockImplementation(((
      _url: unknown,
      _opts: unknown,
      cb: unknown,
    ) => {
      const req = new FakeClientRequest();
      const res = new FakeHttpResponse(200);
      queueMicrotask(() => {
        (cb as (r: FakeHttpResponse) => void)(res);
        res.emit("data", Buffer.from(payload, "utf8"));
        res.emit("end");
      });
      return req as unknown as ReturnType<typeof https.get>;
    }) as typeof https.get);

    const [a, b] = await Promise.all([fetchCityForecast("lucknow"), fetchCityForecast("lucknow")]);

    expect(a.mode).toBe("fresh");
    expect(b.mode).toBe("fresh");
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("aborts upstream responses exceeding Content-Length or 512 KB chunk byte limits", async () => {
    vi.spyOn(https, "get").mockImplementation(((_url: unknown, _opts: unknown, cb: unknown) => {
      const req = new FakeClientRequest();
      const res = new FakeHttpResponse(200, {
        "content-length": String(MAX_UPSTREAM_BYTES + 100),
      });
      queueMicrotask(() => {
        (cb as (r: FakeHttpResponse) => void)(res);
      });
      return req as unknown as ReturnType<typeof https.get>;
    }) as typeof https.get);

    const headerOversized = await fetchCityForecast("chennai", { bypassFreshCache: true });
    expect(headerOversized.mode).toBe("unavailable");

    vi.restoreAllMocks();
    vi.spyOn(https, "get").mockImplementation(((_url: unknown, _opts: unknown, cb: unknown) => {
      const req = new FakeClientRequest();
      const res = new FakeHttpResponse(200);
      queueMicrotask(() => {
        (cb as (r: FakeHttpResponse) => void)(res);
        res.emit("data", Buffer.alloc(MAX_UPSTREAM_BYTES + 16, 65));
      });
      return req as unknown as ReturnType<typeof https.get>;
    }) as typeof https.get);

    const chunkOversized = await fetchCityForecast("gurugram", { bypassFreshCache: true });
    expect(chunkOversized.mode).toBe("unavailable");
  });
});
