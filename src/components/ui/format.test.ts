import { describe, expect, it } from "vitest";
import { isoDate, isoInstant, money as makeMoney, ppm } from "@/contracts";
import {
  count,
  date,
  dateRange,
  decimal,
  gradeEffect,
  hours,
  humanize,
  instant,
  integer,
  minorToNumber,
  money,
  moneySign,
  moneySigned,
  monthLabel,
  months,
  percentFromFraction,
  percentFromPpm,
  probabilityFromPpm,
  truncate,
} from "./format";

describe("money display", () => {
  it("delegates to the contract formatter", () => {
    expect(money(makeMoney("199900"))).toBe("$1,999.00");
    expect(money(makeMoney("-4250"))).toBe("-$42.50");
    expect(money(makeMoney("0"))).toBe("$0.00");
  });

  it("compacts only above a thousand units", () => {
    expect(money(makeMoney("99999"), { compact: true })).toBe("$999.99");
    expect(money(makeMoney("123456789"), { compact: true })).toBe("$1.2M");
  });

  it("renders a non-USD currency with its code", () => {
    expect(money({ currency: "BRL", minor: "150000" })).toBe("BRL 1,500.00");
  });

  it("signs deltas explicitly and never signs zero", () => {
    expect(moneySigned(makeMoney("100"))).toBe("+$1.00");
    expect(moneySigned(makeMoney("-100"))).toBe("-$1.00");
    expect(moneySigned(makeMoney("0"))).toBe("$0.00");
  });

  it("reports sign without floating point", () => {
    expect(moneySign(makeMoney("1"))).toBe(1);
    expect(moneySign(makeMoney("-1"))).toBe(-1);
    expect(moneySign(makeMoney("0"))).toBe(0);
  });

  it("converts minor units to a number for geometry only", () => {
    expect(minorToNumber(makeMoney("-2500"))).toBe(-2500);
    expect(minorToNumber(makeMoney("0"))).toBe(0);
  });
});

describe("rates", () => {
  it("converts ppm to percent", () => {
    expect(percentFromPpm(ppm(1_000_000))).toBe("100.0%");
    expect(percentFromPpm(ppm(123_400))).toBe("12.3%");
    expect(percentFromPpm(ppm(0))).toBe("0.0%");
    expect(percentFromPpm(ppm(60_000), 2)).toBe("6.00%");
  });

  it("renders probabilities to one decimal", () => {
    expect(probabilityFromPpm(ppm(312_500))).toBe("31.3%");
  });

  it("renders fractions", () => {
    expect(percentFromFraction(0.425)).toBe("42.5%");
    expect(percentFromFraction(Number.NaN)).toBe("—");
  });
});

describe("counts", () => {
  it("groups integers and survives non-finite input", () => {
    expect(integer(1234567)).toBe("1,234,567");
    expect(integer(-4200)).toBe("-4,200");
    expect(integer(0)).toBe("0");
    expect(integer(Number.NaN)).toBe("—");
    expect(integer(Number.POSITIVE_INFINITY)).toBe("—");
  });

  it("compacts large counts", () => {
    expect(count(999)).toBe("999");
    expect(count(1500)).toBe("1.5k");
    expect(count(-2_400_000)).toBe("-2.4M");
    expect(count(Number.NaN)).toBe("—");
  });

  it("formats decimals, hours and months", () => {
    expect(decimal(1.006, 2)).toBe("1.01");
    expect(decimal(Number.NaN)).toBe("—");
    expect(hours(8)).toBe("8 h");
    expect(hours(8.5)).toBe("8.5 h");
    expect(months(1)).toBe("1 month");
    expect(months(12)).toBe("12 months");
  });
});

describe("dates", () => {
  it("formats an ISODate stably, without Intl", () => {
    expect(date(isoDate("2026-09-08"))).toBe("8 Sep 2026");
    expect(date(isoDate("2026-01-01"))).toBe("1 Jan 2026");
    expect(date(isoDate("2026-12-31"))).toBe("31 Dec 2026");
  });

  it("refuses malformed input rather than printing Invalid Date", () => {
    expect(date("not-a-date")).toBe("—");
    expect(date("2026-13-01")).toBe("—");
    expect(instant("nope")).toBe("—");
    expect(monthLabel("nope")).toBe("—");
  });

  it("formats an instant in UTC", () => {
    expect(instant(isoInstant("2026-09-08T11:02:33.000Z"))).toBe("8 Sep 2026 11:02 UTC");
  });

  it("formats ranges and month labels", () => {
    expect(dateRange(isoDate("2026-01-01"), isoDate("2027-01-01"))).toBe("1 Jan 2026 → 1 Jan 2027");
    expect(monthLabel(isoDate("2026-09-08"))).toBe("Sep 26");
  });
});

describe("words", () => {
  it("humanizes enum tokens", () => {
    expect(humanize("udemy_subscriptions")).toBe("Udemy subscriptions");
    expect(humanize("READ_ONLY_DEMO")).toBe("READ ONLY DEMO");
    expect(humanize("")).toBe("—");
  });

  it("truncates with a real ellipsis", () => {
    expect(truncate("abcdef", 10)).toBe("abcdef");
    expect(truncate("abcdefghij", 5)).toBe("abcd…");
    expect(truncate("abc", 0)).toBe("");
  });

  it("explains that a grade set an interval width, not a quality score", () => {
    for (const grade of ["A", "B", "C", "D"] as const) {
      const copy = gradeEffect(grade);
      expect(copy).toContain(`Grade ${grade}`);
      expect(copy).toContain("distribution");
      expect(copy).toContain("not an overall score");
    }
  });
});
