import { openDrawer, lift } from "./motion.js";
import "@fontsource-variable/inter";
import "./style.css";
import catalog from "./catalog.json";
import { getMany, set, setMany } from "idb-keyval";
import {
  createIcons,
  Plus,
  Minus,
  Box,
  Table2,
  Archive,
  RotateCcw,
  Maximize,
  Move3d,
  Search,
  ChevronLeft,
  ChevronRight,
  Layers,
  Cpu,
  Package,
  FileBox,
} from "lucide";
const $ = (s) => document.querySelector(s);
const icons = () =>
  createIcons({
    icons: {
      Plus,
      Minus,
      Box,
      Table2,
      Archive,
      RotateCcw,
      Maximize,
      Move3d,
      Search,
      ChevronLeft,
      ChevronRight,
      Layers,
      Cpu,
      Package,
      FileBox,
    },
  });
const rows = Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
const columns = 5;
const slots = rows.flatMap((row) =>
  Array.from({ length: columns }, (_, i) => row + (i + 1)),
);
const drawers = $("#drawers");
drawers.style.setProperty("--columns", columns);
const jump = $("#jump");
jump.innerHTML =
  '<option value="" disabled>Jump to row</option>' +
  rows
    .map((row) => '<option value="' + row + '">Row ' + row + "</option>")
    .join("");
jump.onchange = () => select(jump.value + "1");
function reveal(slot) {
  const button = drawers.querySelector('[data-slot="' + slot + '"]');
  if (!button) return;
  const top = button.offsetTop;
  if (
    top < drawers.scrollTop ||
    top + button.offsetHeight > drawers.scrollTop + drawers.clientHeight
  )
    drawers.scrollTop = top - 4;
  jump.value = "";
}
// Install the catalog once. Keep existing quantities, assignments and attachments.
const marker = "components-final-v1";
const [existing = [], installed] = await getMany(["inventory", marker]);
let parts = existing;
if (!installed) {
  const additions = catalog.filter(
    (item) =>
      !existing.some(
        (p) =>
          p.id === item.id ||
          (item.lcsc && item.lcsc === p.lcsc) ||
          (item.part === p.part && item.pkg === p.pkg),
      ),
  );
  parts = [...existing, ...additions];
  await setMany([
    ["inventory", parts],
    [marker, true],
  ]);
}
let current = "A1",
  table = false,
  editing,
  sort = "slot",
  dir = 1;
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const form = $("form"),
  dialog = $("dialog"),
  fields = form.elements,
  query = $("#query");
fields.slot.innerHTML = slots.map((s) => "<option>" + s + "</option>").join("");

