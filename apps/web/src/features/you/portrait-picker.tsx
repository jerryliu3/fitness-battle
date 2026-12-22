"use client";

import { useState } from "react";
import {
  initialPortrait, portraitGroups, portraitSvg, portraitSvgDataUri,
  portraitSwatch, type Portrait, type SportId,
} from "@fitness-battle/shared";
import { Sheet } from "@/ui/sheet";
import styles from "./portrait-picker.module.css";

function Preview({ portrait, size }: { portrait: Portrait; size: number }) {
  // Render local vector artwork without an image optimization request.
  // eslint-disable-next-line @next/next/no-img-element
  return <img alt="" width={size} height={size} className={styles.preview}
    src={portraitSvgDataUri(portrait)} />;
}

export function PortraitPicker({ sport, value, onClose, onChoose }: {
  sport?: SportId | null;
  value?: Portrait;
  onClose: () => void;
  onChoose: (file: File, portrait: Portrait) => void;
}) {
  const [portrait, setPortrait] = useState(() => value ?? initialPortrait(sport));
  function choose() {
    // The existing photo uploader rasterizes the file to JPEG before storing it.
    onChoose(new File([portraitSvg(portrait)], "portrait.svg", { type: "image/svg+xml" }), portrait);
    onClose();
  }
  return <Sheet open title="Choose avatar" body="" onClose={onClose}>
    <div className={styles.editor}>
      <Preview portrait={portrait} size={148} />
      {portraitGroups.map(({ field, label, options }) => (
        <div key={field} role="group" aria-label={label}>
          <div className={styles.label}>{label}</div>
          <div className={field === "activity" ? styles.row : styles.options}>
            {options.map((name, i) => {
              const colors = portraitSwatch(field, i);
              return <button type="button" key={name} aria-label={name} title={name}
                aria-pressed={portrait[field] === i} className={field === "activity" ? styles.look : colors ? styles.swatch : styles.option}
                onClick={() => setPortrait({ ...portrait, [field]: i })}>
                {field === "activity" && <Preview portrait={{ ...portrait, activity: i }} size={48} />}
                {colors ? <span style={{ background: colors.length === 1 ? colors[0] : `linear-gradient(205deg,${colors.join(",")})` }} /> : field === "face" ? <><span aria-hidden="true">{i === 0 ? "♂" : "♀"}</span> {name}</> : null}
              </button>;
            })}
          </div>
        </div>
      ))}
      <button type="button" className="fb-btn" onClick={choose}>Use avatar</button>
    </div>
  </Sheet>;
}
