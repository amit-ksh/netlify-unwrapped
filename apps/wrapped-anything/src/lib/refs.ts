import type { DeckStats, StoryCard } from "../../shared/api";
import { fmtDec, fmtDuration, fmtInt, fmtIso, fmtMoney } from "./format";

/** A number card resolved from a stat ref. The AI writes words, we render these values. */
export interface NumberView {
  prefix: string;
  value: number | null;
  decimals: number;
  suffix: string;
  /** Static text instead of a count-up (durations, words). */
  text?: string;
  caption: string;
}

const isSymbol = (u: string) => u.length > 0 && u.length <= 3 && !/[a-z0-9]/i.test(u);

export function resolveNumber(stats: DeckStats, ref: StoryCard["ref"], pick?: string): NumberView {
  const u = stats.unit;
  switch (ref) {
    case "activeDays": return { prefix: "", value: stats.activeDays, decimals: 0, suffix: "", caption: stats.activeDays === 1 ? "active day" : "active days" };
    case "measure": {
      const m = stats.measure;
      if (!m) break;
      if (isSymbol(m.unitLabel)) return { prefix: m.unitLabel, value: m.total, decimals: m.total >= 100 ? 0 : 2, suffix: "", caption: m.name };
      if (/^(min|mins|minutes?)$/i.test(m.unitLabel)) {
        const hrs = m.total / 60;
        return { prefix: "", value: Math.round(hrs), decimals: 0, suffix: "", caption: m.name.replace(/minutes/i, "hours") };
      }
      return { prefix: "", value: m.total, decimals: m.total >= 100 ? 0 : 1, suffix: "", caption: m.unitLabel || m.name };
    }
    case "longestStreak": return { prefix: "", value: stats.longestStreak.days, decimals: 0, suffix: "", caption: "days in a row" };
    case "longestGap": return { prefix: "", value: stats.longestGap.days, decimals: 0, suffix: "", caption: `days without a ${u.singular}` };
    case "busiestDay": return { prefix: "", value: stats.busiestDay.count, decimals: 0, suffix: "", caption: `${u.plural} on ${fmtIso(stats.busiestDay.date)}` };
    case "rating": {
      const r = stats.rating;
      if (!r) break;
      return { prefix: "", value: r.avg, decimals: 2, suffix: "", caption: `average rating out of ${r.max}` };
    }
    case "extras": {
      const e = stats.extras.find((x) => x.key === pick) ?? stats.extras[0];
      if (!e) break;
      if (typeof e.value === "string" || e.format === "text") return { prefix: "", value: null, decimals: 0, suffix: "", text: String(e.value), caption: e.label };
      if (e.format === "percent") return { prefix: "", value: Math.round(e.value * 100), decimals: 0, suffix: "%", caption: e.label };
      if (e.format === "duration") return { prefix: "", value: null, decimals: 0, suffix: "", text: fmtDuration(e.value), caption: e.label };
      if (e.format === "money") return { prefix: isSymbol(stats.measure?.unitLabel ?? "") ? stats.measure!.unitLabel : "", value: e.value, decimals: e.value >= 100 ? 0 : 2, suffix: "", caption: e.label };
      return { prefix: "", value: e.value, decimals: Number.isInteger(e.value) ? 0 : 1, suffix: "", caption: e.label };
    }
    case "top": {
      const t = stats.top[0];
      if (t) return { prefix: "", value: t.count, decimals: 0, suffix: "", caption: `${t.count === 1 ? u.singular : u.plural} with ${t.label}` };
      break;
    }
    default: break;
  }
  return { prefix: "", value: stats.count, decimals: 0, suffix: "", caption: stats.count === 1 ? u.singular : u.plural };
}

export function formatNumberView(v: NumberView, n: number): string {
  if (v.value === null) return v.text ?? "";
  const body = v.decimals > 0 ? fmtDec(n, v.decimals) : fmtInt(n);
  return `${v.prefix}${body}${v.suffix}`;
}

export function moneyOrDec(n: number, label: string): string {
  return isSymbol(label) ? fmtMoney(n, label) : fmtDec(n);
}