let stopTray;
function render(animate = false) {
  stopTray?.();
  const q = query.value.toLowerCase().trim();
  const hits = parts.filter((p) =>
    q
      .split(/\s+/)
      .every((word) =>
        [p.part, p.slot, p.lcsc, p.pkg, p.notes]
          .join(" ")
          .toLowerCase()
          .includes(word),
      ),
  );
  const grouped = new Map();
  for (const p of parts) {
    if (!grouped.has(p.slot)) grouped.set(p.slot, []);
    grouped.get(p.slot).push(p);
  }
  const inside = (s) => grouped.get(s) || [];
  const matching = new Set(hits.map((p) => p.slot));
  const matches = (s) => matching.has(s) || s.toLowerCase().includes(q);

  $("#stats").innerHTML =
    '<span><i data-lucide="cpu"></i>' +
    parts.length +
    ' parts</span><span><i data-lucide="package"></i>' +
    parts.reduce((n, p) => n + p.qty, 0).toLocaleString() +
    ' units</span><span><i data-lucide="layers"></i>' +
    grouped.size +
    " / " +
    slots.length +
    " drawers used</span>";
  $("#grid").classList.toggle("active", !table);
  $("#sheet").classList.toggle("active", table);
  $("#workspace").hidden = table;
  if (!table) rotate();
  $("article").hidden = !table;
  if (!table) {
    drawers.innerHTML = slots
      .map((s) => {
        const list = inside(s);
        return (
          '<button class="drawer ' +
          (s === current ? "selected " : "") +
          (q && !matches(s) ? "dim" : "") +
          '" data-slot="' +
          s +
          '"><b>' +
          s +
          "</b>" +
          (list.length
            ? "<small>" +
              esc(list[0].part) +
              (list.length > 1 ? " +" + (list.length - 1) : "") +
              "</small>"
            : "") +
          "</button>"
        );
      })
      .join("");
    reveal(
      q
        ? slots.find((s) => s.toLowerCase() === q) || slots.find(matches)
        : current,
    );
  }
  const list = q ? hits : inside(current);
  const idx = slots.indexOf(current);
  const detail = q ? "Search results" : "Drawer " + current;
  $("aside").innerHTML =
    "<section><h2>" +
    detail +
    "</h2>" +
    (q
      ? '<button id="clear">Clear</button>'
      : '<div class="arrows"><button title="Previous drawer" id="prev"><i data-lucide="chevron-left"></i></button><button title="Next drawer" id="next"><i data-lucide="chevron-right"></i></button></div>') +
    "</section>" +
    '<div class="sub">' +
    list.length +
    (list.length === 1 ? " part · " : " parts · ") +
    list.reduce((n, p) => n + p.qty, 0) +
    " units</div>" +
    (list.length
      ? '<div class="list">' +
        list
          .map(
            (p) =>
              '<button data-id="' +
              p.id +
              '"><div>' +
              esc(p.part) +
              '<div class="sub">' +
              esc([p.slot, p.lcsc, p.pkg].filter(Boolean).join(" · ")) +
              "</div></div>" +
              (p.model ? '<i data-lucide="file-box"></i>' : "") +
              "<b>×" +
              p.qty +
              "</b></button>",
          )
          .join("") +
        "</div>"
      : '<div class="empty"><img src="/drawer.svg" alt=""><h3>' +
        (q ? "No parts found" : "This drawer is empty") +
        "</h3>" +
        (q
          ? "Try another name or part number."
          : "Add a part to start tracking stock<br>in drawer " +
            current +
            ".") +
        "</div>") +
    (!q
      ? '<button class="outline" id="local"><i data-lucide="plus"></i>Add part to ' +
        current +
        "</button>"
      : "");
  if (!table && !q && list.some((p) => p.model)) {
    const panel = document.createElement("div");
    panel.className = "sample";
    panel.innerHTML =
      '<div id="sample"></div><small>Approximate model · Drag to rotate</small>';
    $(".list").append(panel);
  }
  const button =
    animate === true && !matchMedia("(prefers-reduced-motion: reduce)").matches
      ? drawers.querySelector(".selected")
      : null;
  if (button) stopTray = openDrawer(rack, drawers, button);
  if (!dialog.open) drawerPreview(button);
  if (q) $("#clear").onclick = () => select(current);
  else {
    $("#prev").onclick = () =>
      select(slots[(idx + slots.length - 1) % slots.length]);
    $("#next").onclick = () => select(slots[(idx + 1) % slots.length]);
    $("#local").onclick = () => edit();
  }
  if (table) {
    const cols = {
      slot: "Drawer",
      part: "Part name",
      pkg: "Package",
      qty: "Quantity",
      notes: "Notes",
    };
    hits.sort(
      (a, b) =>
        dir *
        String(a[sort]).localeCompare(String(b[sort]), undefined, {
          numeric: true,
        }),
    );
    $("article").innerHTML =
      "<table><thead><tr>" +
      Object.entries(cols)
        .map(
          ([k, v]) =>
            '<th><button data-sort="' +
            k +
            '">' +
            v +
            (sort === k ? (dir === 1 ? " ↑" : " ↓") : "") +
            "</button></th>",
        )
        .join("") +
      "</tr></thead><tbody>" +
      hits
        .map(
          (p) =>
            '<tr data-id="' +
            p.id +
            '">' +
            Object.keys(cols)
              .map(
                (k) =>
                  "<td>" +
                  (k === "qty"
                    ? '<button data-step="-1">−</button> ' +
                      p.qty +
                      ' <button data-step="1">+</button>'
                    : k === "slot"
                      ? '<button data-slot="' +
                        p.slot +
                        '">' +
                        p.slot +
                        "</button>"
                      : esc(p[k])) +
                  "</td>",
              )
              .join("") +
            "</tr>",
        )
        .join("") +
      "</tbody></table>" +
      (!hits.length
        ? '<div class="empty">' +
          (q
            ? "No matching parts"
            : "Your spreadsheet is empty. Add a part to get started.") +
          "</div>"
        : "");
  }
  icons();
}
function select(s) {
  current = s;
  query.value = "";
  table = false;
  render(true);
}
query.oninput = render;
document.onkeydown = (e) => {
  if (e.key === "/" && !dialog.open && document.activeElement !== query) {
    e.preventDefault();
    query.focus();
  }
};
$("#grid").onclick = () => {
  table = false;
  render();
};
$("#sheet").onclick = () => {
  table = true;
  render();
};
async function save(next) {
  try {
    await set("inventory", next);
  } catch {
    alert("Unable to save. Check browser storage space.");
    return false;
  }
  parts = next;
  render();
  return true;
}
document.onclick = async (e) => {
  const row = e.target.closest("[data-id]"),
    p = parts.find((x) => x.id === row?.dataset.id);
  const d = e.target.closest("button")?.dataset || {};
  if (d.slot) select(d.slot);
  else if (d.sort) {
    dir = sort === d.sort ? -dir : 1;
    sort = d.sort;
    render();
  } else if (d.step)
    await save(
      parts.map((x) =>
        x === p
          ? {
              ...p,
              qty: Math.max(0, Math.min(999999999, p.qty + Number(d.step))),
            }
          : x,
      ),
    );
  else if (p) edit(p);
};
let dispose,
  version = 0;
