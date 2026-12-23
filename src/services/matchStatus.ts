import type { Match } from "../types";

export type MatchStatusCategory = "upcoming" | "live" | "finished" | "unknown";

/**
 * Returns the exact status category for a match.
 * STRICT RULE: Matches with status 'Not Started', 'Scheduled', 'Programmé' or 'À venir'
 * must NEVER be categorized as live.
 */
export function getMatchStatusCategory(match: Match): MatchStatusCategory {
  const status = match.strStatus?.trim().toLowerCase() ?? "";

  // 1. Explicit Upcoming / Scheduled
  if (
    !status ||
    ["not started", "scheduled", "upcoming", "ns", "tbd", "time to be defined", "programmé", "programme", "à venir", "a venir"].includes(status) ||
    /^(?:mon|tue|wed|thu|fri|sat|sun|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\d{1,2}:\d{2}|.*(?:am|pm|est|utc)).*$/i.test(status)
  ) {
    return "upcoming";
  }

  // 2. Explicit Finished
  if (
    /finished|full time|after extra time|after penalties|ended|complete/.test(status) ||
    ["ft", "aet", "pen"].includes(status)
  ) {
    return "finished";
  }

  // 3. Real Live In-Progress
  if (
    /^(?:1h|2h|ht|et|p|live|in play|in progress|half[- ]?time|extra time|penalt(?:y|ies)(?: shootout)?|break|first half|second half)(?:$|[\s\d])/.test(status) ||
    /^\d+(?:\+\d+)?['’′]$/.test(status)
  ) {
    return "live";
  }

  return "upcoming";
}

export function getMatchStatusLabel(match: Match): string {
  switch (getMatchStatusCategory(match)) {
    case "upcoming":
      return "À venir";
    case "live":
      return "En direct";
    case "finished":
      return "Terminé";
    default:
      return match.strStatus?.trim() || "Statut indisponible";
  }
}

export function getActualMatchScore(match: Match): string | null {
  const statusCategory = getMatchStatusCategory(match);
  if (statusCategory !== "live" && statusCategory !== "finished") {
    return null;
  }

  const { intHomeScore, intAwayScore } = match;
  if (
    intHomeScore === null ||
    intHomeScore === undefined ||
    intAwayScore === null ||
    intAwayScore === undefined ||
    intHomeScore === "" ||
    intAwayScore === ""
  ) {
    return null;
  }

  const homeScore = Number(intHomeScore);
  const awayScore = Number(intAwayScore);
  if (
    !Number.isInteger(homeScore) ||
    !Number.isInteger(awayScore) ||
    homeScore < 0 ||
    awayScore < 0
  ) {
    return null;
  }

  return `${homeScore} - ${awayScore}`;
}

export function getActualMatchScoreLabel(match: Match): string {
  switch (getMatchStatusCategory(match)) {
    case "live":
      return "Score en direct";
    case "finished":
      return "Résultat réel";
    default:
      return "Score réel";
  }
}

export const LIVE_WINDOW_MS = 2 * 60 * 60 * 1000;

export function parseMatchKickoff(match: Match): Date | null {
  const datePart = match.dateEvent?.trim();
  if (!datePart) {
    return null;
  }

  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(datePart);
  if (!dateMatch) {
    return null;
  }

  let hours = 0;
  let minutes = 0;
  const timeMatch = /^(\d{1,2}):(\d{2})/.exec(match.strTime?.trim() ?? "");
  if (timeMatch) {
    hours = Number(timeMatch[1]);
    minutes = Number(timeMatch[2]);
  }

  const kickoff = new Date(
    Number(dateMatch[1]),
    Number(dateMatch[2]) - 1,
    Number(dateMatch[3]),
    hours,
    minutes,
    0,
    0
  );

  return Number.isNaN(kickoff.getTime()) ? null : kickoff;
}

export function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

export function isMatchPublishable(match: Match, _now?: Date): boolean {
  return Boolean(match && match.strHomeTeam && match.strAwayTeam);
}

export type MatchScheduleState = "en-cours" | "a-venir" | "termine" | "inconnu";

export function getMatchScheduleState(match: Match, _now: Date = new Date()): MatchScheduleState {
  const category = getMatchStatusCategory(match);
  if (category === "live") {
    return "en-cours";
  }
  if (category === "finished") {
    return "termine";
  }
  return "a-venir";
}
