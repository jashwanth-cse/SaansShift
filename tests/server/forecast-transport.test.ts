import { EventEmitter } from "node:events";
import https from "node:https";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchCityForecast,
  MAX_UPSTREAM_BYTES,
  resetForecastCacheForTests,
} from "@/server/forecast";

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