function drawerPreview(button) {
  const target = $("#sample");
  preview(
    target && parts.find((p) => p.slot === current && p.model)?.model,
    target,
    button,
  );
}
async function preview(file, target = $("#preview"), button) {
  const n = ++version;
  dispose?.();
  dispose = undefined;
  target?.replaceChildren();
  if (!file) return;
  try {
    const { show } = await import("./viewer.js");
    if (n !== version) return;
    const clean = await show(file, target, () => n === version);
    if (n !== version) clean();
    else {
      const land = button?.isConnected
        ? lift(target.querySelector("canvas"), button, target)
        : null;
      dispose = () => {
        land?.();
        clean();
      };
    }
  } catch {
    if (n === version)
      target.textContent = "Preview unavailable for this file.";
  }
}
function edit(p) {
  editing = p;
  form.reset();
  for (const key of ["slot", "part", "qty", "pkg", "notes", "lcsc"])
    fields[key].value = p?.[key] ?? { slot: current, qty: 1 }[key] ?? "";
  $("form h2").textContent = p ? "Edit part" : "Add part";
  $("#remove").hidden = !p?.model;
  $("#del").hidden = !p;
  $("form p").textContent = "";
  dialog.showModal();
  preview(p?.model);
}
fields.model.onchange = () => {
  fields.drop.checked = false;
  preview(fields.model.files[0] || editing?.model);
};
$("#add").onclick = () => edit();
$("#close").onclick = () => dialog.close();
dialog.onclose = () => drawerPreview();
$("#del").onclick = async () => {
  if (
    confirm("Delete this part and its stock record?") &&
    (await save(parts.filter((p) => p !== editing)))
  )
    dialog.close();
};
form.onsubmit = async (e) => {
  e.preventDefault();
  const p = Object.fromEntries(new FormData(form));
  if (!p.part.trim()) {
    $("form p").textContent = "Enter a part name.";
    return;
  }
  p.qty = Number(p.qty);
  p.id = editing?.id || crypto.getRandomValues(new Uint32Array(4)).join("-");
  p.model = p.drop ? null : fields.model.files[0] || editing?.model;
  delete p.drop;
  if (
    await save(
      editing ? parts.map((x) => (x === editing ? p : x)) : [...parts, p],
    )
  ) {
    current = p.slot;
    query.value = "";
    dialog.close();
    render();
  }
};
const scene = $("#scene"),
  rack = $("#rack");
let x = -10,
  y = -16,
  z = 1,
  drag;
function rotate() {
  const scale =
    Math.min((scene.clientWidth - 36) / 680, (scene.clientHeight - 120) / 530) *
    z;
  rack.style.transform =
    "scale(" +
    scale +
    ") rotateX(" +
    x +
    "deg) rotateY(" +
    y +
    "deg) translateZ(85px)";
  $("output").textContent = Math.round(z * 100) + "%";
}
new ResizeObserver(rotate).observe(scene);
scene.onpointerdown = (e) => {
  if (e.target === drawers) return;
  drag = [e.clientX, e.clientY, x, y];
};
scene.onpointermove = (e) => {
  if (!drag || !e.buttons) return;
  const dx = e.clientX - drag[0],
    dy = e.clientY - drag[1];
  if (Math.abs(dx) + Math.abs(dy) > 5) {
    scene.setPointerCapture(e.pointerId);
    x = Math.max(-45, Math.min(30, drag[2] - dy * 0.25));
    y = Math.max(-65, Math.min(65, drag[3] + dx * 0.25));
    rotate();
  }
};
scene.onpointerup = () => (drag = null);
$("#reset").onclick = () => {
  x = -10;
  y = -16;
  z = 1;
  rotate();
};
$("#plus").onclick = () => {
  z = Math.min(2, z + 0.1);
  rotate();
};
$("#minus").onclick = () => {
  z = Math.max(0.5, z - 0.1);
  rotate();
};
$("#expand").onclick = () => $("#stage").classList.toggle("full");
render();
