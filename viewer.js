import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { component } from "./models.js";
let renderer;
async function load(file) {
  const data = await file.arrayBuffer();
  const manager = new T.LoadingManager();
  manager.setURLModifier((url) => {
    if (!/^(blob:|data:)/.test(url)) throw Error("Embedded resources only");
    return url;
  });
  return /\.stl$/i.test(file.name)
    ? new T.Mesh(
        new STLLoader().parse(data),
        new T.MeshStandardMaterial({ color: 0xff7028, side: T.DoubleSide }),
      )
    : (await new GLTFLoader(manager).parseAsync(data, "")).scene;
}
export async function show(file, container, active = () => true) {
  const generated = typeof file === "string";
  const model = generated ? component(file) : await load(file);
  if (!active()) return () => {};
  const bounds = new T.Box3().setFromObject(model);
  const radius = bounds.getSize(new T.Vector3()).length() / 2;
  if (!radius || !Number.isFinite(radius)) throw Error();
  model.position.sub(bounds.getCenter(new T.Vector3()));
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(40, 2, radius / 100, radius * 100);
  camera.position.set(2, 1.6, 2.5).multiplyScalar(radius);
  if (generated) {
    const ratio = bounds.getSize(new T.Vector3());
    camera.position
      .set(0.44, 0.48, 1)
      .normalize()
      .multiplyScalar(radius * (ratio.x > ratio.y * 1.4 ? 2.25 : 3.15));
  }
  const light = new T.DirectionalLight(0xffffff, 3);
  light.position.set(3, 5, 4);
  scene.add(model, light, new T.HemisphereLight(0xffffff, 0xbbccff, 2));
  renderer ??= new T.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setSize(800, 400, false);
  const canvas = renderer.domElement;
  container.append(canvas);
  const controls = new OrbitControls(camera, canvas);
  const draw = () => renderer.render(scene, camera);
  controls.addEventListener("change", draw);
  draw();
  return () => {
    controls.dispose();
    canvas.remove();
    model.traverse((o) => {
      o.geometry?.dispose();
      for (const m of [o.material].flat().filter(Boolean)) {
        for (const t of Object.values(m)) if (t?.isTexture) t.dispose();
        m.dispose();
      }
    });
  };
}
