import { Easing } from "eaz";
import {
  EmissionShape,
  Emitter,
  ParticleSystem,
  SpriteRenderer,
} from "@rzmps/rzmps";
import {
  CanvasTexture,
  Color,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";

export function settleParticles(canvas: HTMLCanvasElement, colors: string[]) {
  const picture = canvas.getContext("2d");
  if (!picture) return () => {};
  const renderer = new WebGLRenderer({
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(canvas.width, canvas.height, false);
  const scene = new Scene();
  const camera = new PerspectiveCamera(
    36,
    canvas.width / canvas.height,
    0.1,
    20,
  );
  camera.position.set(0, 0, 6);
  const dot = document.createElement("canvas");
  dot.width = dot.height = 24;
  const stamp = dot.getContext("2d")!;
  const halo = stamp.createRadialGradient(12, 12, 1, 12, 12, 12);
  halo.addColorStop(0, "#fff");
  halo.addColorStop(0.45, "#fffc");
  halo.addColorStop(1, "#fff0");
  stamp.fillStyle = halo;
  stamp.fillRect(0, 0, 24, 24);
  const texture = new CanvasTexture(dot);
  const particles = new ParticleSystem({
    emitters: new Emitter({
      source: EmissionShape.Sphere(),
      rate: 34,
      radialSpeed: 0.8,
      initialValues: {
        lifetime: 5,
        scale: new Vector3(0.14, 0.14, 0.14),
        color: new Set(colors.map((color) => new Color(color))),
      },
    }),
    renderers: new SpriteRenderer(texture, {
      materialOptions: { transparent: true, depthWrite: false },
    }),
    maxParticles: 64,
    prewarm: true,
    prewarmFPS: 18,
    duration: 1.1,
    useSpatialEffects: false,
  });
  particles.scale.set(2.25, 0.84, 1);
  scene.add(particles);
  let frame = 0;
  let released = false;
  let start: number | undefined;
  const release = () => {
    if (released) return;
    released = true;
    cancelAnimationFrame(frame);
    particles.destroy();
    texture.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };
  const paint = (now: number) => {
    start ??= now;
    const elapsed = (now - start) / 1200;
    if (elapsed >= 1) {
      canvas.dataset.particleState = "frozen";
      release();
      return;
    }
    particles.simulationSpeed = 1 - Easing.cubic.out(elapsed);
    particles.update();
    renderer.render(scene, camera);
    picture.clearRect(0, 0, canvas.width, canvas.height);
    picture.drawImage(renderer.domElement, 0, 0);
    frame = requestAnimationFrame(paint);
  };
  canvas.dataset.particleState = "animating";
  frame = requestAnimationFrame(paint);
  return release;
}
