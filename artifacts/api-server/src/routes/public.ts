import { Router, type IRouter } from "express";
import { asc, eq } from "drizzle-orm";
import { GetContactResponse, GetPrizesResponse, GetStandingsResponse, GetTermsResponse } from "@workspace/api-zod";
import { db, entriesTable, prizesTable, snapshotsTable } from "@workspace/db";
import {
  getLiveSnapshot,
  getPreviousSnapshots,
  getSettings,
  isoDateLabel,
  packName,
  publicEntry,
} from "../lib/competition";

const router: IRouter = Router();

router.get("/standings", async (req, res): Promise<void> => {
  const settings = await getSettings();
  const { snapshot, entries } = await getLiveSnapshot();
  res.setHeader("Cache-Control", "public, max-age=60, s-maxage=60");
  if (!snapshot || entries.length === 0) {
    res.json(
      GetStandingsResponse.parse({
        updatedLabel: settings.updatedLabel,
        cadence: settings.cadenceLabel,
        opensAt: settings.opensAt,
        closesAt: settings.closesAt,
        contactEmail: settings.contactEmail,
        legendBody: settings.legendBody,
        consultantCount: 0,
        agencyCount: 0,
        tightestFight: null,
        biggestClimber: null,
        packs: [],
      }),
    );
    return;
  }

  const snapshots = await getPreviousSnapshots();
  const snapshotIds = snapshots.slice(0, 5).map((item) => item.id);
  const historicEntries = snapshotIds.length > 1
    ? await db.select().from(entriesTable).where(eq(entriesTable.snapshotId, snapshotIds[1]))
    : [];
  const historicRows = await Promise.all(
    snapshotIds.map(async (snapshotId) => ({
      snapshotId,
      entries: await db.select().from(entriesTable).where(eq(entriesTable.snapshotId, snapshotId)),
    })),
  );
  const previousByKey = new Map(
    historicEntries.map((entry) => [`${entry.consultant}\u0000${entry.company}`, entry.position]),
  );
  const values = entries.map((entry) => Number(entry.value));
  const spread = values[0] - values[values.length - 1];
  const perKm = spread / settings.routeKm;
  const entriesWithExtras = entries.map((entry, index) => {
    const key = `${entry.consultant}\u0000${entry.company}`;
    const previousPosition = previousByKey.get(key);
    const history = historicRows
      .slice()
      .reverse()
      .flatMap((row) => row.entries.filter((item) => `${item.consultant}\u0000${item.company}` === key).map((item) => item.position));
    const gapKm = index === 0 ? null : spread === 0 ? 0 : Math.max(1, Math.round((values[index - 1] - values[index]) / perKm));
    return {
      position: entry.position,
      consultant: entry.consultant,
      company: entry.company,
      gapKm,
      backKm: spread === 0 ? 0 : Math.round((values[0] - values[index]) / perKm),
      xPct: spread === 0 ? 100 : 8 + 92 * (1 - (values[0] - values[index]) / spread),
      movement: previousPosition === undefined ? 0 : previousPosition - entry.position,
      isNew: previousPosition === undefined,
      history,
    };
  });
  const packGroups: Array<typeof entriesWithExtras> = [];
  let current: typeof entriesWithExtras = [];
  for (const entry of entriesWithExtras) {
    if (current.length === 0 || entry.gapKm === null || entry.gapKm <= settings.packKm) {
      current.push(entry);
    } else {
      packGroups.push(current);
      current = [entry];
    }
  }
  if (current.length > 0) packGroups.push(current);

  const tightest = entriesWithExtras.slice(1).reduce<{ a: string; b: string; km: number } | null>((best, entry, index) => {
    const km = entry.gapKm ?? 0;
    const candidate = { a: entriesWithExtras[index].consultant, b: entry.consultant, km };
    return !best || km < best.km ? candidate : best;
  }, null);
  const biggest = entriesWithExtras.reduce<{ name: string; places: number } | null>((best, entry) => {
    return entry.movement > 0 && (!best || entry.movement > best.places)
      ? { name: entry.consultant, places: entry.movement }
      : best;
  }, null);
  const packs = packGroups.map((group, index) => ({
    name: spread === 0 ? "All square" : packName(index, group.length, entriesWithExtras.length, group[0]?.gapKm ?? null),
    count: group.length,
    entries: group.map((entry) => publicEntry(entry, { backKm: entry.backKm, xPct: entry.xPct, history: entry.history })),
  }));
  res.json(
    GetStandingsResponse.parse({
      updatedLabel: isoDateLabel(snapshot.publishedAt),
      cadence: settings.cadenceLabel,
      opensAt: settings.opensAt,
      closesAt: settings.closesAt,
      contactEmail: settings.contactEmail,
      legendBody: settings.legendBody,
      consultantCount: entries.length,
      agencyCount: new Set(entries.map((entry) => entry.company)).size,
      tightestFight: tightest,
      biggestClimber: biggest,
      packs,
    }),
  );
});

router.get("/prizes", async (_req, res): Promise<void> => {
  const prizes = await db.select().from(prizesTable).orderBy(asc(prizesTable.sortOrder));
  res.json(GetPrizesResponse.parse(prizes));
});

router.get("/contact", async (_req, res): Promise<void> => {
  const settings = await getSettings();
  res.json(GetContactResponse.parse({ contactEmail: settings.contactEmail }));
});

router.get("/terms", async (_req, res): Promise<void> => {
  const settings = await getSettings();
  res.json(GetTermsResponse.parse({ terms: settings.terms }));
});

export default router;