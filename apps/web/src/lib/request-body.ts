export class BodyReadError extends Error {
  constructor(public readonly code: string, public readonly status: number) { super(code); }
}

/** Bound bytes before decoding, including requests without Content-Length. */
export async function readBoundedBody(request: Request, limit: number, timeoutMs = 10000): Promise<Uint8Array> {
  if (Number(request.headers.get("content-length") || 0) > limit)
    throw new BodyReadError("REQUEST_TOO_LARGE", 413);
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failed = false;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new BodyReadError("REQUEST_TIMEOUT", 408)), timeoutMs);
  });
  try {
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const next = await Promise.race([reader.read(), deadline]);
      if (next.done) break;
      size += next.value.byteLength;
      if (size > limit) throw new BodyReadError("REQUEST_TOO_LARGE", 413);
      chunks.push(next.value);
    }
    const result = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.byteLength; }
    return result;
  } catch (error) {
    failed = true;
    void reader.cancel().catch(() => undefined);
    throw error instanceof BodyReadError ? error : new BodyReadError("INVALID_REQUEST", 400);
  } finally {
    clearTimeout(timer);
    if (!failed) reader.releaseLock();
  }
}
