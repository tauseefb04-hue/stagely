export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly provider: string,
    public readonly status?: number,
    /** True when retrying the same request might succeed (rate limit, 5xx, network). */
    public readonly retryable = false,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

/** The model returned no usable image (safety block, refusal, empty response). Counts as a failed attempt. */
export class NoImageError extends ProviderError {
  constructor(provider: string, reason: string) {
    super(`${provider} returned no image: ${reason}`, provider, undefined, false);
    this.name = "NoImageError";
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * fetch() with a timeout and exponential backoff on 408/409/429/5xx and network errors.
 * Honors Retry-After when present.
 */
export async function fetchWithRetry(
  provider: string,
  url: string,
  init: RequestInit,
  opts: { retries?: number; timeoutMs?: number } = {},
): Promise<Response> {
  const retries = opts.retries ?? 3;
  const timeoutMs = opts.timeoutMs ?? 180_000;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
      if (res.ok) return res;
      const body = await res.text().catch(() => "");
      const retryable = [408, 409, 429, 500, 502, 503, 504, 529].includes(res.status);
      const err = new ProviderError(
        `${provider} HTTP ${res.status}: ${body.slice(0, 500)}`,
        provider,
        res.status,
        retryable,
      );
      if (!retryable || attempt === retries) throw err;
      lastErr = err;
      const retryAfter = Number(res.headers.get("retry-after"));
      await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : backoff(attempt));
    } catch (err) {
      if (err instanceof ProviderError && !err.retryable) throw err;
      if (attempt === retries) {
        throw err instanceof ProviderError
          ? err
          : new ProviderError(`${provider} request failed: ${(err as Error).message}`, provider, undefined, true);
      }
      lastErr = err;
      await sleep(backoff(attempt));
    }
  }
  throw lastErr;
}

function backoff(attempt: number) {
  return Math.min(30_000, 1000 * 2 ** attempt) + Math.floor(Math.random() * 500);
}

/** Extracts the first JSON object from a model's text response (tolerates ``` fences). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1]! : text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("No JSON object in model response");
  return JSON.parse(candidate.slice(start, end + 1));
}
