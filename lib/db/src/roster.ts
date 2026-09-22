import { and, eq } from "drizzle-orm";
import { db } from "./client";
import { DEFAULT_COMPETITION, DEFAULT_SETTINGS } from "./defaults";
import {
  adminAuditLogsTable,
  agenciesTable,
  competitionsTable,
  consultantsTable,
  settingsTable,
} from "./schema";

export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return slug || "item";
}

export async function ensureCompetition(tx: DbTransaction): Promise<{ id: number }> {
  const [existing] = await tx.select().from(competitionsTable).limit(1);
  if (existing) return { id: existing.id };
  const [settings] = await tx.select().from(settingsTable).where(eq(settingsTable.id, 1));
  const [created] = await tx
    .insert(competitionsTable)
    .values({
      name: DEFAULT_COMPETITION.name,
      slug: DEFAULT_COMPETITION.slug,
      opensAt: settings?.opensAt ?? DEFAULT_SETTINGS.opensAt,
      closesAt: settings?.closesAt ?? DEFAULT_SETTINGS.closesAt,
      status: DEFAULT_COMPETITION.status,
    })
    .returning({ id: competitionsTable.id });
  return { id: created.id };
}

export async function syncCompetitionDates(
  tx: DbTransaction,
  dates: { opensAt: Date; closesAt: Date },
): Promise<void> {
  let competition = await tx.select({ id: competitionsTable.id }).from(competitionsTable).limit(1);
  if (!competition[0]) {
    await ensureCompetition(tx);
    competition = await tx.select({ id: competitionsTable.id }).from(competitionsTable).limit(1);
  }
  if (competition[0]) {
    await tx
      .update(competitionsTable)
      .set({ opensAt: dates.opensAt, closesAt: dates.closesAt, updatedAt: new Date() })
      .where(eq(competitionsTable.id, competition[0].id));
  }
}

export async function linkLiveSnapshot(tx: DbTransaction, snapshotId: number): Promise<void> {
  const [competition] = await tx.select({ id: competitionsTable.id }).from(competitionsTable).limit(1);
  if (competition) {
    await tx
      .update(competitionsTable)
      .set({ currentLiveSnapshotId: snapshotId, updatedAt: new Date() })
      .where(eq(competitionsTable.id, competition.id));
  }
}

export async function upsertAgency(
  tx: DbTransaction,
  name: string,
): Promise<{ id: number; name: string }> {
  const trimmed = name.trim();
  const [created] = await tx
    .insert(agenciesTable)
    .values({ name: trimmed, slug: slugify(trimmed) })
    .onConflictDoNothing({ target: agenciesTable.name })
    .returning({ id: agenciesTable.id, name: agenciesTable.name });
  if (created) return { id: created.id, name: created.name };
  const [existing] = await tx.select().from(agenciesTable).where(eq(agenciesTable.name, trimmed));
  if (existing) return { id: existing.id, name: existing.name };
  throw new Error(`Could not resolve agency "${trimmed}" after insert`);
}

export async function upsertConsultant(
  tx: DbTransaction,
  name: string,
  agencyId: number,
): Promise<{ id: number; name: string }> {
  const trimmed = name.trim();
  const [existing] = await tx
    .select()
    .from(consultantsTable)
    .where(and(eq(consultantsTable.agencyId, agencyId), eq(consultantsTable.name, trimmed)));
  if (existing) return { id: existing.id, name: existing.name };
  const [created] = await tx
    .insert(consultantsTable)
    .values({ name: trimmed, agencyId })
    .returning({ id: consultantsTable.id, name: consultantsTable.name });
  return { id: created.id, name: created.name };
}

export async function upsertRosterIdentity(
  tx: DbTransaction,
  consultant: string,
  company: string,
): Promise<{ consultantId: number; agencyId: number }> {
  const agency = await upsertAgency(tx, company);
  const person = await upsertConsultant(tx, consultant, agency.id);
  return { consultantId: person.id, agencyId: agency.id };
}

export type AuditActionInput = {
  action: string;
  entityType: string;
  entityId?: number;
  actor?: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
};

export async function recordAuditAction(tx: DbTransaction, input: AuditActionInput): Promise<void> {
  await tx.insert(adminAuditLogsTable).values({
    actor: input.actor ?? "admin",
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    before: (input.before ?? {}) as Record<string, never>,
    after: (input.after ?? {}) as Record<string, never>,
    reason: input.reason,
  });
}