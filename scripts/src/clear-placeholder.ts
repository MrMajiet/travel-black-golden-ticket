import "./env";
import { asc, eq } from "drizzle-orm";
import { db, prizesTable, snapshotsTable } from "@workspace/db";

if (process.env.SEED_PLACEHOLDER_CLEAR !== "true") {
  console.error(
    "Placeholder cleanup is opt-in. Run with SEED_PLACEHOLDER_CLEAR=true, e.g." +
      "\n  pnpm --filter @workspace/scripts seed:clear",
  );
  process.exit(1);
}

async function clearPlaceholder(): Promise<void> {
  const removed = await db.select().from(snapshotsTable).where(eq(snapshotsTable.createdBy, "seed"));
  await db.delete(snapshotsTable).where(eq(snapshotsTable.createdBy, "seed"));
  console.log(
    `Removed ${removed.length} seed-created snapshot(s). Their entries were deleted by the snapshot cascade.`,
  );

  const prizes = await db.select().from(prizesTable);
  if (prizes.length > 0) {
    console.warn(
      `Prizes (${prizes.length}) have no provenance column, so they are left untouched. ` +
        "If these are the placeholder prizes, remove them via the admin Prizes panel " +
        "or run: DELETE FROM prizes; after confirming they are not real.",
    );
  } else {
    console.log("No prizes present.");
  }
}

clearPlaceholder().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});