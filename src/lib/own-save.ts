import { api } from "@/lib/api-client";

/** JSON text with sorted keys, so the same content compares equal whatever order the server sends. */
export function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
}

/**
 * After a 409: when an earlier save of ours never got its answer (phone app closed mid-save), that save
 * may itself have moved the version on. Returns the server's version if its copy is exactly what we sent,
 * otherwise null, which means a real conflict.
 */
export async function versionOfOwnSave<T extends { version: number }>(
  path: string,
  sent: object | null,
  pick: (server: T) => object,
): Promise<number | null> {
  if (!sent) return null;
  try {
    const server = await api<T>(path);
    return stableJson(pick(server)) === stableJson(sent) ? server.version : null;
  } catch {
    return null;
  }
}
