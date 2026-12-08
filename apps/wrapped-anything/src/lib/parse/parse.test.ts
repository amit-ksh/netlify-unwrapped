import { describe, expect, it } from "vitest";
import { parseCsv } from "./csv";
import { detectAndParse } from "./detect";
import { parseGoodreads } from "./goodreads";
import { parseLetterboxd } from "./letterboxd";
import { parseStrava } from "./strava";
import { parseSpotify } from "./spotify";
import { parseIcs } from "./ics";
import { applyMapping } from "./mapped";
import { parseDateLoose, parseNumberLoose } from "../dates";
import type { ColumnMapping } from "../../../shared/api";

const GOODREADS = `Book Id,Title,Author,My Rating,Number of Pages,Date Read,Exclusive Shelf
1,"Piranesi (Piranesi, #1)",Susanna Clarke,5,272,2026/03/14,read
2,Dune,Frank Herbert,0,688,,to-read
3,Hyperion,Dan Simmons,4,482,2026/04/02,read
4,No date,Someone,3,100,,read
`;

describe("goodreads", () => {
  it("keeps read books with a date, maps pages and rating, drops series suffix", () => {
    const p = parseGoodreads(parseCsv(GOODREADS));
    expect(p.rows).toHaveLength(2);
    expect(p.skipped).toBe(2);
    expect(p.rows[0]).toMatchObject({ label: "Piranesi", group: "Susanna Clarke", measure: 272, rating: 5, hasTime: false });
    expect(p.rows[0]!.date.getMonth()).toBe(2);
    expect(p.domain).toBe("books");
  });
  it("is detected from headers", () => {
    const d = detectAndParse([{ name: "goodreads_library_export.csv", text: GOODREADS }]);
    expect(d.kind === "parsed" && d.parsed.source).toBe("goodreads");
  });
});

describe("letterboxd", () => {
  const csv = `Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date
2026-03-15,Past Lives,2023,https://boxd.it/a,4.5,,,2026-03-14
2026-03-16,Heat,1995,https://boxd.it/b,,Yes,,2026-03-16
`;
  it("reads watched date, half ratings and decades", () => {
    const p = parseLetterboxd(parseCsv(csv));
    expect(p.rows).toHaveLength(2);
    expect(p.rows[0]).toMatchObject({ label: "Past Lives", rating: 4.5, group: "2020s" });
    expect(p.rows[0]!.date.getDate()).toBe(14);
    expect(p.rows[1]!.rating).toBeUndefined();
    expect(detectAndParse([{ name: "diary.csv", text: csv }]).kind).toBe("parsed");
  });
});

describe("strava", () => {
  const csv = `Activity ID,Activity Date,Activity Name,Activity Type,Elapsed Time,Distance,Moving Time
1,"Mar 14, 2026, 6:32:10 AM",Morning Run,Run,1900,5.02,1800
2,"Mar 15, 2026, 6:05:00 PM",Lift,Weight Training,3600,0,3400
`;
  it("parses dates with am/pm, distance and minutes, groups by type", () => {
    const p = parseStrava(parseCsv(csv));
    expect(p.rows).toHaveLength(2);
    expect(p.rows[0]).toMatchObject({ label: "Morning Run", group: "Run", measure: 5.02, hasTime: true });
    expect(p.rows[0]!.minutes).toBeCloseTo(30);
    expect(p.rows[0]!.date.getHours()).toBe(6);
    expect(p.rows[1]!.date.getHours()).toBe(18);
    expect(p.rows[1]!.measure).toBeUndefined();
  });
});

