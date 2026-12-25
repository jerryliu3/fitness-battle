"use client";

import { useMemo } from "react";
import {
  MEDAL_GOLD,
  PARTICIPANT_UNSELECTED_SILVER,
  activeWeeklyGoalSports,
  competeNow,
  sportById,
  weeklyGoalProgress,
  type CompeteState,
} from "@fitness-battle/shared";
import styles from "./weekly-goal-card.module.css";

export function WeeklyGoalCard({ state }: { state: CompeteState }) {
  const items = useMemo(() => {
    const now = competeNow(state);
    return activeWeeklyGoalSports(state, now).map((sport) => weeklyGoalProgress(state, sport, now));
  }, [state]);

  if (items.length === 0) return null;

  return (
    <section className={styles.card} aria-label="Weekly goal progress">
      <div className={styles.header}>
        <span className={styles.title}>Weekly goal</span>
      </div>
      <div className={styles.rows}>
        {items.map((item) => {
          const accent = item.reached ? MEDAL_GOLD.srgb : PARTICIPANT_UNSELECTED_SILVER;
          return (
            <div key={item.sport} className={styles.row}>
              <div className={styles.rowTop}>
                <span className={styles.sport}>{sportById(item.sport).name}</span>
                <span className={styles.metrics} style={{ color: accent }}>
                  {item.reached ? `✓ ${item.currentLabel} / ${item.targetLabel}` : `${item.currentLabel} / ${item.targetLabel}`}
                </span>
              </div>
              <div className={styles.track} aria-hidden="true">
                <div
                  className={styles.fill}
                  style={{ width: `${item.barPercent}%`, background: accent }}
                />
              </div>
              <span className={styles.hint} style={item.reached ? { color: MEDAL_GOLD.srgb } : undefined}>
                {item.paceHint}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
