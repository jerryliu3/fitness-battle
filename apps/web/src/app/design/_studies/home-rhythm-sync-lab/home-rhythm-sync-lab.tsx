"use client";

import {
  HOME_RHYTHM_AURORA_FADE_MS,
  HOME_RHYTHM_AURORA_GROW_MS,
  HOME_RHYTHM_AURORA_HOLD_MS,
  HOME_RHYTHM_AURORA_MIN_SWEEP_MINUTES,
  HOME_RHYTHM_AURORA_SPEED,
  HOME_RHYTHM_CATCHUP_MS,
  HOME_RHYTHM_SYNC_MIN_GAP_MINUTES,
  HOME_RHYTHM_SYNC_UI_DELAY_MS,
  homeRhythmAuroraSweepFrame,
  homeRhythmCatchupEase,
  shouldShowHomeRhythmSyncGap,
} from "@fitness-battle/shared";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./home-rhythm-sync-lab.css";

const CX = 150;
const CY = 140;
const R = 100;
const SW = 31;
const VW = 300;
const VH = 280;

function rhythmPoint(angleDeg: number, radius = R): [number, number] {
  const angle = (angleDeg * Math.PI) / 180;
  return [CX + radius * Math.sin(angle), CY - radius * Math.cos(angle)];
}

function arcPath(aDeg: number, bDeg: number, radius = R): string {
  if (bDeg - aDeg < 0.01) return "";
  const [x1, y1] = rhythmPoint(aDeg, radius);
  const [x2, y2] = rhythmPoint(bDeg, radius);
  const large = bDeg - aDeg > 180 ? 1 : 0;
  return `M${x1.toFixed(2)} ${y1.toFixed(2)} A${radius} ${radius} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

function formatMinute(m: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.round(m)));
  const h = Math.floor(clamped / 60);
  const min = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

function auroraPhaseName(elapsedMs: number, speed: number): string {
  const grow = HOME_RHYTHM_AURORA_GROW_MS / speed;
  const fade = HOME_RHYTHM_AURORA_FADE_MS / speed;
  const hold = HOME_RHYTHM_AURORA_HOLD_MS / speed;
  const cycle = grow + fade + hold;
  const phase = ((elapsedMs % cycle) + cycle) % cycle;
  if (phase < grow) return "grow";
  if (phase < grow + fade) return "fade";
  return "hold";
}

const SYNC_ICON =
  "M 21 4.5 V 9 a 0.75 0.75 0 0 1 -0.75 0.75 H 15.75 a 0.75 0.75 0 0 1 0 -1.5 h 2.689688 L 17.068125 6.878438 a 7.45875 7.45875 0 0 0 -5.262188 -2.196562 h -0.042188 A 7.455 7.455 0 0 0 6.524063 6.816562 0.75 0.75 0 0 1 5.475937 5.744063 a 9 9 0 0 1 12.65625 0.074063 L 19.5 7.189687 V 4.5 a 0.75 0.75 0 0 1 1.5 0 Z M 17.475938 17.183438 a 7.5 7.5 0 0 1 -10.544062 -0.061875 L 5.560313 15.75 H 8.25 a 0.75 0.75 0 0 0 0 -1.5 H 3.75 a 0.75 0.75 0 0 0 -0.75 0.75 v 4.5 a 0.75 0.75 0 0 0 1.5 0 V 16.810313 l 1.371563 1.371563 A 8.946563 8.946563 0 0 0 12.1875 20.818125 h 0.049688 a 8.94 8.94 0 0 0 6.287812 -2.562187 0.75 0.75 0 0 0 -1.048125 -1.0725 Z";

export function HomeRhythmSyncLab() {
  const [anchorMinute, setAnchorMinute] = useState(420);
  const [nowMinute, setNowMinute] = useState(540);
  const [syncing, setSyncing] = useState(false);
  const [showChrome, setShowChrome] = useState(false);
  const [catchup, setCatchup] = useState(1);
  const [catchupActive, setCatchupActive] = useState(false);
  const [auroraElapsed, setAuroraElapsed] = useState(0);
  const [speed, setSpeed] = useState(HOME_RHYTHM_AURORA_SPEED);
  const catchupStart = useRef<number | null>(null);

  const gapEligible = shouldShowHomeRhythmSyncGap(anchorMinute, nowMinute);
  const showAurora = syncing && showChrome && gapEligible;

  const resetCatchup = useCallback(() => {
    catchupStart.current = null;
    setCatchupActive(false);
    setCatchup(1);
  }, []);

  const startCatchup = useCallback(() => {
    catchupStart.current = performance.now();
    setCatchup(0);
    setCatchupActive(true);
  }, []);

  useEffect(() => {
    if (!syncing) {
      setShowChrome(false);
      return;
    }
    resetCatchup();
    const timer = setTimeout(() => setShowChrome(true), HOME_RHYTHM_SYNC_UI_DELAY_MS);
    return () => clearTimeout(timer);
  }, [syncing, resetCatchup]);

  useEffect(() => {
    if (!showAurora) {
      setAuroraElapsed(0);
      return;
    }
    const t0 = performance.now();
    let id = 0;
    const tick = () => {
      setAuroraElapsed(performance.now() - t0);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [showAurora]);

  useEffect(() => {
    if (!catchupActive) return;
    let id = 0;
    const tick = () => {
      const start = catchupStart.current ?? performance.now();
      const t = Math.min(1, (performance.now() - start) / HOME_RHYTHM_CATCHUP_MS);
      setCatchup(homeRhythmCatchupEase(t));
      if (t < 1) id = requestAnimationFrame(tick);
      else {
        setCatchupActive(false);
        setAnchorMinute(nowMinute);
      }
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [catchupActive, nowMinute]);

  const auroraFrame = useMemo(
    () => (showAurora ? homeRhythmAuroraSweepFrame(auroraElapsed, speed) : { u: 0, opacity: 0, active: false }),
    [showAurora, auroraElapsed, speed],
  );

  const displayMinute = useMemo(() => {
    if (catchupActive || (catchup > 0 && catchup < 1)) {
      return anchorMinute + (nowMinute - anchorMinute) * catchup;
    }
    if (syncing) return Math.min(nowMinute, anchorMinute);
    return nowMinute;
  }, [anchorMinute, nowMinute, syncing, catchup, catchupActive]);

  const auroraSweep = useMemo(() => {
    if (!showAurora) return null;
    const span = nowMinute - anchorMinute;
    const travel = span * auroraFrame.u;
    if (!auroraFrame.active || travel < HOME_RHYTHM_AURORA_MIN_SWEEP_MINUTES) return null;
    const tipMinute = anchorMinute + travel;
    const shimmer = 0.85 + 0.15 * Math.sin(auroraFrame.u * Math.PI);
    return {
      d: arcPath((anchorMinute / 1440) * 360, (tipMinute / 1440) * 360 + 0.25),
      opacity: auroraFrame.opacity * shimmer,
      tip: rhythmPoint((tipMinute / 1440) * 360 + 0.25),
    };
  }, [showAurora, anchorMinute, nowMinute, auroraFrame]);

  const endAngle = (displayMinute / 1440) * 360;
  const [endX, endY] = rhythmPoint(endAngle);
  const syncCenter = syncing;

  function beginSync() {
    resetCatchup();
    setSyncing(true);
  }

  function finishSync() {
    setSyncing(false);
    if (gapEligible) startCatchup();
    else setAnchorMinute(nowMinute);
  }

  return (
    <div className="hrs-lab">
      <aside aria-label="Home rhythm sync controls">
        <Link className="hrs-back" href="/design">
          ← Design lab
        </Link>
        <h1>Home rhythm · aurora sync</h1>
        <p className="hrs-stats">
          Production-shared timing from <code>@fitness-battle/shared</code>. Use this to judge grow, fade, hold, and
          catch-up before exercising on device.
        </p>

        <fieldset>
          <legend>Gap</legend>
          <label>
            Anchor (last hydrated) — {formatMinute(anchorMinute)}
            <input
              type="range"
              min={0}
              max={1380}
              step={5}
              value={anchorMinute}
              onChange={e => setAnchorMinute(Number(e.target.value))}
            />
          </label>
          <label>
            Now — {formatMinute(nowMinute)}
            <input
              type="range"
              min={anchorMinute + HOME_RHYTHM_SYNC_MIN_GAP_MINUTES}
              max={1439}
              step={1}
              value={nowMinute}
              onChange={e => setNowMinute(Number(e.target.value))}
            />
          </label>
          <p className="hrs-stats">Gap {nowMinute - anchorMinute} min · eligible {gapEligible ? "yes" : "no"}</p>
        </fieldset>

        <fieldset>
          <legend>Aurora speed</legend>
          <div className="hrs-pills">
            {[1, 1.5, 2].map(v => (
              <button key={v} type="button" aria-pressed={speed === v} onClick={() => setSpeed(v)}>
                {v}×
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>Scenario</legend>
          <button type="button" className="hrs-primary" onClick={beginSync} disabled={syncing || !gapEligible}>
            Start background sync
          </button>
          <button
            type="button"
            className="hrs-primary"
            style={{ marginTop: 8 }}
            onClick={finishSync}
            disabled={!syncing}
          >
            Sync complete → catch-up
          </button>
          <button
            type="button"
            style={{ marginTop: 8 }}
            onClick={() => {
              setSyncing(false);
              resetCatchup();
              setAnchorMinute(420);
              setNowMinute(540);
            }}
          >
            Reset demo
          </button>
        </fieldset>

        <div className="hrs-stats">
          <div>Chrome delay: {showChrome ? "visible" : syncing ? "waiting…" : "off"}</div>
          <div>
            Aurora phase: {showAurora ? auroraPhaseName(auroraElapsed, speed) : "—"} · u {auroraFrame.u.toFixed(3)} · α{" "}
            {auroraFrame.opacity.toFixed(3)}
          </div>
          <div>
            Knob display: {formatMinute(displayMinute)} · catch-up {catchupActive ? "running" : catchup >= 1 ? "done" : "idle"}
          </div>
        </div>
      </aside>

      <div className="hrs-dial-wrap">
        <svg width={270} height={(270 * VH) / VW} viewBox={`0 0 ${VW} ${VH}`} role="img" aria-label="Daily rhythm dial preview">
          <defs>
            <linearGradient id="hrs-aurora-a" x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#e8a845" />
              <stop offset="38%" stopColor="#7ed4a8" />
              <stop offset="72%" stopColor="#6ec8e8" />
              <stop offset="100%" stopColor="#c8b0ff" />
            </linearGradient>
            <linearGradient id="hrs-aurora-b" x1="12%" y1="0%" x2="88%" y2="100%">
              <stop offset="0%" stopColor="#ffd38a" stopOpacity={0.95} />
              <stop offset="45%" stopColor="#9af0c8" stopOpacity={0.88} />
              <stop offset="100%" stopColor="#8fdcff" stopOpacity={0.82} />
            </linearGradient>
          </defs>
          <circle cx={CX} cy={CY} r={R} fill="none" stroke="#26333a" strokeWidth={SW + 14} />
          <path
            d={arcPath(0, (anchorMinute / 1440) * 360 + 0.25)}
            fill="none"
            stroke="#84a99f"
            strokeWidth={SW}
            opacity={0.7}
          />
          {auroraSweep ? (
            <>
              <path
                d={auroraSweep.d}
                fill="none"
                stroke="url(#hrs-aurora-a)"
                strokeWidth={SW}
                strokeLinecap="butt"
                opacity={auroraSweep.opacity * 0.92}
              />
              <path
                d={auroraSweep.d}
                fill="none"
                stroke="url(#hrs-aurora-b)"
                strokeWidth={SW}
                strokeLinecap="butt"
                opacity={auroraSweep.opacity * 0.58}
              />
              <circle cx={auroraSweep.tip[0]} cy={auroraSweep.tip[1]} r={SW / 2} fill="url(#hrs-aurora-b)" opacity={auroraSweep.opacity} />
            </>
          ) : null}
          <path d={arcPath(0, endAngle + 0.25)} fill="none" stroke="#6ec8e8" strokeWidth={SW} />
          <circle cx={endX} cy={endY} r={SW / 2} fill="#6ec8e8" />
        </svg>
        <div className="hrs-center">
          <strong>{syncCenter ? "Syncing" : formatMinute(displayMinute)}</strong>
          {!syncCenter ? <span>Now</span> : null}
          {syncCenter ? (
            <svg className="hrs-sync-icon" viewBox="0 0 24 24" aria-hidden>
              <path d={SYNC_ICON} fill="#9aadb8" />
            </svg>
          ) : null}
        </div>
      </div>
    </div>
  );
}