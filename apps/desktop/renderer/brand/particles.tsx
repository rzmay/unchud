import { useEffect, useRef, useState } from "react";

export function BrandParticles({ theme }: { theme: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [reduced, setReduced] = useState(
    () =>
      matchMedia("(prefers-reduced-motion: reduce), (max-width: 1170px)")
        .matches,
  );
  useEffect(() => {
    const preference = matchMedia(
      "(prefers-reduced-motion: reduce), (max-width: 1170px)",
    );
    const changed = () => setReduced(preference.matches);
    preference.addEventListener("change", changed);
    return () => preference.removeEventListener("change", changed);
  }, []);
  useEffect(() => {
    if (reduced) return;
    let closed = false;
    let dispose: (() => void) | undefined;
    const target = canvas.current;
    if (!target) return;
    void import("./particles-engine.js")
      .then(({ settleParticles }) => {
        if (closed) return;
        const style = getComputedStyle(target);
        const colors = ["--accent", "--spark", "--spark-alt"].map((token) =>
          style.getPropertyValue(token).trim(),
        );
        dispose = settleParticles(target, colors);
      })
      .catch(() => {
        if (!closed) target.dataset.particleState = "unavailable";
      });
    return () => {
      closed = true;
      dispose?.();
    };
  }, [reduced, theme]);
  return reduced ? null : (
    <canvas
      ref={canvas}
      aria-hidden="true"
      className="brand-particles"
      width="300"
      height="118"
    />
  );
}
