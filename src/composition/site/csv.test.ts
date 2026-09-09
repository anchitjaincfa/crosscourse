import { describe, expect, it } from "vitest";
import {
  CSV_EOL,
  csvFilename,
  escapeCsvField,
  neutralizeFormula,
  toCsv,
  toCsvRow,
} from "./csv";

describe("escapeCsvField", () => {
  it("leaves a plain field alone", () => {
    expect(escapeCsvField("negotiation")).toBe("negotiation");
  });

  it("writes null and undefined as an empty field, never the word", () => {
    expect(escapeCsvField(null)).toBe("");
    expect(escapeCsvField(undefined)).toBe("");
    expect(escapeCsvField("")).toBe("");
  });

  it("quotes a field containing the separator", () => {
    expect(escapeCsvField("Ribeiro, Ana")).toBe('"Ribeiro, Ana"');
  });

  it("doubles embedded quotes and wraps the field", () => {
    expect(escapeCsvField('she said "no"')).toBe('"she said ""no"""');
  });

  it("quotes a field containing a newline or a carriage return", () => {
    expect(escapeCsvField("line one\nline two")).toBe('"line one\nline two"');
    expect(escapeCsvField("a\r\nb")).toBe('"a\r\nb"');
  });

  it("quotes a field with leading or trailing whitespace so it survives a round trip", () => {
    expect(escapeCsvField("  padded  ")).toBe('"  padded  "');
  });

  it("preserves non-ASCII text without mangling it", () => {
    expect(escapeCsvField("Português — pt-BR")).toBe("Português — pt-BR");
  });
});

describe("formula injection", () => {
  it("neutralises the four spreadsheet formula prefixes", () => {
    expect(neutralizeFormula("=1+1")).toBe("'=1+1");
    expect(neutralizeFormula("+1")).toBe("'+1");
    expect(neutralizeFormula("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(neutralizeFormula("\tinjected")).toBe("'\tinjected");
  });

  it("quotes the neutralised field so the apostrophe is visible in the file", () => {
    expect(escapeCsvField("=HYPERLINK(\"http://evil\",\"click\")")).toBe(
      '"\'=HYPERLINK(""http://evil"",""click"")"',
    );
  });

  it("does NOT neutralise a negative money amount: -2138 is a minor-unit value", () => {
    expect(neutralizeFormula("-2138")).toBe("-2138");
    expect(escapeCsvField("-2138")).toBe("-2138");
    expect(escapeCsvField("-21.38")).toBe("-21.38");
  });

  it("does neutralise a leading minus that is not a number", () => {
    expect(neutralizeFormula("-2+3*cmd|' /C calc'!A0")).toBe("'-2+3*cmd|' /C calc'!A0");
  });

  it("leaves an embedded equals sign alone: only the leading character matters", () => {
    expect(escapeCsvField("rate=9.9%")).toBe("rate=9.9%");
  });
});

describe("toCsvRow / toCsv", () => {
  it("joins fields with commas", () => {
    expect(toCsvRow(["a", 1, true, null])).toBe("a,1,true,");
  });

  it("writes a header record, CRLF separators and a trailing CRLF", () => {
    const csv = toCsv({
      name: "demo",
      columns: [
        { header: "id", value: (r: { id: string; note: string }) => r.id },
        { header: "note", value: (r) => r.note },
      ],
      rows: [
        { id: "opp_1", note: "fine" },
        { id: "opp_2", note: "has, comma" },
      ],
    });
    expect(csv).toBe(
      `id,note${CSV_EOL}opp_1,fine${CSV_EOL}opp_2,"has, comma"${CSV_EOL}`,
    );
  });

  it("emits a header-only file for an empty table rather than an empty string", () => {
    const csv = toCsv({
      name: "demo",
      columns: [{ header: "id", value: (r: { id: string }) => r.id }],
      rows: [],
    });
    expect(csv).toBe(`id${CSV_EOL}`);
  });

  it("round-trips through a minimal RFC 4180 reader", () => {
    const rows = [{ v: 'quote " comma , newline \n end' }];
    const csv = toCsv({ name: "d", columns: [{ header: "v", value: (r: { v: string }) => r.v }], rows });
    expect(parseSingleColumn(csv)).toEqual(["v", rows[0]!.v]);
  });
});

describe("csvFilename", () => {
  it("names the file for the table and the as-of date", () => {
    expect(csvFilename("ledger_events", "2026-09-09")).toBe(
      "crosscourse-ledger-events-2026-09-09.csv",
    );
  });
});

/** A deliberately tiny reader, so the escaping is checked against a parser. */
function parseSingleColumn(csv: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < csv.length) {
    if (csv.charAt(i) === '"') {
      i += 1;
      let field = "";
      while (i < csv.length) {
        if (csv.charAt(i) === '"') {
          if (csv.charAt(i + 1) === '"') {
            field += '"';
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        field += csv.charAt(i);
        i += 1;
      }
      out.push(field);
    } else {
      const end = csv.indexOf(CSV_EOL, i);
      const stop = end === -1 ? csv.length : end;
      out.push(csv.slice(i, stop));
      i = stop;
    }
    if (csv.startsWith(CSV_EOL, i)) i += CSV_EOL.length;
  }
  return out;
}
