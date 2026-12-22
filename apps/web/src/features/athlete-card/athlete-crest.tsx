"use client";

import { memo, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useReducedMotion } from "motion/react";
import { APP_TIMEZONE, countryFlagEmoji, countryName, RANK_MATERIALS, RANK_SYMBOL_GEOMETRY, rankSymbolForRankName, type AthleteCardModel } from "@fitness-battle/shared";
import { cardOptics, REST_POSE } from "./card-optics";
import { useCardRotation } from "./use-card-rotation";
import styles from "./athlete-crest.module.css";

const WIDTH = 320, HEIGHT = 408;
const { size: WREATH, portrait: APERTURE } = RANK_SYMBOL_GEOMETRY;
const WREATH_FRAME = {
  width: `${(WREATH / APERTURE.size) * 100}%`,
  height: `${(WREATH / APERTURE.size) * 100}%`,
  left: `${(-APERTURE.x / APERTURE.size) * 100}%`,
  top: `${(-APERTURE.y / APERTURE.size) * 100}%`,
};
const POINTS = [[24, 0], [296, 0], [320, 28], [320, 284], [300, 338], [160, 408], [20, 338], [0, 284], [0, 28]];
const POLY = POINTS.map(([x, y]) => `${x},${y}`).join(" ");
const CLIP = `polygon(${POINTS.map(([x, y]) => `${x / WIDTH * 100}% ${y / HEIGHT * 100}%`).join(",")})`;
function ShieldFrame() {
  return <svg className={styles.frame} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} fill="none" aria-hidden="true">
    <polygon points={POLY} stroke="var(--rim)" strokeWidth="14" strokeLinejoin="miter" />
    <polygon points={POLY} stroke="var(--bevel)" strokeWidth="2.5" strokeLinejoin="miter" transform="translate(160 204) scale(0.958 0.967) translate(-160 -204)" />
    <polygon points={POLY} stroke="var(--rule)" strokeWidth="1.2" strokeLinejoin="miter" transform="translate(160 204) scale(0.935 0.948) translate(-160 -204)" />
  </svg>;
}
function BrandMark({ src }: { src: string }) {
  const mask = `url("${src}")`;
  return <span className={styles.logo} role="img" aria-label="Overtaek" style={{ WebkitMaskImage: mask, maskImage: mask }} />;
}
function FittedValue({ value }: { value: string | number }) {
  const text = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const span = text.current;
    const slot = span?.parentElement;
    if (!span || !slot) return;
    const fit = () => {
      // Layout widths exclude the card’s 3D transform and the text’s own scale.
      const natural = parseFloat(getComputedStyle(span).width);
      const available = parseFloat(getComputedStyle(slot).width);
      span.style.scale = natural > available ? String(available / natural) : "";
    };
    fit();
    void document.fonts.ready.then(fit);
    const observer = new ResizeObserver(fit);
    observer.observe(slot);
    observer.observe(span);
    return () => observer.disconnect();
  }, [value]);
  return <span ref={text} className={styles.fittedValue}>{value}</span>;
}

function Stat({ value, label, dim = false }: { value: string | number; label: string; dim?: boolean }) {
  return <div className={styles.stat} data-dim={dim}><strong><FittedValue value={value} /></strong><span>{label}</span></div>;
}
function RecordDate({ date, timeZone }: { date: string; timeZone: string }) {
  return <time dateTime={date}>{new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone })}</time>;
}

