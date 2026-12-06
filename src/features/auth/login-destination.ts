const localOrigin = "https://ward.test";
const reservedPath = /^\/(?:login|auth|api|_serverFn)(?:\/|$)/i;
const invalidCharacters = /[\\\u0000-\u0020\u007f]/u;

export function loginDestination(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 2048 || !value.startsWith("/") ||
    value.startsWith("//") || invalidCharacters.test(value)) return undefined;

  try {
    const url = new URL(value, localOrigin);
    const path = decodeURIComponent(url.pathname);
    if (url.origin !== localOrigin || path.startsWith("//") || invalidCharacters.test(path) || reservedPath.test(path)) {
      return undefined;
    }
    return url.pathname + url.search + url.hash;
  } catch {
    return undefined;
  }
}
