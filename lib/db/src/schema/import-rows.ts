import { createInsertSchema } from "drizzle-zod";
import { boolean, integer, jsonb, numeric, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { z } from "zod/v4";
import { agenciesTable } from "./agencies";
import { consultantsTable } from "./consultants";
import { importsTable } from "./imports";

export const importRowsTable = pgTable("import_rows", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  importId: integer("import_id")
    .notNull()
    .references(() => importsTable.id, { onDelete: "cascade" }),
  consultantId: integer("consultant_id").references(() => consultantsTable.id),
  agencyId: integer("agency_id").references(() => agenciesTable.id),
  consultant: text("consultant"),
  company: text("company"),
  value: numeric("value", { precision: 14, scale: 2 }),
  sourceRowNumber: integer("source_row_number").notNull(),
  validationStatus: text("validation_status").notNull().default("valid"),
  validationError: text("validation_error"),
  issues: jsonb("issues").$type<unknown>().notNull().default([]),
  correctedFrom: jsonb("corrected_from").$type<unknown>(),
  rejected: boolean("rejected").notNull().default(false),
  sourceReference: text("source_reference"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertImportRowSchema = createInsertSchema(importRowsTable);
export type InsertImportRow = z.infer<typeof insertImportRowSchema>;
export type ImportRow = typeof importRowsTable.$inferSelect;