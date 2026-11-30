const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const canvases = document.querySelectorAll("[data-particle-scene]");
const visible = new Set();
const active = new Map();
const pending = new Set();

function canAnimate(canvas) {
  return (
    !reduced.matches &&
    !document.hidden &&
    visible.has(canvas) &&
    canvas.dataset.particleState !== "unavailable" &&
    canvas.dataset.particleState !== "frozen"
  );
}

async function start(canvas) {
  pending.add(canvas);
  try {
    const { animateSparks } = await import("/particles.js");
    if (!canAnimate(canvas)) return;
    active.set(
      canvas,
      animateSparks(canvas, () => active.delete(canvas)),
    );
  } catch {
    canvas.dataset.particleState = "unavailable";
  } finally {
    pending.delete(canvas);
  }
}

function sync() {
  for (const canvas of canvases) {
    if (!canAnimate(canvas)) active.get(canvas)?.();
    else if (!active.has(canvas) && !pending.has(canvas)) void start(canvas);
  }
}

if (canvases.length) {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) visible.add(target);
        else visible.delete(target);
      }
      sync();
    },
    { threshold: 0.05 },
  );

  for (const canvas of canvases) observer.observe(canvas);
  reduced.addEventListener("change", sync);
  document.addEventListener("visibilitychange", sync);
  addEventListener("pagehide", () => {
    visible.clear();
    sync();
  });
  addEventListener("pageshow", () => {
    for (const canvas of canvases) {
      observer.unobserve(canvas);
      observer.observe(canvas);
    }
  });
}
