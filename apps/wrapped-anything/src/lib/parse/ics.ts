import { dayKey, dayNum } from "../dates";
import type { Parsed, Row } from "../types";

interface Prop { name: string; params: Record<string, string>; value: string }

export function isIcs(text: string): boolean {
  return /^\s*BEGIN:VCALENDAR/i.test(text);
}

/** RFC 5545 line unfolding: a line starting with space or tab continues the previous one. */
function unfold(text: string): string[] {
  const out: string[] = [];
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && out.length) out[out.length - 1] += line.slice(1);
    else out.push(line);
  }
  return out;
}

function parseProp(line: string): Prop | null {
  // NAME;PARAM=a;PARAM2="b:c":value  (colons inside quoted params are legal)
  let inQ = false, colon = -1;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inQ = !inQ;
    else if (c === ":" && !inQ) { colon = i; break; }
  }
  if (colon < 0) return null;
  const head = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const parts: string[] = [];
  let cur = "", q = false;
  for (const c of head) {
    if (c === '"') q = !q;
    if (c === ";" && !q) { parts.push(cur); cur = ""; } else cur += c;
  }
  parts.push(cur);
  const name = parts.shift()!.toUpperCase();
  const params: Record<string, string> = {};
  for (const p of parts) {
    const eq = p.indexOf("=");
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { name, params, value };
}

const unescapeText = (s: string) => s.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim();

interface IcsDate { date: Date; allDay: boolean }

/** DTSTART/DTEND value forms: 20260312, 20260312T093000, 20260312T093000Z, with TZID or VALUE=DATE. */
function parseIcsDate(value: string, params: Record<string, string>): IcsDate | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  const allDay = params.VALUE === "DATE" || h === undefined;
  if (allDay) return { date: new Date(+y!, +mo! - 1, +d!, 12, 0, 0), allDay: true };
  if (z) return { date: new Date(Date.UTC(+y!, +mo! - 1, +d!, +h!, +mi!, +(s ?? 0))), allDay: false };
  // Floating or TZID time: keep the wall-clock time as written (it is the owner's own calendar).
  return { date: new Date(+y!, +mo! - 1, +d!, +h!, +mi!, +(s ?? 0)), allDay: false };
}

function parseDuration(v: string): number | null {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(v.trim());
  if (!m) return null;
  const mins = (+(m[2] ?? 0)) * 7 * 1440 + (+(m[3] ?? 0)) * 1440 + (+(m[4] ?? 0)) * 60 + (+(m[5] ?? 0)) + (+(m[6] ?? 0)) / 60;
  return m[1] === "-" ? -mins : mins;
}

const BYDAY: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

interface Rule { freq: string; interval: number; count?: number; until?: Date; byday: number[] }

function parseRrule(v: string): Rule | null {
  const kv: Record<string, string> = {};
  for (const p of v.split(";")) { const [k, val] = p.split("="); if (k && val) kv[k.toUpperCase()] = val; }
  const freq = (kv.FREQ ?? "").toUpperCase();
  if (freq !== "DAILY" && freq !== "WEEKLY") return null; // monthly/yearly rules are ignored
  const rule: Rule = { freq, interval: Math.max(1, parseInt(kv.INTERVAL ?? "1", 10) || 1), byday: [] };
  if (kv.COUNT) rule.count = parseInt(kv.COUNT, 10);
  if (kv.UNTIL) { const u = parseIcsDate(kv.UNTIL.replace(/Z$/, ""), {}); if (u) rule.until = new Date(u.date.getTime() + 86400000); }
  if (kv.BYDAY) {
    for (const d of kv.BYDAY.split(",")) {
      if (/^[+-]?\d/.test(d)) return null; // "2MO" style (monthly-ish) is unsupported
      const n = BYDAY[d.toUpperCase().slice(-2)];
      if (n !== undefined) rule.byday.push(n);
    }
  }
  return rule;
}

interface Ev {
  uid: string; summary: string; start: IcsDate; minutes: number; rule: Rule | null;
  exdates: Set<string>; recurrenceId?: string; cancelled: boolean;
}

export interface IcsOptions { /** Expand recurring events up to Dec 31 of this year. Default: later of event year and today's year. */ horizonYear?: number }

