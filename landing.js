import {
  createIcons,
  ArrowRight,
  ArrowUpRight,
  MousePointerClick,
  Table2,
  Box,
  Search,
  Cpu,
  Star,
  CirclePlay,
} from "lucide";
import "@fontsource-variable/space-grotesk";

const samples = [
  ["220 Ω resistor", "axial-220", 50],
  ["10 µF capacitor", "can-11", 32],
  ["NE555P timer", "dip", 8],
  ["Red LED", "led-red5", 23],
  ["1N4148 diode", "diode", 39],
  ["2N3904 NPN", "npn", 12],
  ["100 nF ceramic", "radial", 56],
  ["USB-C socket", "usb", 5],
  ["Green LED", "led-lime", 25],
  ["1 kΩ resistor", "axial-1k", 17],
  ["10 kΩ trimmer", "pot", 4],
  ["Pin header", "header-2", 36],
  ["Audio jack", "jack", 7],
  ["AMS1117 LDO", "ldo", 15],
  ["47 kΩ resistor", "axial-47k", 42],
  ["Terminal block", "block", 9],
].map(([name, model, qty], i) => ({
  name,
  model,
  qty,
  slot: "ABCD"[i >> 2] + ((i % 4) + 1),
}));
const $ = (id) => document.getElementById(id);
const icons = () =>
  createIcons({
    root: document.getElementById("welcome"),
    icons: {
      ArrowRight,
      ArrowUpRight,
      MousePointerClick,
      Table2,
      Box,
      Search,
      Cpu,
      Star,
      CirclePlay,
    },
  });
