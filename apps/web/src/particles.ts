import {
  ColorOverLifetime,
  EmissionShape,
  EmissionSource,
  Emitter,
  ParticleSystem,
  ScaleOverLifetime,
  SpriteRenderer,
  TrailRenderer,
  VelocityOverLifetime,
} from "@rzmps/rzmps";
import { Easing } from "eaz";
import {
  CanvasTexture,
  Color,
  DoubleSide,
  MeshBasicMaterial,
  OrthographicCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";

const settleTime = 2000;
const initialSimulationSpeed = 2.2;

const smooth = (value: number) => {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
};

function sparkTexture() {
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 96;
  const ctx = sprite.getContext("2d")!;
  const halo = ctx.createRadialGradient(48, 48, 1, 48, 48, 47);
  halo.addColorStop(0, "rgba(255,255,255,.95)");
  halo.addColorStop(0.12, "rgba(255,255,255,.62)");
  halo.addColorStop(0.31, "rgba(255,255,255,.23)");
  halo.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, 96, 96);

  ctx.fillStyle = "rgba(255,255,255,.9)";
  ctx.beginPath();
  ctx.moveTo(48, 12);
  ctx.quadraticCurveTo(50, 45, 76, 48);
  ctx.quadraticCurveTo(50, 51, 48, 84);
  ctx.quadraticCurveTo(46, 51, 20, 48);
  ctx.quadraticCurveTo(46, 45, 48, 12);
  ctx.fill();
  return new CanvasTexture(sprite);
}

export function animateSparks(canvas: HTMLCanvasElement, onStop: () => void) {
  const picture = canvas.getContext("2d");
  const { width, height } = canvas.getBoundingClientRect();
  if (!picture || !width || !height)
    throw new Error("Particle canvas is unavailable.");

  const hero = canvas.dataset.particleScene === "hero";
  const dark = hero && matchMedia("(prefers-color-scheme: dark)").matches;
  const palette =
    hero && !dark
      ? ["#7451a8", "#a273ca", "#da774f", "#9f6ab9", "#ec9e77"]
      : ["#f0d7ff", "#b693f6", "#ff9667", "#ca8bc6", "#ffc29f"];
  const mobile = width < 650;
  const aspect = width / height;
  const halfHeight = 3;
  const halfWidth = halfHeight * aspect;

  canvas.width = Math.min(
    1280,
    Math.round(width * Math.min(devicePixelRatio, 1.5)),
  );
  canvas.height = Math.max(1, Math.round(canvas.width / aspect));
  const renderer = new WebGLRenderer({
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  canvas.dataset.particleRenderer = "webgl";
  renderer.setSize(canvas.width, canvas.height, false);
  const camera = new OrthographicCamera(
    -halfWidth,
    halfWidth,
    halfHeight,
    -halfHeight,
    0.1,
    20,
  );
  camera.position.z = 8;
  const scene = new Scene();
  const texture = sparkTexture();
  const sources = [
    { y: 0, height: 5.45, count: mobile ? 18 : 34, rate: mobile ? 9 : 18 },
    { y: 2.48, height: 0.52, count: mobile ? 9 : 16, rate: 3 },
    { y: -2.48, height: 0.52, count: mobile ? 9 : 16, rate: 3 },
  ].map(({ y, height, count, rate }) => {
    const source = EmissionShape.Box(
      { source: EmissionSource.Volume },
      halfWidth * (hero ? 1.48 : 1.84),
      height,
      0.2,
    );
    source.position.set(hero ? halfWidth * 0.15 : 0, y, 0);
    return { source, count, rate };
  });
  const trailMaterial = new MeshBasicMaterial({
    color: "#d1a6ff",
    vertexColors: true,
    transparent: true,
    opacity: hero ? 0.42 : 0.62,
    depthWrite: false,
    side: DoubleSide,
  });
  const sparks = new ParticleSystem({
    emitters: sources.map(
      ({ source, count, rate }) =>
        new Emitter({
          source,
          bursts: { time: 0, count },
          rate,
          initialValues: {
            lifetime: [3.5, 5.7],
            alpha: [0.5, 1],
            scale: () => {
              const size = 0.09 + Math.random() ** 2 * 0.34;
              return new Vector3(size, size, size);
            },
            rotation: () => new Vector3(0, 0, Math.random() * Math.PI),
            angularVelocity: [
              new Vector3(0, 0, -0.65),
              new Vector3(0, 0, 0.65),
            ],
            velocity: [
              new Vector3(hero ? 0.38 : 0.16, -0.17, 0),
              new Vector3(hero ? 0.98 : 0.57, 0.51, 0),
            ],
            color: new Set(palette.map((color) => new Color(color))),
          },
        }),
    ),
    modules: [
      new ColorOverLifetime({
        alpha: (t) => smooth(t / 0.22) * (1 - smooth((t - 0.56) / 0.44)),
      }),
      new ScaleOverLifetime({
        scale: (t) =>
          new Vector3().setScalar(
            smooth(t / 0.24) * (1 - 0.55 * smooth((t - 0.62) / 0.38)),
          ),
      }),
      new VelocityOverLifetime({
        linear: (t) =>
          new Vector3(0.18 * t, 0.45 * Math.sin(t * Math.PI * 1.5), 0),
      }),
    ],
    renderers: [
      new SpriteRenderer(texture, {
        materialOptions: { transparent: true, depthWrite: false },
      }),
      new TrailRenderer({
        material: trailMaterial,
        ratio: mobile ? 0.12 : 0.26,
        lifetime: 0.48,
        minimumVertexDistance: 0.026,
        width: hero ? 0.019 : 0.028,
        widthOverTrail: (t) => smooth(t),
        sizeAffectsWidth: false,
        inheritParticleColor: true,
      }),
    ],
    duration: (settleTime / 1000) * initialSimulationSpeed,
    looping: false,
    maxParticles: mobile ? 65 : hero ? 130 : 110,
    useSpatialEffects: false,
  });
  scene.add(sparks);

  let frame = 0;
  let firstFrame: number | undefined;
  let previousFrame = -Infinity;
  let released = false;
  const release = (state: "idle" | "unavailable" | "frozen") => {
    if (released) return;
    released = true;
    cancelAnimationFrame(frame);
    sparks.destroy();
    for (const { source } of sources) source.geometry.dispose();
    texture.dispose();
    renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
    renderer.dispose();
    renderer.forceContextLoss();
    if (state !== "frozen")
      picture.clearRect(0, 0, canvas.width, canvas.height);
    canvas.dataset.particleState = state;
    onStop();
  };
  function onContextLost() {
    release("unavailable");
  }
  renderer.domElement.addEventListener("webglcontextlost", onContextLost);
  const paint = () => {
    const now = performance.now();
    if (firstFrame === undefined) {
      firstFrame = now;
      sparks.start();
    }
    const progress = Math.min(1, (now - firstFrame) / settleTime);
    if (now - previousFrame >= 31 || progress === 1) {
      previousFrame = now;
      sparks.simulationSpeed =
        initialSimulationSpeed * (1 - Easing.sinusoidal.inOut(progress));
      sparks.update();
      renderer.render(scene, camera);
      picture.clearRect(0, 0, canvas.width, canvas.height);
      picture.drawImage(renderer.domElement, 0, 0);
    }
    if (progress === 1) release("frozen");
    else frame = requestAnimationFrame(paint);
  };
  canvas.dataset.particleState = "animating";
  frame = requestAnimationFrame(paint);
  return () => release("idle");
}
