import React, { useEffect, useMemo, useState } from "react";
import { AnalyzedMatch } from "../types";
import { MatchCard } from "./MatchCard";
import {
  getMatchScheduleState,
  isMatchPublishable,
  parseMatchKickoff,
  startOfLocalDay,
  type MatchScheduleState,
} from "../services/matchStatus";
import { Calendar as CalendarIcon, Clock, Radio, CheckCircle2, CalendarClock } from "lucide-react";

interface ScheduleCalendarProps {
  matches: AnalyzedMatch[];
  onSelect: (item: AnalyzedMatch) => void;
  favorites: string[];
  onToggleFavorite: (matchId: string) => void;
}

type ScheduleFilter = "tout" | "en-cours" | "a-venir";

interface ScheduleDay {
  key: string;
  label: string;
  items: AnalyzedMatch[];
  liveCount: number;
}

const STATE_LABEL: Record<MatchScheduleState, string> = {
  "en-cours": "En cours",
  "a-venir": "À venir",
  termine: "Terminé",
  inconnu: "À confirmer",
};

const STATE_CLASS: Record<MatchScheduleState, string> = {
  "en-cours": "live",
  "a-venir": "upcoming",
  termine: "finished",
  inconnu: "unknown",
};

function timeLabel(match: AnalyzedMatch): string {
  const kickoff = parseMatchKickoff(match.match);
  if (!kickoff) {
    return match.match.strTime?.trim() || "--:--";
  }
  return `${String(kickoff.getHours()).padStart(2, "0")}:${String(kickoff.getMinutes()).padStart(2, "0")}`;
}

function dayLabel(day: Date, todayStart: Date): string {
  const diffDays = Math.round((day.getTime() - todayStart.getTime()) / 86_400_000);
  if (diffDays === 0) return "Aujourd'hui";
  if (diffDays === 1) return "Demain";
  const formatted = new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(day);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export const ScheduleCalendar: React.FC<ScheduleCalendarProps> = ({
  matches,
  onSelect,
  favorites,
  onToggleFavorite,
}) => {
  const [now, setNow] = useState<Date>(() => new Date());
  const [filter, setFilter] = useState<ScheduleFilter>("tout");

  // Horloge continue : rafraîchit l'état des matchs toutes les 30 secondes.
  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(interval);
  }, []);

  const publishable = useMemo(
    () => matches.filter((item) => isMatchPublishable(item.match, now)),
    [matches, now]
  );

  const liveCount = publishable.filter(
    (item) => getMatchScheduleState(item.match, now) === "en-cours"
  ).length;
  const upcomingCount = publishable.filter(
    (item) => getMatchScheduleState(item.match, now) === "a-venir"
  ).length;

  const filtered = useMemo(() => {
    if (filter === "tout") return publishable;
    return publishable.filter((item) => getMatchScheduleState(item.match, now) === filter);
  }, [publishable, filter, now]);

  const days = useMemo<ScheduleDay[]>(() => {
    const todayStart = startOfLocalDay(now);
    const groups = new Map<number, AnalyzedMatch[]>();

    for (const item of filtered) {
      const kickoff = parseMatchKickoff(item.match);
      const key = kickoff ? startOfLocalDay(kickoff).getTime() : todayStart.getTime() + 86_400_000 * 10_000;
      const bucket = groups.get(key);
      if (bucket) {
        bucket.push(item);
      } else {
        groups.set(key, [item]);
      }
    }

    return Array.from(groups.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([key, items]) => {
        const sorted = [...items].sort((a, b) => {
          const ka = parseMatchKickoff(a.match)?.getTime() ?? 0;
          const kb = parseMatchKickoff(b.match)?.getTime() ?? 0;
          if (ka !== kb) return ka - kb;
          return a.match.strHomeTeam.localeCompare(b.match.strHomeTeam);
        });
        return {
          key: String(key),
          label: dayLabel(new Date(key), todayStart),
          items: sorted,
          liveCount: sorted.filter(
            (item) => getMatchScheduleState(item.match, now) === "en-cours"
          ).length,
        };
      });
  }, [filtered, now]);

  const clockLabel = new Intl.DateTimeFormat("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(now);
  const dateLabel = new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(now);

  return (
    <div className="rubric-view">
      <div className="rubric-view-header">
        <h2><CalendarIcon size={22} /> Calendrier continu</h2>
        <p>Programme horaire en continu à partir du 13/12/2026 — matchs disponibles et en cours.</p>
      </div>

      <div className="schedule-statusbar">
        <div className="schedule-clock" aria-live="polite">
          <Clock size={16} />
          <strong>{clockLabel}</strong>
          <span>{dateLabel}</span>
        </div>
        <div className="schedule-counters">
          <button
            className={`schedule-counter ${filter === "en-cours" ? "active" : ""}`}
            onClick={() => setFilter(filter === "en-cours" ? "tout" : "en-cours")}
          >
            <Radio size={14} /> En cours <strong>{liveCount}</strong>
          </button>
          <button
            className={`schedule-counter ${filter === "a-venir" ? "active" : ""}`}
            onClick={() => setFilter(filter === "a-venir" ? "tout" : "a-venir")}
          >
            <CalendarClock size={14} /> À venir <strong>{upcomingCount}</strong>
          </button>
          <button
            className={`schedule-counter ${filter === "tout" ? "active" : ""}`}
            onClick={() => setFilter("tout")}
          >
            <CheckCircle2 size={14} /> Programme <strong>{publishable.length}</strong>
          </button>
        </div>
      </div>

      {days.length === 0 ? (
        <div className="message" style={{ borderLeft: "4px solid var(--warning)", padding: "20px" }}>
          <strong>Aucune rencontre programmée pour ce filtre.</strong>
        </div>
      ) : (
        days.map((day) => (
          <section key={day.key} className="schedule-day">
            <div className="schedule-day-header">
              <strong>{day.label}</strong>
              <span>
                {day.items.length} rencontre{day.items.length > 1 ? "s" : ""}
                {day.liveCount > 0 ? ` · ${day.liveCount} en cours` : ""}
              </span>
            </div>
            <div className="schedule-timeline">
              {day.items.map((item) => {
                const state = getMatchScheduleState(item.match, now);
                return (
                  <div className="schedule-slot" key={item.match.idEvent}>
                    <div className="schedule-time">
                      <strong>{timeLabel(item)}</strong>
                      <span className={`status-pill ${STATE_CLASS[state]}`}>
                        {STATE_LABEL[state]}
                      </span>
                    </div>
                    <div className="schedule-card">
                      <MatchCard
                        item={item}
                        onSelect={onSelect}
                        isFavorite={favorites.includes(item.match.idEvent)}
                        onToggleFavorite={onToggleFavorite}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))
      )}
    </div>
  );
};
