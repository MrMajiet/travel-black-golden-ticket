import { createInsertSchema } from "drizzle-zod";
import { boolean, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { z } from "zod/v4";
import { agenciesTable } from "./agencies";

export const consultantsTable = pgTable("consultants", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull(),
  email: text("email"),
  agencyId: integer("agency_id")
    .notNull()
    .references(() => agenciesTable.id),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [{
  uniqueConsultantPerAgency: { columns: [table.agencyId, table.name] },
}]);

export const insertConsultantSchema = createInsertSchema(consultantsTable);
export type InsertConsultant = z.infer<typeof insertConsultantSchema>;
export type Consultant = typeof consultantsTable.$inferSelect;