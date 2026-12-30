import { db } from "@/lib/server/api.server";
import { colorsField, readColors } from "@/lib/item-colors";
import { pageProfile, readProfileStore, withProfileStore, type Profile, type ProfileStore } from "@/lib/profiles";
import { parseSettings } from "@/lib/settings-shared";

export async function loadProfiles(userId: string): Promise<ProfileStore> {
  const row = await db().userSettings.findUnique({ where: { userId } });
  return readProfileStore(row?.data);
}

/** Change the Profile 2 ids without touching the user's theme settings. */
export async function updateProfiles(userId: string, change: (store: ProfileStore) => ProfileStore) {
  await db().$transaction(async (tx) => {
    const row = await tx.userSettings.findUnique({ where: { userId } });
    const before = readProfileStore(row?.data);
    const next = change(before);
    if (JSON.stringify(next) === JSON.stringify(before)) return;
    const data = withProfileStore({ ...parseSettings(row?.data ?? {}), ...colorsField(readColors(row?.data)) }, next);
    await tx.userSettings.upsert({ where: { userId }, create: { userId, data }, update: { data } });
  });
}

/** The profile a note is in now, following the notes it sits inside. */
export async function currentPageProfile(userId: string, id: string): Promise<Profile> {
  const second = new Set((await loadProfiles(userId)).pages);
  if (!second.size) return 1;
  const parentOf = new Map<string, string | null>();
  for (let at: string | null = id; at && !parentOf.has(at); ) {
    const page: { parentId: string | null } | null = await db().page.findFirst({
      where: { id: at, userId },
      select: { parentId: true },
    });
    parentOf.set(at, page?.parentId ?? null);
    at = page?.parentId ?? null;
  }
  return pageProfile(id, parentOf, second);
}
