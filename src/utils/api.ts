export async function readJsonSafe(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  if (!text) return {};
  const trimmed = text.trim();
  if (trimmed.startsWith('<')) {
    if (res.status === 413) {
      return {
        error: 'Upload payload was too large for the server. Please try fewer items or a smaller photo.',
      };
    }
    return {
      error: `Server returned an unexpected HTML response (HTTP ${res.status}). Please retry.`,
    };
  }
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    return {
      error: res.ok
        ? 'Received an invalid response format from server.'
        : `Request failed (HTTP ${res.status}).`,
    };
  }
}

function unwrapErrorMessage(raw: unknown, fallbackError: string): string {
  if (typeof raw !== 'string' || !raw.trim()) return fallbackError;
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: { message?: string }; message?: string };
      if (parsed?.error?.message) return parsed.error.message;
      if (parsed?.message) return parsed.message;
    } catch {
      // fall through to raw text
    }
  }
  return trimmed;
}

export async function expectJson<T>(res: Response, fallbackError: string): Promise<T> {
  const data = await readJsonSafe(res);
  if (!res.ok) {
    throw new Error(unwrapErrorMessage(data.error, fallbackError));
  }
  return data as unknown as T;
}
