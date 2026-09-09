/**
 * Seeding is idempotent, takes its data through the injected provider, and
 * never rewrites a frozen snapshot.
 *
 * The provider injection is the point: `src/corpus` does not exist on this
 * branch, so the seeder is proved against a `CorpusProvider` supplied by the
 * caller. Integration swaps the fixture for the real corpus and nothing here
 * changes.
 */
import { describe, expect, it } from "vitest";
import { isDatabaseConfigured, readDatabaseConfig } from "./db/client";
import { EMPTY_CORPUS } from "./corpus-provider";
import { FIXTURE_CORPUS } from "./corpus-fixture";
import { createMemoryTransport } from "./repositories/readonly/memory-transport";
import { seedDatabase } from "./seed";

describe("seedDatabase", () => {
  it("is safe to run repeatedly: the second run changes nothing", async () => {
    const transport = createMemoryTransport();

    const first = await seedDatabase({ corpus: FIXTURE_CORPUS, transport });
    expect(first.ok).toBe(true);
    expect(first.corpusVersion).toBe("fixture-2026-09-08");

    const snapshot = {
      statements: transport.rows("statements").length,
      events: transport.rows("ledger_events").length,
      keys: transport.rows("ledger_event_keys").length,
      editionParties: transport.rows("edition_parties").length,
      journalPostings: transport.rows("journal_postings").length,
    };
    expect(snapshot.statements).toBe(2);
    expect(snapshot.keys).toBe(1);
    expect(snapshot.editionParties).toBe(2);

    const second = await seedDatabase({ corpus: FIXTURE_CORPUS, transport });
    expect(second.ok).toBe(true);
    expect(second.transactionKeysInserted).toBe(0);
    expect(second.transactionKeysAlreadyPresent).toBe(1);

    expect({
      statements: transport.rows("statements").length,
      events: transport.rows("ledger_events").length,
      keys: transport.rows("ledger_event_keys").length,
      editionParties: transport.rows("edition_parties").length,
      journalPostings: transport.rows("journal_postings").length,
    }).toEqual(snapshot);
  });

  it("every seeded row carries a tenant_id", async () => {
    const transport = createMemoryTransport();
    await seedDatabase({ corpus: FIXTURE_CORPUS, transport });
    for (const table of ["statements", "ledger_events", "editions", "edition_parties", "journal_postings"]) {
      for (const row of transport.rows(table)) {
        expect(typeof row["tenant_id"], `${table} row without tenant_id`).toBe("string");
      }
    }
  });

  it("seeds nothing, and does not throw, for an empty provider", async () => {
    const transport = createMemoryTransport();
    const report = await seedDatabase({ corpus: EMPTY_CORPUS, transport });
    expect(report.ok).toBe(true);
    expect(Object.values(report.written).every((n) => n === 0)).toBe(true);
  });

  it("money reaches the database as decimal minor-unit strings, never numbers", async () => {
    const transport = createMemoryTransport();
    await seedDatabase({ corpus: FIXTURE_CORPUS, transport });
    for (const row of transport.rows("statements")) {
      expect(typeof row["net_payable_minor"]).toBe("string");
      expect(String(row["net_payable_minor"])).toMatch(/^-?\d+$/);
      expect(String(row["currency"])).toHaveLength(3);
    }
    for (const row of transport.rows("journal_postings")) {
      expect(typeof row["amount_minor"]).toBe("string");
      expect(String(row["amount_minor"])).toMatch(/^-?\d+$/);
    }
  });
});

describe("database configuration is explicit — there is no silent fallback", () => {
  it("is unconfigured when either credential is missing or blank", () => {
    expect(isDatabaseConfigured({})).toBe(false);
    expect(isDatabaseConfigured({ SUPABASE_URL: "https://x.supabase.co" })).toBe(false);
    expect(isDatabaseConfigured({ SUPABASE_KEY: "k" })).toBe(false);
    expect(isDatabaseConfigured({ SUPABASE_URL: "  ", SUPABASE_KEY: "k" })).toBe(false);
  });

  it("is configured, and defaults the schema, when both are present", () => {
    const config = readDatabaseConfig({ SUPABASE_URL: "https://x.supabase.co", SUPABASE_KEY: "k" });
    expect(config).not.toBeNull();
    expect(config?.schema).toBe("crosscourse");
  });

  it("honours CROSSCOURSE_DB_SCHEMA", () => {
    const config = readDatabaseConfig({
      SUPABASE_URL: "https://x.supabase.co",
      SUPABASE_KEY: "k",
      CROSSCOURSE_DB_SCHEMA: "other",
    });
    expect(config?.schema).toBe("other");
  });

  it("seeding without a database reports the skip instead of pretending", async () => {
    // The environment is injected, not ambient. Reading process.env here made
    // this test pass wherever credentials were absent and, wherever they were
    // present, quietly seed the LIVE database during a build. A test that
    // changes behaviour with the environment is asserting nothing.
    const report = await seedDatabase({ corpus: FIXTURE_CORPUS, env: {} });
    expect(report.ok).toBe(false);
    expect(report.skippedBecause).toBe("NO_DATABASE");
    expect(report.written).toEqual({});
  });

  it("never touches storage when no database is configured", async () => {
    const report = await seedDatabase({
      corpus: FIXTURE_CORPUS,
      env: { SUPABASE_URL: "", SUPABASE_KEY: "" },
    });
    expect(report.skippedBecause).toBe("NO_DATABASE");
    expect(report.transactionKeysInserted).toBe(0);
    expect(report.snapshotsInserted).toBe(0);
  });
});
