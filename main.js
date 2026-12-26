import {
  cabinetForParts,
  defaultCabinet,
  fitsCabinet,
  rowLabel,
  validCabinet,
} from "./cabinet.js";
import { openDrawer, lift } from "./motion.js";
import "@fontsource-variable/inter";
import "./style.css";
import "./landing.css";
import { connect, accountTools } from "./accounts.js";
import { partMatches, spreadsheets } from "./spreadsheets.js";

import {
  createIcons,
  Plus,
  Columns3,
  Download,
  Pencil,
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
      Columns3,
      Download,
      Pencil,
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
const drawers = $("#drawers");
const jump = $("#jump");
const store = await connect();
let parts = store.parts;
let cabinet = cabinetForParts(store.cabinet ?? defaultCabinet, parts);
let slots;
accountTools(() => parts, save, store);
let current = "A1",
  table = false,
  drawerTable = false,
  editing,
  saving = false;
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const form = $("form"),
  dialog = $("dialog"),
  fields = form.elements,
  query = $("#query");
const workbook = spreadsheets(
  store,
  () => parts,
  () => query.value,
  save,
);
function configureDrawers() {
  const rows = Array.from({ length: cabinet.rows }, (_, index) =>
    rowLabel(index + 1),
  );
  slots = rows.flatMap((row) =>
    Array.from({ length: cabinet.columns }, (_, index) => row + (index + 1)),
  );
  if (!fitsCabinet(current, cabinet)) current = slots[0];
  drawers.style.setProperty("--columns", cabinet.columns);
  drawers.style.setProperty("--rows", cabinet.rows);
  jump.replaceChildren(
    new Option("Jump to row", ""),
    ...rows.map((row) => new Option("Row " + row, row)),
  );
  jump.options[0].disabled = true;
  fields.slot.replaceChildren(...slots.map((slot) => new Option(slot, slot)));
}
jump.onchange = () => select(jump.value + "1");
configureDrawers();

function renderDrawerTable(grouped) {
  const q = query.value.trim().toLowerCase();
  const matches = slots.filter(
    (slot) =>
      slot.toLowerCase().includes(q) ||
      grouped.get(slot)?.some((part) => partMatches(part, q)),
  );
  $("#drawer-sheet-count").textContent =
    (q ? matches.length + " of " : "") +
    slots.length +
    " drawers · " +
    cabinet.columns +
    " across × " +
    cabinet.rows +
    " down";
  $("#drawer-sheet-rows").innerHTML =
    matches
      .map((slot) => {
        const items = grouped.get(slot) ?? [];
        return (
          '<tr><td><button data-slot="' +
          slot +
          '">' +
          slot +
          "</button></td><td>" +
          items.length +
          "</td><td>" +
          items.reduce((sum, part) => sum + part.qty, 0) +
          "</td></tr>"
        );
      })
      .join("") || '<tr><td colspan="3">No matching drawers.</td></tr>';
}

let stopTray;
function render(animate = false) {
  stopTray?.();
  const q = query.value.toLowerCase().trim();
  const grouped = new Map();
  for (const p of parts) {
    if (!grouped.has(p.slot)) grouped.set(p.slot, []);
    grouped.get(p.slot).push(p);
  }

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
  $("#spreadsheets").hidden = !table || drawerTable;
  $("#drawer-spreadsheet").hidden = !table || !drawerTable;
  if (table) {
    if (!dialog.open) preview(null, $("#sample"));
    if (drawerTable) renderDrawerTable(grouped);
    else workbook.render();
    icons();
    return;
  }
  rotate();
  const inside = (s) => grouped.get(s) || [];
  const hits = q ? parts.filter((part) => partMatches(part, q)) : parts;
  const matching = new Set(hits.map((p) => p.slot));
  const matches = (s) => matching.has(s) || s.toLowerCase().includes(q);
  drawers.innerHTML = slots
    .map((s) => {
      const list = inside(s);
      return (
        '<button class="drawer ' +
        (s === current ? "selected " : "") +
        (q && !matches(s) ? "dim " : "") +
        (list.length ? "occupied" : "") +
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
  jump.value = "";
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
  if (!q && list.some((p) => p.model)) {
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
  icons();
}
function select(s) {
  current = s;
  query.value = "";
  table = false;
  drawerTable = false;
  render(true);
}
query.oninput = () => (table && !drawerTable ? workbook.render() : render());
document.onkeydown = (e) => {
  if (
    e.key === "/" &&
    !document.querySelector("dialog[open]") &&
    document.activeElement !== query
  ) {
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
$("#drawer-layout").onclick = () => {
  drawerTable = true;
  render();
  $("#back-to-part-sheets").focus();
};
$("#back-to-part-sheets").onclick = () => {
  drawerTable = false;
  render();
  $("#drawer-layout").focus();
};
async function save(
  next,
  size = cabinetForParts(cabinet, next),
  reportError = alert,
) {
  if (saving) {
    reportError("A change is still saving. Try again in a moment.");
    return false;
  }
  saving = true;
  try {
    await store.save(next, size);
  } catch (err) {
    reportError("Could not save. " + err.message);
    return false;
  } finally {
    saving = false;
  }
  parts = next;
  if (size.rows !== cabinet.rows || size.columns !== cabinet.columns) {
    cabinet = size;
    configureDrawers();
  }
  render();
  return true;
}

const sizeDialog = $("#cabinet-size-dialog");
const sizeRows = $("#cabinet-rows");
const sizeColumns = $("#cabinet-columns");
const sizeError = $("#cabinet-size-error");
const sizeSave = $("#save-cabinet-size");
const clearSizeError = (message = "") => {
  sizeError.textContent = message;
  sizeError.hidden = !message;
};
const readSize = () => ({
  rows: sizeRows.valueAsNumber,
  columns: sizeColumns.valueAsNumber,
});
function updateCapacity() {
  const size = readSize();
  $("#cabinet-capacity").textContent = validCabinet(size)
    ? (size.rows * size.columns).toLocaleString() + " drawers"
    : "";
}
sizeDialog.oninput = updateCapacity;
$("#resize-cabinet").onclick = () => {
  sizeRows.value = cabinet.rows;
  sizeColumns.value = cabinet.columns;
  clearSizeError();
  updateCapacity();
  sizeDialog.showModal();
  sizeColumns.focus();
};
$("#close-cabinet-size").onclick = () => {
  if (!sizeSave.disabled) sizeDialog.close();
};
sizeDialog.oncancel = (event) => {
  if (sizeSave.disabled) event.preventDefault();
};
sizeDialog.querySelector("form").onsubmit = async (event) => {
  event.preventDefault();
  if (sizeSave.disabled) return;
  const size = readSize();
  if (!validCabinet(size)) return;
  const outside = parts.find((part) => !fitsCabinet(part.slot, size));
  if (outside) {
    clearSizeError(
      "Move the parts in drawer " +
        outside.slot +
        " before shrinking the cabinet.",
    );
    return;
  }
  sizeSave.disabled = true;
  clearSizeError();
  try {
    if (await save(parts, size, clearSizeError)) sizeDialog.close();
  } finally {
    sizeSave.disabled = false;
  }
};
document.onclick = async (e) => {
  if (e.target.closest("[data-sheet-control]")) return;
  const row = e.target.closest("[data-id]"),
    p = parts.find((x) => x.id === row?.dataset.id);
  const d = e.target.closest("button")?.dataset || {};
  if (d.slot) select(d.slot);
  else if (d.step)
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
  else if (
    p &&
    (!row.closest("#sheet-table") || e.target.closest(".sheet-part-name"))
  )
    edit(p);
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
let x = 0,
  y = 0,
  z = 1,
  drag;
function rotate() {
  if (!scene.clientWidth || !scene.clientHeight) return;
  const width = Math.max(1, scene.clientWidth - 36);
  const height = Math.max(1, scene.clientHeight - 120);
  rack.style.width = width + "px";
  rack.style.height = height + "px";
  const cellWidth = (width - 24) / cabinet.columns;
  const cellHeight = (height - 24) / cabinet.rows;
  drawers.classList.toggle("compact", cellHeight < 46 || cellWidth < 55);
  drawers.style.setProperty(
    "--drawer-label",
    Math.max(6, Math.min(14, cellHeight * 0.66, cellWidth * 0.27)) + "px",
  );
  rack.style.transform =
    "scale(" + z + ") rotateX(" + x + "deg) rotateY(" + y + "deg)";
  $("output").textContent = Math.round(z * 100) + "%";
}
new ResizeObserver(rotate).observe(scene);
scene.onpointerdown = (e) => {
  if (drawers.contains(e.target)) return;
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
scene.onpointerup = scene.onpointercancel = () => (drag = null);
$("#reset").onclick = () => {
  x = 0;
  y = 0;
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