const motion = matchMedia("(prefers-reduced-motion: reduce)");
export function mount() {
  const bins = $("bins");
  const bench = bins.closest(".bench");
  const sticker = bench.querySelector(".sticker");
  if (!motion.matches) {
    const reveal = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        reveal.unobserve(target);
        target.animate(
          [
            { transform: "translateY(24px)", opacity: 0 },
            { transform: "none", opacity: 1 },
          ],
          { duration: 650, easing: "cubic-bezier(.22,.85,.32,1)" },
        );
      }
    });
    document
      .querySelectorAll(
        ".pitch > *, .walk > h2,.steps button,.window,#faq details",
      )
      .forEach((item) => reveal.observe(item));
    const machine = bench.querySelector(".machine");
    bench.onpointermove = (e) => {
      if (e.pointerType !== "mouse") return;
      const rect = bench.getBoundingClientRect();
      const pitch = 4 * ((e.clientY - rect.top) / rect.height - 0.5);
      const yaw = 7 * ((e.clientX - rect.left) / rect.width - 0.5);
      machine.style.setProperty(
        "--turn",
        "rotateX(" + -pitch + "deg) rotateY(" + yaw + "deg)",
      );
    };
    bench.onpointerleave = () => machine.style.removeProperty("--turn");
  }
  let index = 5,
    timer;
  const faces = samples.map((part, i) => {
    const button = document.createElement("button");
    button.className = "bin";
    button.setAttribute("aria-label", part.slot + " " + part.name);
    button.innerHTML =
      '<div class="pan"><div></div></div><div class="face"><b>' +
      part.slot +
      "</b><div></div></div>";
    button.onclick = () => pick(i, true);
    bins.append(button);
    return button;
  });
  function pick(i, manual = false) {
    if (manual) clearInterval(timer);
    index = i;
    const item = samples[i];
    faces.forEach((button, j) =>
      button.setAttribute("aria-pressed", String(j === i)),
    );
    $("partTitle").textContent = item.name;
    $("partCount").textContent = item.slot + "  /  " + item.qty + " in stock";
    $("partArt").replaceChildren(
      ...(item.image ? [item.image.cloneNode()] : []),
    );
    if (!motion.matches)
      sticker.animate(
        [
          { transform: "translateY(9px)", opacity: 0.6 },
          { transform: "translateY(0)", opacity: 1 },
        ],
        { duration: 390, easing: "ease-out" },
      );
  }
  pick(index);
  $("advance").onclick = () => pick((index + 1) % faces.length, true);
  if (!motion.matches)
    timer = setInterval(() => {
      if (
        document.hidden ||
        bench.matches(":hover") ||
        bench.contains(document.activeElement) ||
        $("access").open ||
        bench.getBoundingClientRect().bottom < 0
      )
        return;
      pick((index + 5) % faces.length);
    }, 4000);
  const band = [
    "Resistors",
    "Capacitors",
    "Transistors",
    "Connectors",
    "Diodes",
    "Integrated circuits",
    "LEDs",
    "Regulators",
  ];
  const line = band
    .map(
      (name, i) =>
        '<div><svg viewBox="0 0 40 24" width="40" height="24"><path d="' +
        [
          "M0 12h6l3-7 5 14 5-14 5 14 5-14 3 7h8",
          "M0 12h16m0-10v20m8-20v20m0-10h16",
          "M0 12h14m0-8v16m0-10L30 2m-16 12 16 8m-1-6 1 6-6 1",
          "M3 5h34v14H3zM10 10v4m7-4v4m7-4v4m7-4v4",
          "M0 12h12m0-8v16l14-8zm14 0v16m0-8h14",
          "M8 5h24v14H8zM12 1v4m8-4v4m8-4v4M12 19v4m8-4v4m8-4v4",
          "M0 15h10V8l13 7-13 7v-7m13-7v14m0-7h17M17 7l6-6m3 6 6-6",
          "M1 12h9V5h20v14H10v-7m10 7v5m10-12h9",
        ][i] +
        '"/></svg>' +
        name +
        "</div>",
    )
    .join("");
  bench.closest("#welcome").querySelector(".belt").innerHTML =
    "<div>" + line + "</div><div>" + line + "</div>";
  let cleanup,
    selection = 0;
  const example = $("example");
  const steps = document.querySelectorAll("[data-step-demo]");
  function demo(n) {
    selection = n;
    cleanup?.();
    steps.forEach((b, i) => b.setAttribute("aria-pressed", i === n));
    example.replaceChildren();
    if (!motion.matches)
      example.animate(
        [
          { opacity: 0, transform: "translateY(8px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 300, easing: "ease-out" },
      );
    if (n === 2) {
      const target = document.createElement("div");
      example.append(target);
      target.textContent = "Loading model…";
      import("./viewer.js")
        .then(async ({ show }) => {
          if (selection !== 2 || !target.isConnected) return;
          target.textContent = "";
          cleanup = await show("dip", target);
          target.insertAdjacentHTML(
            "beforeend",
            "<center>NE555P timer · Drag to rotate</center>",
          );
        })
        .catch(
          () => (target.textContent = "Enable WebGL to rotate the model."),
        );
      return;
    }
    const input = document.createElement("input");
    if (!n) {
      input.placeholder = "Search sample parts…";
      input.type = "search";
      input.setAttribute("aria-label", "Search sample parts");
      example.append(input);
    }
    const list = document.createElement("div");
    list.className = "demoRows";
    example.append(list);
    function draw() {
      list.replaceChildren();
      samples
        .filter((p) =>
          (p.name + " " + p.slot)
            .toLowerCase()
            .includes(input.value.toLowerCase()),
        )
        .forEach((p) => {
          const row = document.createElement("div");
          row.innerHTML =
            "<code>" +
            p.slot +
            "</code><div>" +
            p.name +
            "</div>" +
            (n ? '<button aria-label="Remove one">−</button>' : "") +
            "<b>" +
            p.qty +
            "</b>" +
            (n ? '<button aria-label="Add one">+</button>' : "");
          if (n)
            row.querySelectorAll("button").forEach(
              (b, i) =>
                (b.onclick = () => {
                  p.qty = Math.max(0, p.qty + (i ? 1 : -1));
                  row.querySelector("b").textContent = p.qty;
                  if (samples[index] === p) pick(index, true);
                }),
            );
          list.append(row);
        });
      if (!list.children.length) list.textContent = "No matching parts";
    }
    input.oninput = draw;
    draw();
  }
  steps.forEach((b, i) => (b.onclick = () => demo(i)));
  demo(0);
  icons();
  const resize = () =>
    bench.style.setProperty("--fit", Math.min(1.13, bench.clientWidth / 570));
  new ResizeObserver(resize).observe(bench);
  resize();
  renderIcons(faces, () => pick(index)).catch(() =>
    bench.classList.add("simple"),
  );
}

// Render the 16 real package meshes once. The animated cabinet then uses
// lightweight thumbnails and does not keep a WebGL loop running.
async function renderIcons(faces, done) {
  const [T, { component }] = await Promise.all([
    import("three"),
    import("./models.js"),
  ]);
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setSize(240, 150);
  const scene = new T.Scene();
  const light = new T.DirectionalLight(0xffffff, 3);
  light.position.set(-3, 6, 4);
  scene.add(light, new T.HemisphereLight(0xffffff, 0xc1c9df, 2));
  const camera = new T.OrthographicCamera(-1.6, 1.6, 1, -1, 0.01, 200);
  camera.position.set(4, 4, 9);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  for (const [i, p] of samples.entries()) {
    const model = component(p.model);
    const bounds = new T.Box3().setFromObject(model);
    model.position.sub(bounds.getCenter(new T.Vector3()));
    const pivot = new T.Group();
    pivot.add(model);
    pivot.rotation.z = p.model.startsWith("axial") ? 0.18 : -0.25;
    pivot.updateMatrixWorld();
    const projected = new T.Box3();
    pivot.traverse((mesh) => {
      if (!mesh.geometry) return;
      const pos = mesh.geometry.attributes.position;
      for (let j = 0; j < pos.count; j++)
        projected.expandByPoint(
          new T.Vector3()
            .fromBufferAttribute(pos, j)
            .applyMatrix4(mesh.matrixWorld)
            .applyMatrix4(camera.matrixWorldInverse),
        );
    });
    const size = projected.getSize(new T.Vector3());
    pivot.scale.setScalar(Math.min(3 / size.x, 1.85 / size.y));
    scene.add(pivot);
    renderer.render(scene, camera);
    const img = new Image();
    img.alt = "";
    img.src = renderer.domElement.toDataURL();
    faces[i].querySelector(".face div").append(img);
    p.image = img;
    scene.remove(pivot);
    pivot.traverse((m) => {
      m.geometry?.dispose();
      m.material?.dispose();
    });
    if (i % 4 === 3) await new Promise((r) => requestAnimationFrame(r));
  }
  renderer.dispose();
  done();
}
