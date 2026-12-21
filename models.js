import * as T from "three";

// Visual references only. Local units are chosen for each package.
export function component(key) {
  const [type, value] = key.split("-");
  const group = new T.Group();
  const metal = 0xb4bcc6,
    gold = 0xe2a13a,
    dark = 0x252932,
    black = 0x090b10;
  function mesh(geometry, color, x, y, z) {
    const piece = new T.Mesh(
      geometry,
      new T.MeshStandardMaterial({
        color,
        metalness: color === metal || color === gold ? 0.48 : 0.04,
        roughness: 0.42,
      }),
    );
    piece.position.set(x, y, z);
    group.add(piece);
    return piece;
  }
  const box = (c, w, h, d, x = 0, y = 0, z = 0) =>
    mesh(new T.BoxGeometry(w, h, d), c, x, y, z);
  function cyl(c, r, h, x = 0, y = 0, z = 0, axis = "y") {
    const piece = mesh(new T.CylinderGeometry(r, r, h, 24), c, x, y, z);
    if (axis === "x") piece.rotation.z = Math.PI / 2;
    if (axis === "z") piece.rotation.x = Math.PI / 2;
    return piece;
  }
  function pins(n, pitch, h, y, z = 0) {
    for (let i = 0; i < n; i++)
      box(metal, 0.16, h, 0.16, (i - (n - 1) / 2) * pitch, y, z);
  }
  switch (type) {
    case "axial": {
      const bands = {
        220: "22001",
        "1k": "10011",
        330: "331g",
        "47k": "473g",
        "100k": "104g",
      }[value];
      const palette = {
        0: black,
        1: 0x713716,
        2: 0xd82018,
        3: 0xff740a,
        4: 0xffdc00,
        7: 0x9147bc,
        g: gold,
      };
      const body = bands.endsWith("g") ? 0xe5c48d : 0x64a5dc;
      cyl(metal, 0.085, 11, 0, 0, 0, "x");
      cyl(body, 0.91, 5, 0, 0, 0, "x");
      for (const s of [-1, 1]) cyl(body, 1, 1, s * 2.1, 0, 0, "x");
      Array.from(bands).forEach((b, i) =>
        cyl(
          palette[b],
          i === 0 || i === bands.length - 1 ? 1.02 : 0.93,
          0.28,
          i === bands.length - 1 ? 2 : -1.95 + i * 0.92,
          0,
          0,
          "x",
        ),
      );
      break;
    }
    case "chip":
    case "mlcc":
    case "diode": {
      box(
        type === "mlcc" ? 0xc89861 : type === "chip" ? 0xe6e6df : dark,
        3,
        1,
        1.8,
      );
      for (const s of [-1, 1]) box(metal, 0.53, 1.04, 1.84, s * 1.55);
      if (type === "diode") box(0xf0eeee, 0.33, 0.04, 1.8, -0.83, 0.51);
      if (type === "chip") {
        const canvas = document.createElement("canvas");
        canvas.width = 256;
        canvas.height = 128;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#22262b";
        ctx.fillRect(0, 0, 256, 128);
        ctx.font = "bold 68px monospace";
        ctx.fillStyle = "white";
        ctx.fillText(value, 42, 87);
        const top = box(0xffffff, 2.5, 0.04, 1.8, 0, 0.51);
        top.material.map = new T.CanvasTexture(canvas);
      }
      break;
    }
    case "led": {
      const r = value === "red3" ? 0.7 : 1;
      const color = {
        red3: 0xf02517,
        red5: 0xf02517,
        yellow: 0xffb300,
        lime: 0xa3db19,
      }[value];
      cyl(color, r, 1.65 * r, 0, 0.825 * r);
      mesh(
        new T.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        color,
        0,
        1.65 * r,
        0,
      );
      cyl(color, r * 1.12, 0.22);
      for (const s of [-1, 1])
        cyl(metal, 0.065, 3 + s * 0.3, s * 0.47, -1.5 - s * 0.15);
      break;
    }
    case "can": {
      const h = Number(value),
        r = h === 11.5 ? 3.15 : 2.5;
      cyl(0x173961, r, h);
      cyl(metal, r * 0.91, 0.2, 0, h / 2);
      for (const s of [-1, 1])
        box(dark, r * 1.45, 0.04, 0.09, 0, h / 2 + 0.11).rotation.y =
          (s * Math.PI) / 4;
      box(0xbac1c9, 1.2, h - 0.2, 0.12, 1, 0, r - 0.18).rotation.y = 0.41;
      for (const y of [-2, 0, 2])
        box(dark, 0.72, 0.2, 0.1, 1.05, y, r - 0.09).rotation.y = 0.41;
      pins(2, 2, 5, -h / 2 - 2.5);
      break;
    }
    case "radial":
      box(0xe79729, 3.5, 2.8, 1.4);
      pins(2, 2.54, 3, -2.9);
      break;
    case "npn":
      cyl(dark, 1.7, 3);
      box(dark, 3, 3, 1.1, 0, 0, 1.2);
      pins(3, 1.1, 4, -3.5);
      break;
    case "sop": {
      // SOP-16 body, pin 1 dimple and two rows of gull-wing leads.
      box(dark, 9.9, 1.5, 3.9);
      cyl(0x888888, 0.26, 0.025, -4.22, 0.76, 1.27);
      for (const side of [-1, 1]) {
        for (let i = 0; i < 8; i++) {
          const x = (i - 3.5) * 1.27;
          box(metal, 0.42, 0.18, 0.48, x, 0, side * 2.15);
          box(metal, 0.42, 0.9, 0.18, x, -0.36, side * 2.34);
          box(metal, 0.42, 0.18, 0.74, x, -0.76, side * 2.65);
        }
      }
      break;
    }
    case "dip":
      box(dark, 5, 1.45, 3);
      cyl(0x888888, 0.17, 0.04, -1.85, 0.73, 1);
      for (const s of [-1, 1]) {
        pins(4, 1.25, 1.8, -0.9, s * 1.85);
        for (let i = 0; i < 4; i++)
          box(metal, 0.43, 0.19, 0.55, (i - 1.5) * 1.25, 0, s * 1.68);
      }
      break;
    case "ldo":
      box(dark, 4, 1, 2.4);
      box(metal, 2.25, 0.22, 1.4, 0, -0.4, -1.7);
      for (let i = -1; i <= 1; i++)
        box(metal, 0.45, 0.22, 1.5, i * 1.35, -0.4, 1.85);
      break;
    case "header":
      box(dark, +value, 0.9, 1);
      for (let i = 0; i < +value; i++)
        box(gold, 0.22, 4, 0.22, i - (value - 1) / 2, 0.45);
      break;
    case "pot":
      cyl(metal, 1.6, 1.7);
      cyl(0x225cc0, 1.4, 0.38, 0, 1);
      cyl(metal, 0.65, 1.8, 0, 2);
      box(dark, 1.25, 0.05, 0.16, 0, 2.9);
      pins(3, 1, 2, -1.8);
      break;
    case "block":
      box(0x189753, 4, 3, 3);
      pins(2, 2, 1.6, -2.3);
      for (const x of [-1, 1]) {
        cyl(metal, 0.6, 0.1, x, 1.5);
        box(dark, 0.94, 0.04, 0.13, x, 1.56);
        box(black, 1.32, 1.3, 0.1, x, -0.2, 1.5);
        box(gold, 1, 0.18, 0.13, x, -0.7, 1.5);
      }
      break;
    case "usb":
      box(metal, 4.5, 1.55, 3);
      box(black, 4.22, 1.3, 0.08, 0, 0, 1.5);
      box(dark, 3.3, 0.3, 0.12, 0, 0, 1.56);
      for (let i = 0; i < 6; i++)
        box(gold, 0.22, 0.14, 0.8, (i - 2.5) * 0.49, -0.68, -1.82);
      break;
    case "jack":
      box(dark, 2.8, 2.5, 5);
      cyl(metal, 1.17, 0.85, 0, 0, 2.85, "z");
      cyl(black, 0.85, 0.05, 0, 0, 3.29, "z");
      for (const x of [-1.6, 1.6])
        for (const z of [-2, 0, 2]) box(metal, 0.65, 0.16, 0.45, x, -1.17, z);
      break;
    default:
      throw Error("Unknown package");
  }
  return group;
}
