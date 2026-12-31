// Pure helpers for stepping through the earlier answers of one reply.
export function stepVersion(position: number, total: number, by: -1 | 1): number {
  return Math.min(Math.max(position + by, 1), Math.max(total, 1));
}

export const versionTime = (at: string | null) => (at ? new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "time not recorded");

/** Text for the private export: the current answer first, then every earlier one exactly as written. */
export function exportReply(current: string, earlier: Array<{ content: string; writtenAt: string | null }>): string {
  if (earlier.length === 0) return current;
  return [current, ...earlier.map((e, i) => `[Earlier reply ${i + 1} of ${earlier.length}, ${versionTime(e.writtenAt)}]\n${e.content}`)].join("\n\n");
}
