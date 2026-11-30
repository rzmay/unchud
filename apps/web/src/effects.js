const canvas = document.querySelector(".site-particles");
const reduced = matchMedia(
  "(prefers-reduced-motion: reduce), (max-width: 52rem)",
);
let release;

if (!reduced.matches && canvas) {
  const observer = new IntersectionObserver(async ([entry]) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    try {
      const { settleParticles } = await import("/particles.js");
      if (!reduced.matches) {
        release = settleParticles(canvas, ["#e7dbff", "#ff9b70", "#d6aef6"]);
      }
    } catch {
      canvas.dataset.particleState = "unavailable";
    }
  });
  observer.observe(canvas);
  reduced.addEventListener("change", () => {
    if (reduced.matches) release?.();
  });
  addEventListener("pagehide", () => {
    observer.disconnect();
    release?.();
  });
}