describe("spotify", () => {
  it("reads the old format and skips plays under 30s", () => {
    const p = parseSpotify([
      { endTime: "2026-03-14 22:15", artistName: "Boygenius", trackName: "Not Strong Enough", msPlayed: 200000 },
      { endTime: "2026-03-14 22:16", artistName: "Boygenius", trackName: "Skipped", msPlayed: 4000 },
    ]);
    expect(p.rows).toHaveLength(1);
    expect(p.skipped).toBe(1);
    expect(p.rows[0]!.date.getHours()).toBe(22);
    expect(p.rows[0]!.measure).toBeCloseTo(3.33, 1);
  });
  it("reads the extended format", () => {
    const p = parseSpotify([
      { ts: "2026-05-01T12:30:00Z", master_metadata_track_name: "Song", master_metadata_album_artist_name: "Artist", ms_played: 60000 },
      { ts: "2026-05-01T12:31:00Z", master_metadata_track_name: null, master_metadata_album_artist_name: null, ms_played: 60000 },
    ]);
    expect(p.rows).toHaveLength(1);
    expect(p.rows[0]).toMatchObject({ label: "Song", group: "Artist" });
  });
  it("detects and merges several json files", () => {
    const a = JSON.stringify([{ endTime: "2026-01-01 10:00", artistName: "A", trackName: "T", msPlayed: 90000 }]);
    const b = JSON.stringify([{ endTime: "2026-01-02 10:00", artistName: "A", trackName: "T2", msPlayed: 90000 }]);
    const d = detectAndParse([{ name: "StreamingHistory0.json", text: a }, { name: "StreamingHistory1.json", text: b }]);
    expect(d.kind === "parsed" && d.parsed.rows).toHaveLength(2);
  });
});

describe("ics", () => {
  const ics = [
    "BEGIN:VCALENDAR",
    "BEGIN:VEVENT", "UID:a", "SUMMARY:Planning\\, Q2", "DTSTART;TZID=Asia/Kolkata:20260312T093000", "DTEND;TZID=Asia/Kolkata:20260312T103000", "END:VEVENT",
    "BEGIN:VEVENT", "UID:b", "SUMMARY:Holiday", "DTSTART;VALUE=DATE:20260401", "END:VEVENT",
    "BEGIN:VEVENT", "UID:c", "SUMMARY:Standup", "DTSTART:20260105T040000Z", "DURATION:PT15M", "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=5", "EXDATE:20260107T040000Z", "END:VEVENT",
    "BEGIN:VEVENT", "UID:d", "SUMMARY:Long", " name folded", "DTSTART:20260310T100000Z", "DTEND:20260310T113000Z", "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  it("handles TZID, all-day, folding, durations and weekly RRULE with EXDATE", () => {
    const p = parseIcs(ics, { horizonYear: 2026 });
    const labels = p.rows.map((r) => r.label);
    expect(labels).toContain("Planning, Q2");
    expect(labels).not.toContain("Holiday");
    expect(labels).toContain("Longname folded");
    const standups = p.rows.filter((r) => r.label === "Standup");
    // MO,WE with COUNT=5 from Mon 5 Jan: 5,7,12,14,19 minus EXDATE 7 Jan = 4
    expect(standups).toHaveLength(4);
    expect(standups[0]!.measure).toBe(15);
    expect(p.rows.find((r) => r.label === "Planning, Q2")!.measure).toBe(60);
    expect(p.rows.find((r) => r.label === "Planning, Q2")!.date.getHours()).toBe(9);
  });
  it("expands a daily rule within the year and ignores monthly rules", () => {
    const t = ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:x", "SUMMARY:Daily", "DTSTART:20261225T090000Z", "DTEND:20261225T093000Z", "RRULE:FREQ=DAILY", "END:VEVENT",
      "BEGIN:VEVENT", "UID:y", "SUMMARY:Monthly", "DTSTART:20260101T090000Z", "DTEND:20260101T093000Z", "RRULE:FREQ=MONTHLY", "END:VEVENT", "END:VCALENDAR"].join("\n");
    const p = parseIcs(t, { horizonYear: 2026 });
    expect(p.rows.filter((r) => r.label === "Daily")).toHaveLength(7);
    expect(p.rows.filter((r) => r.label === "Monthly")).toHaveLength(1);
  });
});

