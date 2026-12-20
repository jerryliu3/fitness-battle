import { PORTRAIT_EXPORT_SIZE } from "@fitness-battle/shared";
import { useEffect } from "react";
import type { ExportProps } from "./portrait-export";

export function PortraitExport({ svg, onResult }: ExportProps) {
  useEffect(() => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = PORTRAIT_EXPORT_SIZE;
      const context = canvas.getContext("2d");
      if (!context) return onResult("");
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      onResult(canvas.toDataURL("image/jpeg", 0.95));
    };
    image.onerror = () => onResult("");
    image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    return () => { image.onload = image.onerror = null; };
  }, [svg, onResult]);
  return null;
}
