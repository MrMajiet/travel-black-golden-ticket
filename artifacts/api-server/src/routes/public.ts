import { Router, type IRouter } from "express";
import { asc, eq } from "drizzle-orm";
import { GetContactResponse, GetPrizesResponse, GetStandingsResponse, GetTermsResponse } from "@workspace/api-zod";
import { db, entriesTable, prizesTable, snapshotsTable } from "@workspace/db";
import {
  buildTierPacks,
  getLiveSnapshot,
  getPreviousSnapshots,
  getSettings,
  isoDateLabel,
  publicEntry,
} from "../lib/competition";
import { publicReadLimiter } from "../lib/public-rate-limit";

const router: IRouter = Router();

// Cacheable public reads, but nothing stops a single client hammering them.
// Scoped by path rather than by router: every router here is mounted on the
// same parent without a path, so a bare `router.use()` would also run for
// admin and import requests and share their budget.
const PUBLIC_READ_PATHS = ["/standings", "/contact", "/prizes", "/terms"];

router.use((req, res, next) => {
  const path = req.path.replace(/\/+$/, "") || "/";
  if (!PUBLIC_READ_PATHS.includes(path)) {
    next();
    return;
  }
  publicReadLimiter(req, res, next);
});

router.get("/standings", async (req, res): Promise<void> => {
  const settings = await getSettings();
  const { snapshot, entries } = await getLiveSnapshot();
  res.setHeader("Cache-Control", "public, max-age=60, s-maxage=60");
  if (!snapshot || entries.length === 0) {
    res.json(
      GetStandingsResponse.parse({
        updatedLabel: settings.updatedLabel,
        reportingPeriod: settings.updatedLabel,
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

  // The five most recent updates, oldest first. Positions are aligned to this
  // fixed window and left null wherever the consultant was not on the board,
  // so the chart never bridges a change that never happened. The board's date
  // axis is not derived from these snapshots: it comes from the live
  // snapshot's own reporting period, so only the latest import dates itself.
  const window = (await getPreviousSnapshots()).slice(0, 5).reverse();
  const windowRows = await Promise.all(
    window.map(async (item) => {
      const rows = await db.select().from(entriesTable).where(eq(entriesTable.snapshotId, item.id));
      return new Map(rows.map((row) => [`${row.consultant}\u0000${row.company}`, row.position]));
    }),
  );
  const previousByKey = windowRows.at(-2) ?? new Map<string, number>();
  const values = entries.map((entry) => Number(entry.value));
  const spread = values[0] - values[values.length - 1];
  const perKm = spread / settings.routeKm;
  const entriesWithExtras = entries.map((entry, index) => {
    const key = `${entry.consultant}\u0000${entry.company}`;
    const previousPosition = previousByKey.get(key);
    const history = windowRows.map((positions) => positions.get(key) ?? null);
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
  const packGroups = spread === 0
    ? [{ name: "All square", entries: entriesWithExtras }]
    : buildTierPacks(entriesWithExtras);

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
  const packs = packGroups.map((group) => ({
    name: group.name,
    count: group.entries.length,
    entries: group.entries.map((entry) => publicEntry(entry, { backKm: entry.backKm, xPct: entry.xPct, history: entry.history })),
  }));
  res.json(
    GetStandingsResponse.parse({
      updatedLabel: isoDateLabel(snapshot.publishedAt),
      // The live snapshot is the most recent import, so its own reporting
      // period is the only period the board dates itself with.
      reportingPeriod: snapshot.label.trim() || isoDateLabel(snapshot.publishedAt),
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
  const prizes = await db
    .select()
    .from(prizesTable)
    .where(eq(prizesTable.isDraft, false))
    .orderBy(asc(prizesTable.sortOrder));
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