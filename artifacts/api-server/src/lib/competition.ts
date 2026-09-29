import { asc, desc, eq } from "drizzle-orm";
import {
  db,
  DEFAULT_SETTINGS,
  entriesTable,
  settingsTable,
  snapshotsTable,
  type Entry,
  type Settings,
} from "@workspace/db";

export type RosterRow = {
  consultant: string;
  company: string;
  value: number;
};

export type ComputedPreviewEntry = RosterRow & {
  position: number;
  gapKm: number | null;
  movement: number;
  isNew: boolean;
};

export type ComputedPreview = {
  entries: ComputedPreviewEntry[];
  summary: {
    consultantCount: number;
    newCount: number;
    droppedCount: number;
    changedCount: number;
  };
  dropped: string[];
};

export async function getSettings(): Promise<Settings> {
  const [settings] = await db.select().from(settingsTable).where(eq(settingsTable.id, 1));
  if (!settings) {
    throw new Error("Competition settings have not been configured");
  }
  return settings;
}

// Production startup only ensures the single settings row exists. It never
// inserts consultants, booking values, snapshots or prizes. Placeholder
// fixtures live exclusively in the @workspace/scripts seed command.
export async function ensureSettings(): Promise<void> {
  const [settings] = await db.select().from(settingsTable).where(eq(settingsTable.id, 1));
  if (settings) return;
  await db.insert(settingsTable).values({ id: 1, ...DEFAULT_SETTINGS });
}

// Returns a message when publishing is not permitted, or null when the
// competition window is open. Callers must only proceed when the result is
// null OR the caller supplied an explicit close-window override.
export function competitionWindowMessage(settings: Settings): string | null {
  const now = Date.now();
  const opens = settings.opensAt.getTime();
  const closes = settings.closesAt.getTime();
  if (closes < now) {
    return "The competition has closed. Publishing is disabled unless you override it.";
  }
  if (opens > now) {
    return "The competition has not opened yet. Publishing is disabled unless you override it.";
  }
  return null;
}

export async function getLiveSnapshot(): Promise<{ snapshot: typeof snapshotsTable.$inferSelect | undefined; entries: Entry[] }> {
  const [snapshot] = await db.select().from(snapshotsTable).where(eq(snapshotsTable.isLive, true));
  if (!snapshot) {
    return { snapshot: undefined, entries: [] };
  }
  const entries = await db
    .select()
    .from(entriesTable)
    .where(eq(entriesTable.snapshotId, snapshot.id))
    .orderBy(asc(entriesTable.position));
  return { snapshot, entries };
}

export async function getPreviousSnapshots() {
  return db.select().from(snapshotsTable).orderBy(desc(snapshotsTable.publishedAt));
}

export async function computePreview(roster: RosterRow[], settings: Settings): Promise<ComputedPreview> {
  const { entries: liveEntries } = await getLiveSnapshot();
  const previousByKey = new Map(
    liveEntries.map((entry) => [`${entry.consultant}\u0000${entry.company}`, entry.position]),
  );
  const sorted = [...roster].sort((a, b) => b.value - a.value);
  const spread = sorted.length > 1 ? sorted[0].value - sorted[sorted.length - 1].value : 0;
  const perKm = spread / settings.routeKm;
  const entries = sorted.map((row, index) => {
    const key = `${row.consultant}\u0000${row.company}`;
    const previousPosition = previousByKey.get(key);
    const valueGap = index === 0 ? null : sorted[index - 1].value - row.value;
    return {
      ...row,
      position: index + 1,
      gapKm: valueGap === null ? null : spread === 0 ? 0 : Math.max(1, Math.round(valueGap / perKm)),
      movement: previousPosition === undefined ? 0 : previousPosition - (index + 1),
      isNew: previousPosition === undefined,
    };
  });
  const actualDropped = liveEntries
    .filter((entry) => !sorted.some((row) => row.consultant === entry.consultant && row.company === entry.company))
    .map((entry) => entry.consultant);
  return {
    entries,
    dropped: actualDropped,
    summary: {
      consultantCount: entries.length,
      newCount: entries.filter((entry) => entry.isNew).length,
      droppedCount: actualDropped.length,
      changedCount: entries.filter((entry) => !entry.isNew && entry.movement !== 0).length,
    },
  };
}

// The field is grouped into fixed position tiers instead of distance packs:
// the leader stands alone, then the rest of the podium, the top ten and
// everyone behind. Entries must already be sorted by position ascending.
export function buildTierPacks<T extends { position: number }>(entries: T[]): Array<{ name: string; entries: T[] }> {
  const packs: Array<{ name: string; entries: T[] }> = [];
  if (entries.length === 0) return packs;
  packs.push({ name: "Out on their own", entries: [entries[0]] });
  const podium = entries.slice(1, 3);
  if (podium.length > 0) packs.push({ name: "Top 3", entries: podium });
  const topTen = entries.slice(3, 10);
  if (topTen.length > 0) packs.push({ name: "Top 10", entries: topTen });
  const rest = entries.slice(10);
  if (rest.length > 0) packs.push({ name: "The rest of the field", entries: rest });
  return packs;
}

export function isoDateLabel(value: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Africa/Johannesburg",
  }).format(value);
}

export function publicEntry(
  entry: Pick<ComputedPreviewEntry, "position" | "consultant" | "company" | "gapKm" | "movement" | "isNew">,
  extra: { backKm: number; xPct: number; history: Array<number | null> },
) {
  return {
    position: entry.position,
    consultant: entry.consultant,
    company: entry.company,
    gapKm: entry.gapKm,
    backKm: extra.backKm,
    xPct: extra.xPct,
    movement: entry.movement,
    isNew: entry.isNew,
    history: extra.history,
  };
}