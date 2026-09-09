import { and, asc, desc, eq } from "drizzle-orm";
import {
  db,
  entriesTable,
  prizesTable,
  settingsTable,
  snapshotsTable,
  type Entry,
  type Settings,
} from "@workspace/db";

export const DEFAULT_LEGEND =
  "No booking values appear anywhere on this page, not yours and not anyone else's. Your marker sits on the road according to how far you are from the consultant out front.\n\nThe figure on the right is the distance to the one place directly ahead of you. Where markers bunch together, that stretch of road is a real fight.";

export const seedRoster = [
  ["Sarah Nkosi", "Wilderness Safaris", 1842500],
  ["James Whitfield", "Cape Concierge Travel", 1798000],
  ["Amina Patel", "Indaba Destination Services", 1602300],
  ["Thabo Molefe", "Southern Cross DMC", 1204750],
  ["Claire Duvenage", "Atelier Africa", 1168400],
  ["Michael Brennan", "Rhino Africa", 921600],
  ["Lindiwe Dlamini", "Go2Africa", 884200],
  ["Peter Vogel", "African Portfolio", 640900],
  ["Nadia Sharif", "Timbuktu Travel", 612500],
  ["Grant Oosthuizen", "Jenman African Safaris", 438100],
  ["Rebecca Adeyemi", "Extraordinary Journeys", 361400],
  ["Daniel Kruger", "Springbok Atlas", 287900],
] as const;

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
    throw new Error("Competition settings have not been seeded");
  }
  return settings;
}

export async function ensureSeedData(): Promise<void> {
  const [settings] = await db.select().from(settingsTable).where(eq(settingsTable.id, 1));
  if (!settings) {
    await db.insert(settingsTable).values({
      id: 1,
      routeKm: 1600,
      packKm: 130,
      opensAt: new Date("2026-09-01T00:00:00+02:00"),
      closesAt: new Date("2027-08-31T23:59:59+02:00"),
      cadenceLabel: "Refreshed monthly",
      updatedLabel: "28 August 2026",
      contactEmail: "hello@travelblack.co.za",
      legendBody: DEFAULT_LEGEND,
      terms: [
        "The competition runs from 1 September 2026 to 31 August 2027.",
        "Standings are refreshed once each month after confirmed bookings are reconciled.",
        "Only confirmed bookings count towards a consultant's position.",
        "Travel Black may review and correct entries where booking details change.",
        "Prizes are subject to final confirmation and the published competition terms.",
        "Questions about a position should be directed to your Travel Black contact.",
      ],
    });
  }

  const snapshots = await db.select().from(snapshotsTable).orderBy(asc(snapshotsTable.publishedAt));
  if (snapshots.length > 0) {
    return;
  }

  const shuffleOrders = [
    [2, 0, 1, 3, 4, 6, 5, 7, 8, 10, 9, 11],
    [1, 2, 0, 4, 3, 5, 7, 6, 8, 9, 11, 10],
    [0, 1, 3, 2, 5, 4, 6, 8, 7, 10, 9, 11],
    [0, 1, 2, 3, 4, 5, 6, 7, 9, 8, 10, 11],
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  ];
  const dates = [
    "2026-04-28T09:00:00+02:00",
    "2026-05-28T09:00:00+02:00",
    "2026-06-28T09:00:00+02:00",
    "2026-07-28T09:00:00+02:00",
    "2026-08-28T09:00:00+02:00",
  ];

  await db.transaction(async (tx) => {
    for (let i = 0; i < shuffleOrders.length; i += 1) {
      const order = shuffleOrders[i];
      const sorted = order.map((index) => seedRoster[index]);
      const [snapshot] = await tx
        .insert(snapshotsTable)
        .values({
          label: i === shuffleOrders.length - 1 ? "28 August 2026" : dates[i].slice(0, 10),
          publishedAt: new Date(dates[i]),
          isLive: i === shuffleOrders.length - 1,
          createdBy: "seed",
        })
        .returning();
      if (!snapshot) {
        throw new Error("Could not create seed snapshot");
      }
      await tx.insert(entriesTable).values(
        sorted.map((row, index) => ({
          snapshotId: snapshot.id,
          consultant: row[0],
          company: row[1],
          value: String(row[2]),
          position: index + 1,
        })),
      );
    }
    await tx.insert(prizesTable).values([
      {
        rankLabel: "01",
        tierLabel: "Grand prize",
        title: "Two tickets to Mauritius",
        detail: "Return flights for two.",
        isDraft: false,
        sortOrder: 1,
      },
      {
        rankLabel: "02",
        tierLabel: "Runner up",
        title: "To be confirmed",
        detail: "Placeholder until signed off.",
        isDraft: true,
        sortOrder: 2,
      },
      {
        rankLabel: "03",
        tierLabel: "Third place",
        title: "To be confirmed",
        detail: "Placeholder until signed off.",
        isDraft: true,
        sortOrder: 3,
      },
    ]);
  });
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

export function packName(index: number, count: number, total: number, gapKm: number | null): string {
  if (total === 1) return "All square";
  if (count === 1) return index === 0 ? "Out on their own" : "Running alone";
  if (index === total - count) return "The back of the field";
  return ["The lead pack", "The chasing pack", "The midfield", "The chase group", "Still in the hunt", "Running together"][index] ?? "Running together";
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
  extra: { backKm: number; xPct: number; history: number[] },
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