import "./env";
import { eq } from "drizzle-orm";
import {
  db,
  DEFAULT_SETTINGS,
  entriesTable,
  ensureCompetition,
  importRowsTable,
  importsTable,
  linkLiveSnapshot,
  prizesTable,
  settingsTable,
  snapshotsTable,
  upsertRosterIdentity,
} from "@workspace/db";

const seedRoster: ReadonlyArray<readonly [consultant: string, company: string, value: number]> = [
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

const snapshots = [
  { date: "2026-04-28T09:00:00+02:00", order: [2, 0, 1, 3, 4, 6, 5, 7, 8, 10, 9, 11] },
  { date: "2026-05-28T09:00:00+02:00", order: [1, 2, 0, 4, 3, 5, 7, 6, 8, 9, 11, 10] },
  { date: "2026-06-28T09:00:00+02:00", order: [0, 1, 3, 2, 5, 4, 6, 8, 7, 10, 9, 11] },
  { date: "2026-07-28T09:00:00+02:00", order: [0, 1, 2, 3, 4, 5, 6, 7, 9, 8, 10, 11] },
  { date: "2026-08-28T09:00:00+02:00", order: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
];

const prizes = [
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
];

if (process.env.NODE_ENV === "production") {
  console.error("Refusing to seed placeholder data in production (NODE_ENV=production).");
  process.exit(1);
}

if (process.env.SEED_PLACEHOLDER !== "true") {
  console.error(
    "Placeholder seeding is opt-in. Run with SEED_PLACEHOLDER=true, e.g." +
      "\n  pnpm --filter @workspace/scripts seed:placeholder",
  );
  process.exit(1);
}

async function seedPlaceholder(): Promise<void> {
  const [settings] = await db.select().from(settingsTable).where(eq(settingsTable.id, 1));
  if (!settings) {
    await db.insert(settingsTable).values({ id: 1, ...DEFAULT_SETTINGS });
    console.log("Seeded the single settings row.");
  }

  const existing = await db.select({ id: snapshotsTable.id }).from(snapshotsTable).limit(1);
  if (existing.length > 0) {
    console.error(
      "Refusing to seed: the database already contains snapshots. " +
        "Placeholder fixtures only target an empty board." +
        "\nClear seed-created data first if needed: pnpm --filter @workspace/scripts seed:clear",
    );
    process.exit(1);
  }

  await db.transaction(async (tx) => {
    const competition = await ensureCompetition(tx);
    const identities = new Map<number, { consultantId: number; agencyId: number }>();
    for (const [consultant, company] of seedRoster) {
      const identity = await upsertRosterIdentity(tx, consultant, company);
      seedRoster.forEach((row, index) => {
        if (row[0] === consultant && row[1] === company) identities.set(index, identity);
      });
    }

    for (let i = 0; i < snapshots.length; i += 1) {
      const { date, order } = snapshots[i];
      const [snapshot] = await tx
        .insert(snapshotsTable)
        .values({
          label: date.slice(0, 10),
          publishedAt: new Date(date),
          isLive: i === snapshots.length - 1,
          createdBy: "seed",
        })
        .returning();
      if (!snapshot) {
        throw new Error("Could not create seed snapshot");
      }
      const [importRow] = await tx
        .insert(importsTable)
        .values({
          competitionId: competition.id,
          sourceType: "manual",
          reportingPeriod: snapshot.label,
          importedBy: "seed",
          rowCount: order.length,
        })
        .returning({ id: importsTable.id });
      if (!importRow) {
        throw new Error("Could not create seed import");
      }
      await tx.insert(importRowsTable).values(
        order.map((index, position) => {
          const [, , value] = seedRoster[index];
          const identity = identities.get(index);
          if (!identity) throw new Error(`Missing identity for roster index ${index}`);
          return {
            importId: importRow.id,
            consultantId: identity.consultantId,
            agencyId: identity.agencyId,
            value: String(value),
            sourceRowNumber: position + 1,
          };
        }),
      );
      await tx.insert(entriesTable).values(
        order.map((index, position) => {
          const [consultant, company, value] = seedRoster[index];
          const identity = identities.get(index);
          if (!identity) throw new Error(`Missing identity for roster index ${index}`);
          return {
            snapshotId: snapshot.id,
            consultantId: identity.consultantId,
            agencyId: identity.agencyId,
            consultant,
            company,
            value: String(value),
            position: position + 1,
          };
        }),
      );
      if (snapshot.isLive) {
        await linkLiveSnapshot(tx, snapshot.id);
      }
    }
    await tx.insert(prizesTable).values(prizes);
  });

  console.log(
    `Seeded ${snapshots.length} placeholder snapshots, ` +
      `${snapshots.length * seedRoster.length} entries and ${prizes.length} placeholder prizes.`,
  );
  console.log("These rows are marked createdBy='seed' and are safe to clear.");
}

seedPlaceholder().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});