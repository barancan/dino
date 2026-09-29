/** Pure formatting helpers. No Intl.RelativeTimeFormat dependency on a clock at
 *  import time — always takes `now` explicitly so exported/frozen renders are
 *  reproducible (ADR 0007: no primitive may reach for ambient state at render). */
export function formatRelativeTime(iso: string, now: Date = new Date()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return iso;
  const diffMs = now.getTime() - then;
  const abs = Math.abs(diffMs);
  const MIN = 60_000;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;
  const WEEK = 7 * DAY;
  const future = diffMs < 0;
  let value: number;
  let unit: string;
  if (abs < MIN) {
    return "just now";
  } else if (abs < HOUR) {
    value = Math.round(abs / MIN);
    unit = "minute";
  } else if (abs < DAY) {
    value = Math.round(abs / HOUR);
    unit = "hour";
  } else if (abs < WEEK) {
    value = Math.round(abs / DAY);
    unit = "day";
  } else {
    value = Math.round(abs / WEEK);
    unit = "week";
  }
  const plural = value === 1 ? unit : `${unit}s`;
  return future ? `in ${value} ${plural}` : `${value} ${plural} ago`;
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

export function formatDelta(value: number): string {
  const sign = value > 0 ? "+" : value < 0 ? "" : "±";
  return `${sign}${formatNumber(value)}`;
}
