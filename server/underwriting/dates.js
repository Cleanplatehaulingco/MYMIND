"use strict";

/**
 * Carrier Navigator — date arithmetic for lookback periods.
 *
 * Lookback boundaries decide real placement outcomes, so the semantics here are
 * fixed, documented, and pinned by unit tests. Nothing in this file guesses:
 * a missing or unparseable date yields `null` and the caller must treat that as
 * UNKNOWN, never as "outside the lookback".
 *
 * Boundary convention
 * -------------------
 * A "24 month lookback" evaluated on 2026-07-30 covers the window starting
 * 2024-07-30. An event dated exactly 2024-07-30 sits ON the boundary.
 *
 *   boundary: "inclusive" (default) -> the boundary date is INSIDE the lookback
 *   boundary: "exclusive"           -> the boundary date is OUTSIDE the lookback
 *
 * Carriers word this differently ("within the past 2 years" vs "more than 2
 * years ago"), so each rule condition chooses its own boundary handling rather
 * than inheriting one hard-coded reading.
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Parses YYYY-MM-DD (or an ISO timestamp) into a UTC-midnight Date, else null. */
function parseDate(value) {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const text = String(value).trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  // Rejects impossible calendar dates such as 2026-02-31, which JS would roll over.
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return date;
}

function toISODate(value) {
  const date = parseDate(value);
  return date ? date.toISOString().slice(0, 10) : null;
}

/** Subtracts whole months, clamping the day-of-month (Mar 31 - 1 month = Feb 28/29). */
function subtractMonths(date, months) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const target = new Date(Date.UTC(year, month - months, 1));
  const daysInTargetMonth = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, daysInTargetMonth));
  return target;
}

/**
 * Whole months elapsed between an event and the evaluation date.
 * Returns null when either date is missing/unparseable, and a negative number
 * for future-dated events (used to flag contradictions).
 */
function monthsSince(eventDate, asOf) {
  const event = parseDate(eventDate);
  const now = parseDate(asOf);
  if (!event || !now) return null;
  let months = (now.getUTCFullYear() - event.getUTCFullYear()) * 12 + (now.getUTCMonth() - event.getUTCMonth());
  if (now.getUTCDate() < event.getUTCDate()) months -= 1;
  return months;
}

/** Whole years elapsed. Null when either date is missing/unparseable. */
function yearsSince(eventDate, asOf) {
  const months = monthsSince(eventDate, asOf);
  return months === null ? null : Math.floor(months / 12);
}

function daysBetween(fromDate, toDate) {
  const from = parseDate(fromDate);
  const to = parseDate(toDate);
  if (!from || !to) return null;
  return Math.round((to.getTime() - from.getTime()) / MS_PER_DAY);
}

/**
 * Is `eventDate` inside a lookback window of `months` ending at `asOf`?
 * Returns null (UNKNOWN) when the event date is missing — callers must not
 * treat a missing date as "outside".
 */
function withinLookback(eventDate, months, asOf, boundary = "inclusive") {
  const event = parseDate(eventDate);
  const now = parseDate(asOf);
  if (!event || !now) return null;
  const windowStart = subtractMonths(now, Number(months));
  const diff = event.getTime() - windowStart.getTime();
  if (diff > 0) return true;
  if (diff < 0) return false;
  return boundary === "inclusive";
}

function outsideLookback(eventDate, months, asOf, boundary = "inclusive") {
  const inside = withinLookback(eventDate, months, asOf, boundary);
  return inside === null ? null : !inside;
}

/** Age in whole years on `asOf`. Null when either date is missing. */
function ageOn(dateOfBirth, asOf) {
  const birth = parseDate(dateOfBirth);
  const now = parseDate(asOf);
  if (!birth || !now) return null;
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - birth.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < birth.getUTCDate())) age -= 1;
  return age;
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Resolves agent shorthand such as "approximately 3 years ago" into an ISO date.
 * Returns { date, approximate } so the UI can mark the value as estimated and
 * the review step can prompt for an exact date when a rule needs one.
 */
function resolveApproximateDate(input, asOf = todayISO()) {
  const text = String(input || "").trim().toLowerCase();
  if (!text) return { date: null, approximate: false };
  const exact = toISODate(text);
  if (exact) return { date: exact, approximate: false };

  const now = parseDate(asOf);
  if (!now) return { date: null, approximate: false };
  if (/^(today|now|current)$/.test(text)) return { date: toISODate(now), approximate: false };

  const relative = text.match(/(\d+)\s*(day|week|month|year)s?\s*ago/);
  if (relative) {
    const amount = Number(relative[1]);
    const unit = relative[2];
    if (unit === "month") return { date: toISODate(subtractMonths(now, amount)), approximate: true };
    if (unit === "year") return { date: toISODate(subtractMonths(now, amount * 12)), approximate: true };
    const days = unit === "week" ? amount * 7 : amount;
    return { date: toISODate(new Date(now.getTime() - days * MS_PER_DAY)), approximate: true };
  }

  // Bare year, e.g. "2019" -> mid-year estimate flagged as approximate.
  const yearOnly = text.match(/^(19|20)\d{2}$/);
  if (yearOnly) return { date: `${text}-07-01`, approximate: true };

  return { date: null, approximate: false };
}

module.exports = {
  MS_PER_DAY,
  ageOn,
  daysBetween,
  monthsSince,
  outsideLookback,
  parseDate,
  resolveApproximateDate,
  subtractMonths,
  toISODate,
  todayISO,
  withinLookback,
  yearsSince
};
