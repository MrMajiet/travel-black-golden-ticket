import { createInsertSchema } from "drizzle-zod";
import { date, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { z } from "zod/v4";
import { competitionsTable } from "./competitions";
import { snapshotsTable } from "./snapshots";

export const importsTable = pgTable("imports", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  competitionId: integer("competition_id")
    .notNull()
    .references(() => competitionsTable.id),
  sourceType: text("source_type").notNull().default("manual"),
  sourceFilename: text("source_filename"),
  reportingPeriod: text("reporting_period"),
  cutoffDate: date("cutoff_date"),
  coverageStart: date("coverage_start"),
  importedAt: timestamp("imported_at", { withTimezone: true }).notNull().defaultNow(),
  importedBy: text("imported_by").notNull().default("admin"),
  status: text("status").notNull().default("pending_review"),
  rowCount: integer("row_count").notNull().default(0),
  errorCount: integer("error_count").notNull().default(0),
  issues: jsonb("issues").$type<unknown>().notNull().default([]),
  publishedSnapshotId: integer("published_snapshot_id").references(() => snapshotsTable.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertImportSchema = createInsertSchema(importsTable);
export type InsertImport = z.infer<typeof insertImportSchema>;
export type Import = typeof importsTable.$inferSelect;