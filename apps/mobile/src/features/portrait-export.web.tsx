import { useEffect } from "react";
import type { ExportProps } from "./portrait-export";

export function PortraitExport({ svg, onResult }: ExportProps) {
  useEffect(() => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 512;
      const context = canvas.getContext("2d");
      if (!context) return onResult("");
      context.drawImage(image, 0, 0);
      onResult(canvas.toDataURL("image/jpeg", 0.94));
    };
    image.onerror = () => onResult("");
    image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    return () => { image.onload = image.onerror = null; };
  }, [svg, onResult]);
  return null;
}
