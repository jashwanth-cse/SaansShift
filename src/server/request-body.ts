/** Bounded request decoding; neither household values nor parsing errors are logged. */
export class RequestBodyError extends Error {
  /** HTTP status and a deliberately non-sensitive client-facing message. */
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "RequestBodyError";
  }
}

async function readBoundedBody(request: Request, maxBytes: number): Promise<string> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        // Cancellation failures do not change the authoritative size rejection.
        void reader.cancel().catch(() => undefined);
        throw new RequestBodyError(413, "Payload too large");
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks, totalBytes).toString("utf8");
  } finally {
    reader.releaseLock();
  }
}

/** Decode JSON without buffering more than maxBytes, even for chunked requests. */
export async function readRequestJson(request: Request, maxBytes: number): Promise<unknown> {
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (declaredLength > maxBytes) throw new RequestBodyError(413, "Payload too large");
  let body: string;
  try {
    body = await readBoundedBody(request, maxBytes);
  } catch (error) {
    if (error instanceof RequestBodyError) throw error;
    throw new RequestBodyError(400, "Invalid request body");
  }
  try {
    return JSON.parse(body) as unknown;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new RequestBodyError(400, "Malformed JSON");
  }
}
