/**
 * CSV download for ONE table.
 *
 * The table name is validated against a closed list before anything is read;
 * an unknown segment is a 404, not an empty file and not a path. The rows come
 * from the same tenant- and audience-scoped repositories the screens use, so
 * this route can only ever export what the caller could already read.
 *
 * There is no `all` table and no zip of everything, deliberately.
 */
import { getAuthContext } from "@/server/auth/context";
import {
  csvFilename,
  editionsCsv,
  exportRepositories,
  ledgerEventsCsv,
  opportunitiesCsv,
  parseExportableTable,
  statementsCsv,
  toCsv,
} from "@/composition/site";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ table: string }> },
): Promise<Response> {
  const { table } = await params;
  const name = parseExportableTable(table);
  if (name === null) {
    return new Response("No such export.\n", { status: 404, headers: { "content-type": "text/plain" } });
  }

  const ctx = await getAuthContext();
  const repos = exportRepositories(ctx);

  const body = await (async (): Promise<string> => {
    switch (name) {
      case "opportunities":
        return toCsv(opportunitiesCsv(await repos.opportunities.list(ctx)));
      case "editions":
        return toCsv(editionsCsv(await repos.editions.list(ctx)));
      case "ledger_events":
        return toCsv(ledgerEventsCsv(await repos.ledger.listEvents(ctx)));
      case "statements":
        return toCsv(statementsCsv(await repos.ledger.listStatements(ctx)));
    }
  })();

  const asOf = new Date().toISOString().slice(0, 10);
  return new Response(body, {
    status: 200,
    headers: {
      // The charset matters: locale names and party names are not ASCII.
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${csvFilename(name, asOf)}"`,
      "cache-control": "no-store",
    },
  });
}