export function parseIcs(text: string, opts: IcsOptions = {}): Parsed {
  const events: Ev[] = [];
  let cur: Prop[] | null = null;
  for (const line of unfold(text)) {
    const up = line.trim().toUpperCase();
    if (up === "BEGIN:VEVENT") { cur = []; continue; }
    if (up === "END:VEVENT") {
      if (cur) { const e = buildEvent(cur); if (e) events.push(e); }
      cur = null; continue;
    }
    if (cur) { const p = parseProp(line); if (p) cur.push(p); }
  }

  const overrides = new Set<string>();
  for (const e of events) if (e.recurrenceId) overrides.add(`${e.uid}|${e.recurrenceId}`);

  const rows: Row[] = [];
  let skipped = 0;
  const push = (e: Ev, date: Date) => {
    rows.push({ date, label: e.summary, measure: Math.round(e.minutes), hasTime: true });
  };
  for (const e of events) {
    if (e.cancelled || e.start.allDay) { skipped++; continue; }
    if (!e.rule) { push(e, e.start.date); continue; }
    const horizonYear = opts.horizonYear ?? Math.max(e.start.date.getFullYear(), new Date().getFullYear());
    const horizon = new Date(horizonYear, 11, 31, 23, 59, 59);
    const limit = e.rule.until && e.rule.until < horizon ? e.rule.until : horizon;
    const startNum = dayNum(e.start.date);
    const startDow = e.start.date.getDay();
    const startMonday = startNum - ((startDow + 6) % 7);
    let made = 0;
    for (let i = 0; i < 4000; i++) {
      const occ = new Date(e.start.date.getFullYear(), e.start.date.getMonth(), e.start.date.getDate() + i,
        e.start.date.getHours(), e.start.date.getMinutes(), e.start.date.getSeconds());
      if (occ > limit) break;
      let hit: boolean;
      if (e.rule.freq === "DAILY") hit = i % e.rule.interval === 0;
      else {
        const week = Math.floor((startNum + i - startMonday) / 7);
        const days = e.rule.byday.length ? e.rule.byday : [startDow];
        hit = week % e.rule.interval === 0 && days.includes(occ.getDay());
      }
      if (!hit) continue;
      if (e.rule.count !== undefined && made >= e.rule.count) break;
      made++;
      const key = dayKey(occ);
      if (e.exdates.has(key)) continue;
      if (overrides.has(`${e.uid}|${key}`)) continue;
      push(e, occ);
    }
  }
  return {
    source: "ics", domain: "meetings", formatLabel: "Calendar (.ics)",
    unit: { singular: "meeting", plural: "meetings" },
    measure: { name: "minutes in meetings", unitLabel: "min", kind: "duration" },
    rows, skipped,
  };
}

function buildEvent(props: Prop[]): Ev | null {
  const get = (n: string) => props.find((p) => p.name === n);
  const ds = get("DTSTART");
  if (!ds) return null;
  const start = parseIcsDate(ds.value, ds.params);
  if (!start) return null;
  let minutes = 0;
  const de = get("DTEND");
  const dur = get("DURATION");
  if (de) {
    const end = parseIcsDate(de.value, de.params);
    if (end) minutes = (end.date.getTime() - start.date.getTime()) / 60000;
  } else if (dur) minutes = parseDuration(dur.value) ?? 0;
  if (!(minutes > 0)) minutes = start.allDay ? 0 : 30;
  const exdates = new Set<string>();
  for (const p of props) {
    if (p.name !== "EXDATE") continue;
    for (const v of p.value.split(",")) { const d = parseIcsDate(v, p.params); if (d) exdates.add(dayKey(d.date)); }
  }
  const rid = get("RECURRENCE-ID");
  const rr = get("RRULE");
  const ridDate = rid ? parseIcsDate(rid.value, rid.params) : null;
  return {
    uid: get("UID")?.value ?? Math.random().toString(36),
    summary: unescapeText(get("SUMMARY")?.value ?? "") || "Untitled meeting",
    start, minutes, rule: rr ? parseRrule(rr.value) : null, exdates,
    recurrenceId: ridDate ? dayKey(ridDate.date) : undefined,
    cancelled: (get("STATUS")?.value ?? "").toUpperCase() === "CANCELLED",
  };
}
