import { getRequest } from "@tanstack/react-start/server";
import { releaseEnvironment } from "@/lib/environment";
/** Derived from the actual request URL, never a forwarded header or UI toggle. */
export function currentEnvironment() {
  return releaseEnvironment(new URL(getRequest().url).hostname);
}