/** The selected Crest composition, with Goalmaxxing's actual alloy optics. */
export const AthleteCrest = memo(function AthleteCrest({ model, active = true, assets }: { model: AthleteCardModel; active?: boolean; assets?: Record<string, string> }) {
  const still = Boolean(useReducedMotion()) || !active;
  const rotation = useCardRotation(still);
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const details = rotation.backVisible;
  const photo = model.avatarUrl && model.avatarUrl !== failedPhoto;
  const flag = countryFlagEmoji(model.countryCode);
  const personalBests = model.personalBests ?? [];
  const brand = assets?.brand ?? "/brand/overtaek/mark-transparent.png";
  const rank = model.design ?? rankSymbolForRankName(model.rank);
  const material = model.rank || model.design ? RANK_MATERIALS[rank] : null;
  const materialVars = material ? ({
    "--m1": material.surface,
    "--m2": material.mid,
    "--m3": material.deep,
    "--rim": material.rim,
    "--edge": material.edge,
  } as CSSProperties) : undefined;
  return <section className={styles.crest} aria-label="Athlete card" data-still={still} data-rank={material ? rank : undefined} style={materialVars}>
    {!still ? (
      <button
        type="button"
        className={styles.poseReset}
        aria-label="Reset card position"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={rotation.reset}
      >
        ↺
      </button>
    ) : null}
    <div ref={rotation.stage} className={styles.stage} style={cardOptics(REST_POSE) as CSSProperties} {...rotation.stageHandlers}>
      <div className={styles.shadow} aria-hidden="true" />
      <div className={styles.object} style={{ "--clip": CLIP, aspectRatio: `${WIDTH} / ${HEIGHT}` } as CSSProperties} tabIndex={0} role="group" aria-label={`${model.name} athlete card`} {...rotation.cardHandlers}>
        <div className={styles.body} aria-hidden="true">{POINTS.map(([x, y], i) => {
          const [nx, ny] = POINTS[(i + 1) % POINTS.length];
          const angle = Math.atan2(ny - y, nx - x);
          return <span key={i} className={styles.edge} style={{ left: `${x / WIDTH * 100}%`, top: `${y / HEIGHT * 100}%`, width: `${(Math.hypot(nx - x, ny - y) / WIDTH * 100 + .08).toFixed(6)}cqi`, "--turn": `${(angle * 180 / Math.PI).toFixed(6)}deg`, "--nx": Math.sin(angle).toFixed(6), "--ny": (-Math.cos(angle)).toFixed(6) } as CSSProperties} />;
        })}</div>
        <div className={`${styles.face} ${styles.front}`} aria-hidden={details} inert={details}>
          <ShieldFrame />
          <svg className={styles.track} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} fill="none" aria-hidden="true">{[0, 1, 2, 3, 4, 5].map(i => <rect key={i} x={-114 - i * 15} y={96 - i * 15} width={385 + i * 30} height={460 + i * 30} rx={155 + i * 15} stroke="currentColor" transform="rotate(-28 160 224)" />)}</svg>
          <div className={styles.rating}><strong>{model.score === null ? "—" : model.score.toLocaleString("en-US")}</strong><span>Effort Score</span></div>
          <div className={styles.sport}><strong>{model.sport}</strong><span>Primary sport</span></div>
          {flag ? <span className={styles.flag} role="img" aria-label={countryName(model.countryCode) ?? model.countryCode!}>{flag}</span> : null}
          {model.memberSince ? <span className={styles.since}>{model.memberSince.replace(/^Since /, "Since\n")}</span> : null}
          <div className={styles.portrait}>{photo ? <img className={styles.photo} src={model.avatarUrl!} alt="" draggable={false} onError={() => setFailedPhoto(model.avatarUrl)} /> : model.initials ? <span aria-hidden="true">{model.initials}</span> : <span aria-hidden="true" data-empty="true" />}
            {model.rank !== null ? <img className={styles.wreath} src={assets?.[rank] ?? `/rank-symbols/${rank}.png`} alt="" draggable={false} style={WREATH_FRAME} /> : null}
          </div>
          <div className={styles.identity} data-long-name={model.name.length > 18}><h2 title={model.name}>{model.name}</h2></div>
          <div className={styles.stats} data-badge={Boolean(model.rank)}>
            {model.rank ? <div className={styles.plaque}><span>{model.rank}</span></div> : null}
            {model.records.length ? <div className={styles.records} style={{ gridTemplateColumns: `repeat(${Math.min(3, model.records.length)}, 1fr)` }}>{model.records.slice(0, 3).map(r => <Stat key={r.id ?? r.label} value={r.value} label={!r.kind || r.kind === "record" ? `${r.label} PB` : r.label} />)}</div> : model.score === null && model.rank === null && !model.name ? null : <p className={styles.noRecords}>No highlights selected</p>}
          </div>
          <div className={styles.brand}><BrandMark src={brand} /></div>
        </div>
        <div className={`${styles.face} ${styles.back}`} aria-hidden={!details} inert={!details}>
          <ShieldFrame />
          <div className={styles.reverse}>
            <header><h2 title={model.name}>{model.name}</h2><p className={styles.location}><span title={model.location}>{model.location}</span><span>{model.rank ?? "Athlete"}</span></p></header>
            <section className={styles.detailSection}>
              <h3>Personal bests</h3>
              {personalBests.length ? <dl>{personalBests.map(r => <div key={r.id ?? r.label}><dt>{r.label}{r.date ? <RecordDate date={r.date} timeZone={model.displayTimeZone ?? APP_TIMEZONE} /> : null}</dt><dd><FittedValue value={r.value} /></dd></div>)}</dl> : <p>No personal bests yet</p>}
            </section>
            <section className={styles.detailSection}><h3>Competition</h3><div className={`${styles.totals} ${styles.competition}`}><Stat value={model.overtakes} label="Overtakes" /><Stat value={model.rounds} label="Rounds" /><Stat value={model.streak} label="Week streak" dim={!model.streakActive} /><Stat value={model.podiums ?? "—"} label="Podiums" /></div></section>
            {model.lifetime ? <section className={styles.detailSection}><h3>Lifetime</h3><div className={styles.totals}><Stat value={model.lifetime.distance} label="Distance" /><Stat value={model.lifetime.activities} label="Activities" /><Stat value={model.lifetime.time} label="Moving time" /></div></section> : null}
          </div>
          <div className={styles.brand}><BrandMark src={brand} /></div>
        </div>
      </div>
    </div>
  </section>;
});
