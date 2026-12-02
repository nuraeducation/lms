import { appConfig } from "./config";

const tz = () => appConfig.timeZone;

export function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "-";
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeZone: tz() }).format(new Date(date));
}

export function formatDateTime(date: Date | string | null | undefined): string {
  if (!date) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: tz(),
  }).format(new Date(date));
}

export function formatRelative(date: Date | string, now: Date = new Date()): string {
  const diffMs = new Date(date).getTime() - now.getTime();
  const rtf = new Intl.RelativeTimeFormat("id-ID", { numeric: "auto" });
  const abs = Math.abs(diffMs);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (abs < hour) return rtf.format(Math.round(diffMs / minute), "minute");
  if (abs < day) return rtf.format(Math.round(diffMs / hour), "hour");
  if (abs < 30 * day) return rtf.format(Math.round(diffMs / day), "day");
  return formatDate(date);
}

/** Selisih (ms) antara waktu lokal di zona `timeZone` dan UTC pada instan tertentu. */
function tzOffsetMs(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instant));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/**
 * Mengubah nilai input `datetime-local` (mis. "2026-12-10T23:59") yang dimaksudkan
 * sebagai waktu di zona `timeZone` menjadi objek Date (UTC).
 */
export function zonedInputToDate(value: string, timeZone: string = tz()): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let result = guess - tzOffsetMs(guess, timeZone);
  // Ulangi sekali untuk menangani pergantian DST.
  result = guess - tzOffsetMs(result, timeZone);
  return new Date(result);
}

/** Kebalikan dari zonedInputToDate: Date -> "YYYY-MM-DDTHH:mm" di zona `timeZone`. */
export function dateToZonedInput(date: Date | null | undefined, timeZone: string = tz()): string {
  if (!date) return "";
  const local = new Date(date.getTime() + tzOffsetMs(date.getTime(), timeZone));
  return local.toISOString().slice(0, 16);
}

export function daysAgo(days: number, from: Date = new Date()): Date {
  return new Date(from.getTime() - days * 24 * 60 * 60 * 1000);
}
