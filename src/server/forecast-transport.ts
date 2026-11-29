/** IPv4 transport with bounded memory and explicit response-stream failure handling. */
import https from "node:https";
import type { ClientRequest, IncomingMessage } from "node:http";

/** Hard byte limit applied to upstream forecast responses to guard memory. */
export const MAX_UPSTREAM_BYTES = 512 * 1024;
const BODYLESS_STATUSES = new Set([204, 205, 304]);

function collectResponse(
  response: IncomingMessage,
  request: ClientRequest,
  resolve: (value: Response) => void,
  reject: (reason: Error) => void,
): void {
  response.on("error", reject);
  response.on("aborted", () => reject(new Error("Upstream forecast response interrupted")));
  const declaredLength = Number(response.headers["content-length"] ?? "0");
  if (declaredLength > MAX_UPSTREAM_BYTES) {
    request.destroy(new Error("Upstream forecast payload exceeded byte limit"));
    return;
  }
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  response.on("data", (chunk: Buffer) => {
    totalBytes += chunk.length;
    if (totalBytes > MAX_UPSTREAM_BYTES) {
      request.destroy(new Error("Upstream forecast payload exceeded byte limit"));
      return;
    }
    chunks.push(chunk);
  });
  response.on("end", () => {
    if (totalBytes > MAX_UPSTREAM_BYTES) return;
    const status = response.statusCode ?? 502;
    if (status < 200 || status > 599) {
      reject(new Error("Invalid upstream forecast status"));
      return;
    }
    const body = BODYLESS_STATUSES.has(status)
      ? null
      : Buffer.concat(chunks, totalBytes).toString("utf8");
    resolve(new Response(body, { status, headers: { "Content-Type": "application/json" } }));
  });
}

/** Fetch provider JSON without redirects; abort and stream errors settle the promise. */
export function ipv4HttpsGet(input: string | URL, init?: RequestInit): Promise<Response> {
  return new Promise((resolve, reject) => {
    const signal = init?.signal;
    const abortError = () => new DOMException("The operation was aborted", "AbortError");
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const request = https.get(
      input,
      { family: 4, headers: { Accept: "application/json" } },
      (response) => collectResponse(response, request, resolve, reject),
    );
    const onAbort = () => {
      request.destroy(abortError());
      reject(abortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    const cleanup = () => signal?.removeEventListener("abort", onAbort);
    request.on("error", (error) => {
      cleanup();
      reject(error);
    });
    request.on("close", cleanup);
  });
}