describe("loose dates and numbers", () => {
  it("reads dd/mm/yy and mm/dd/yyyy", () => {
    expect(parseDateLoose("05/03/26", "dmy")!.date.getMonth()).toBe(2);
    expect(parseDateLoose("05/03/2026", "mdy")!.date.getMonth()).toBe(4);
    expect(parseDateLoose("14 Mar 2026", "dmy")!.date.getDate()).toBe(14);
    expect(parseDateLoose("31/02/2026", "dmy")).toBeNull();
  });
  it("reads unix seconds and ms", () => {
    expect(parseDateLoose("1773446400", "unix")!.date.getUTCFullYear()).toBe(2026);
    expect(parseDateLoose("1773446400000", "unix")!.date.getUTCFullYear()).toBe(2026);
  });
  it("strips currency and thousands separators", () => {
    expect(parseNumberLoose("₹ 12,345.50")).toBe(12345.5);
    expect(parseNumberLoose("$1,234")).toBe(1234);
    expect(parseNumberLoose("1.234,50")).toBe(1234.5);
    expect(parseNumberLoose("(45.00)")).toBe(-45);
    expect(parseNumberLoose("-12")).toBe(-12);
    expect(parseNumberLoose("12,50")).toBe(12.5);
    expect(parseNumberLoose("abc")).toBeNaN();
  });
});

describe("mapped csv", () => {
  const csv = `Txn Date,Narration,Withdrawal Amt.,Deposit Amt.,Closing Balance
05/03/26,UPI-SWIGGY,"1,250.00",,50000
06/03/26,SALARY,,80000.00,130000
07/03/26,AMAZON,499.00,,129500
`;
  const mapping: ColumnMapping = {
    domain: "spending", unit: { singular: "purchase", plural: "purchases" },
    date: "Txn Date", label: "Narration", measure: { column: "Withdrawal Amt.", name: "spent", unitLabel: "₹" },
    amountSign: "positive", dateFormat: "dmy", confidence: 0.9, note: "Looks like a bank statement",
  };
  it("keeps only spending rows and strips separators", () => {
    const p = applyMapping(parseCsv(csv), mapping);
    expect(p.rows).toHaveLength(2);
    expect(p.rows[0]!.measure).toBe(1250);
    expect(p.rows[0]!.date.getMonth()).toBe(2);
    expect(p.measure!.kind).toBe("money");
    expect(p.skipped).toBe(1);
  });
  it("handles negative-sign statements", () => {
    const t = parseCsv("Date,Desc,Amount\n2026-01-02,Coffee,-4.50\n2026-01-03,Refund,10\n");
    const p = applyMapping(t, { ...mapping, date: "Date", label: "Desc", measure: { column: "Amount", name: "spent", unitLabel: "$" }, amountSign: "negative", dateFormat: "iso" });
    expect(p.rows.map((r) => r.measure)).toEqual([4.5]);
  });
  it("ignores mapped columns that do not exist", () => {
    const p = applyMapping(parseCsv(csv), { ...mapping, label: "Nope" });
    expect(p.rows[0]!.label).toBe("purchase");
  });
});

describe("detect", () => {
  it("sends unknown CSVs to mapping", () => {
    const d = detectAndParse([{ name: "statement.csv", text: "Txn Date,Narration\n05/03/26,x\n" }]);
    expect(d.kind).toBe("needs-mapping");
  });
  it("rejects zips and bad json", () => {
    expect(() => detectAndParse([{ name: "export.zip", text: "PK" }])).toThrow();
    expect(() => detectAndParse([{ name: "a.json", text: "{nope" }])).toThrow();
  });
});

import { cleanMerchant } from "./mapped";
describe("cleanMerchant", () => {
  it("keeps the merchant from noisy bank narrations", () => {
    expect(cleanMerchant("UPI-SWIGGY-swiggy@icici")).toBe("Swiggy");
    expect(cleanMerchant("UPI-UBER INDIA-uber@axisbank")).toBe("Uber");
    expect(cleanMerchant("POS-AMAZON PAY INDIA")).toBe("Amazon Pay");
    expect(cleanMerchant("UPI-BLUE TOKAI COFFEE-bluetokai@icici")).toBe("Blue Tokai Coffee");
    expect(cleanMerchant("NEFT-RENT-SHAH PROPERTIES")).toBe("Rent Shah Properties");
    expect(cleanMerchant("Coffee shop")).toBe("Coffee Shop");
  });
});
