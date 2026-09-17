import { createInsertSchema } from "drizzle-zod";
import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { z } from "zod/v4";

export const loginAttemptsTable = pgTable("login_attempts", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  ip: text("ip").notNull(),
  failedAt: timestamp("failed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertLoginAttemptsSchema = createInsertSchema(loginAttemptsTable);
export type InsertLoginAttempt = z.infer<typeof insertLoginAttemptsSchema>;
export type LoginAttempt = typeof loginAttemptsTable.$inferSelect;
