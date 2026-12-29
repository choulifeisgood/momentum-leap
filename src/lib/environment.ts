/** Preview classification selects a release, never grants access. */
export function releaseEnvironment(hostname: string): "preview" | "published" {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") return "preview";
  if (host.endsWith(".lovableproject.com") || host.endsWith(".lovableproject-dev.com")) return "preview";
  const suffix = /\.(lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(host);
  if (!suffix) return "published";
  const first = host.split(".")[0] ?? "";
  if (/^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(first)) return "preview";
  if (/^project--[a-z0-9-]+-dev$/.test(first)) return "preview";
  if (/^live--[0-9a-f-]{36}(?:-thr[_-][a-z0-9]+)?$/.test(first) && host.split(".").length === 4) return "preview";
  return "published";
}
