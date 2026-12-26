import {
  columns,
  defaultColumns,
  defaultSheet,
  sheetLimit,
} from "./spreadsheet-data.js";

const get = (id) => document.getElementById(id);
const escape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );
const field = (part, key) =>
  key === "model" && typeof part.model !== "string"
    ? part.model?.name
    : part[key];

export function partMatches(part, query) {
  const text = [part.part, part.slot, part.lcsc, part.pkg, part.notes]
    .join(" ")
    .toLowerCase();
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

function csvCell(value) {
  let text = String(value ?? "");
  if (
    typeof value === "string" &&
    (/^[\s\uFEFF]*[=+@-]/u.test(text) || /^[\t\r\n]/.test(text))
  )
    text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

function tableCell(part, key) {
  if (key === "qty")
    return (
      '<span class="sheet-qty"><button data-step="-1" aria-label="Decrease quantity">−</button>' +
      part.qty +
      '<button data-step="1" aria-label="Increase quantity">+</button></span>'
    );
  if (key === "slot")
    return (
      '<button class="sheet-drawer" data-slot="' +
      part.slot +
      '">' +
      part.slot +
      "</button>"
    );
  if (key === "part")
    return (
      '<button class="sheet-part-name" type="button">' +
      escape(part.part) +
      "</button>"
    );
  return escape(field(part, key));
}

export function spreadsheets(store, getParts, redraw) {
  let sheets = store.workbook?.sheets ?? [defaultSheet];
  let revision = store.workbook?.revision ?? 0;
  let active = defaultSheet.id;
  let sort = "slot",
    direction = 1;
  let visibleRows = [];
  let mode,
    chosen,
    columnOrder,
    busy = false;
  const current = () => sheets.find((sheet) => sheet.id === active);
  const tabs = get("sheet-tabs");
  const table = get("sheet-table");
  const editor = get("sheet-editor");
  const name = get("sheet-name");
  const filter = get("sheet-part-filter");
  const partList = get("sheet-part-list");
  const matchingCheckbox = get("sheet-select-matching");
  const columnList = get("sheet-column-list");
  const notice = get("sheet-error");
  const saveButton = get("save-sheet");

  function renderTabs(focus = false) {
    tabs.replaceChildren(
      ...sheets.map((sheet) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = sheet.name;
        button.title = sheet.name;
        button.setAttribute("aria-pressed", sheet.id === active);
        button.onclick = () => {
          active = sheet.id;
          sort = "slot";
          direction = 1;
          renderTabs(true);
          redraw();
        };
        return button;
      }),
    );
    get("edit-sheet").hidden = active === defaultSheet.id;
    if (focus) tabs.querySelector('[aria-pressed="true"]').focus();
  }

  function render(hits, searching) {
    const sheet = current();
    const ids = sheet.partIds && new Set(sheet.partIds);
    visibleRows = hits.filter((part) => !ids || ids.has(part.id));
    if (!sheet.columns.includes(sort)) {
      sort = sheet.columns[0];
      direction = 1;
    }
    const collator = new Intl.Collator(undefined, { numeric: true });
    visibleRows.sort(
      (a, b) =>
        direction *
        (sort === "qty"
          ? a.qty - b.qty
          : collator.compare(field(a, sort) ?? "", field(b, sort) ?? "")),
    );
    get("sheet-count").textContent =
      visibleRows.length.toLocaleString() +
      (visibleRows.length === 1 ? " part" : " parts");
    get("export-sheet").disabled = !visibleRows.length;
    table.innerHTML =
      "<table><thead><tr>" +
      sheet.columns
        .map((key) => {
          const order = direction === 1 ? "ascending" : "descending";
          return (
            '<th scope="col"' +
            (key === sort ? ' aria-sort="' + order + '"' : "") +
            '><button data-sort="' +
            key +
            '">' +
            columns[key] +
            (key === sort ? (direction === 1 ? " ↑" : " ↓") : "") +
            "</button></th>"
          );
        })
        .join("") +
      "</tr></thead><tbody>" +
      visibleRows
        .map(
          (part) =>
            '<tr data-id="' +
            escape(part.id) +
            '">' +
            sheet.columns
              .map((key) => "<td>" + tableCell(part, key) + "</td>")
              .join("") +
            "</tr>",
        )
        .join("") +
      "</tbody></table>" +
      (!visibleRows.length
        ? '<div class="empty">' +
          (searching
            ? "No matching parts."
            : sheet.partIds
              ? "No parts on this sheet. Use Edit sheet to add parts."
              : "Your inventory is empty. Add a part to get started.") +
          "</div>"
        : "");
  }

  table.addEventListener("click", (event) => {
    const key = event.target.closest("button[data-sort]")?.dataset.sort;
    if (!key) return;
    direction = key === sort ? -direction : 1;
    sort = key;
    redraw();
    table.querySelector('[data-sort="' + key + '"]').focus();
  });

  get("export-sheet").onclick = () => {
    const sheet = current();
    const rows = [
      sheet.columns.map((key) => columns[key]),
      ...visibleRows.map((part) =>
        sheet.columns.map((key) => field(part, key)),
      ),
    ];
    const csv =
      rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
    const url = URL.createObjectURL(
      new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download =
      sheet.name.replace(/[<>:"/\\|?*\u0000-\u001F]/g, "_") + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  function matchingParts() {
    return getParts().filter((part) => partMatches(part, filter.value));
  }

  function updateSelection(matches) {
    const count = matches.filter((part) => chosen.has(part.id)).length;
    matchingCheckbox.checked = count > 0 && count === matches.length;
    matchingCheckbox.indeterminate = count > 0 && count < matches.length;
    matchingCheckbox.disabled = !matches.length;
    get("sheet-selected-count").textContent =
      chosen.size.toLocaleString() + " selected";
  }

  function renderPicker() {
    const matches = matchingParts();
    partList.innerHTML =
      matches
        .map(
          (part) =>
            '<label class="sheet-option"><input type="checkbox" value="' +
            escape(part.id) +
            '"' +
            (chosen.has(part.id) ? " checked" : "") +
            '><span class="sheet-option-text"><b>' +
            escape(part.part) +
            "</b><small>" +
            escape(
              [part.slot, part.pkg, part.lcsc].filter(Boolean).join(" · "),
            ) +
            '</small></span><span class="sheet-option-qty">' +
            part.qty +
            "</span></label>",
        )
        .join("") || '<div class="empty">No matching inventory parts.</div>';
    updateSelection(matches);
  }
  filter.oninput = renderPicker;
  partList.onchange = ({ target }) => {
    if (target.checked) chosen.add(target.value);
    else chosen.delete(target.value);
    updateSelection(matchingParts());
  };
  matchingCheckbox.onchange = () => {
    for (const part of matchingParts()) {
      if (matchingCheckbox.checked) chosen.add(part.id);
      else chosen.delete(part.id);
    }
    renderPicker();
  };

  function renderColumns(focus) {
    columnList.innerHTML = columnOrder
      .map(
        ({ key, shown }, index) =>
          '<div class="sheet-column"><label><input type="checkbox" value="' +
          key +
          '"' +
          (shown ? " checked" : "") +
          ">" +
          columns[key] +
          "</label>" +
          '<button type="button" data-column="' +
          key +
          '" data-move="-1" aria-label="Move ' +
          columns[key] +
          ' up"' +
          (index === 0 ? " disabled" : "") +
          ">↑</button>" +
          '<button type="button" data-column="' +
          key +
          '" data-move="1" aria-label="Move ' +
          columns[key] +
          ' down"' +
          (index === columnOrder.length - 1 ? " disabled" : "") +
          ">↓</button></div>",
      )
      .join("");
    if (focus) {
      const row = columnList.querySelector(
        '[data-column="' + focus.key + '"]',
      ).parentElement;
      (
        row.querySelector('[data-move="' + focus.move + '"]:enabled') ||
        row.querySelector("input")
      ).focus();
    }
  }
  columnList.onchange = ({ target }) => {
    columnOrder.find((column) => column.key === target.value).shown =
      target.checked;
  };
  columnList.onclick = (event) => {
    const button = event.target.closest("[data-move]");
    if (!button) return;
    const { column: key, move } = button.dataset;
    const index = columnOrder.findIndex((column) => column.key === key);
    const [column] = columnOrder.splice(index, 1);
    columnOrder.splice(index + Number(move), 0, column);
    renderColumns({ key, move });
  };
  function setColumns(keys) {
    columnOrder = [
      ...keys.map((key) => ({ key, shown: true })),
      ...Object.keys(columns)
        .filter((key) => !keys.includes(key))
        .map((key) => ({ key, shown: false })),
    ];
    renderColumns();
  }
  get("reset-sheet-columns").onclick = () => setColumns(defaultColumns);

  function showError(message) {
    notice.textContent = message;
    notice.hidden = !message;
  }

  function openEditor(action) {
    mode = action;
    const sheet = current();
    const editingColumns = action === "columns";
    get("sheet-editor-title").textContent = editingColumns
      ? "Customize columns"
      : action === "new"
        ? "New spreadsheet"
        : "Edit spreadsheet";
    get("sheet-part-settings").hidden = editingColumns;
    get("sheet-column-settings").hidden = !editingColumns;
    get("delete-sheet").hidden = action !== "edit";
    saveButton.textContent = editingColumns
      ? "Save columns"
      : action === "new"
        ? "Create sheet"
        : "Save sheet";
    name.disabled = editingColumns;
    showError("");
    if (editingColumns) setColumns(sheet.columns);
    else {
      name.value = action === "new" ? "" : sheet.name;
      filter.value = "";
      const available = new Set(getParts().map((part) => part.id));
      chosen = new Set(
        action === "edit"
          ? sheet.partIds.filter((id) => available.has(id))
          : [],
      );
      renderPicker();
    }
    editor.showModal();
    (editingColumns ? columnList.querySelector("input") : name).focus();
  }

  async function persist(next, nextActive) {
    if (busy) return;
    if (new TextEncoder().encode(JSON.stringify(next)).length > sheetLimit) {
      showError("Spreadsheet settings are too large. Select fewer parts.");
      return;
    }
    busy = true;
    saveButton.disabled = true;
    get("delete-sheet").disabled = true;
    showError("");
    try {
      const result = await store.saveSheets(next, revision);
      sheets = next;
      revision = result.revision;
      active = nextActive;
      editor.close();
      renderTabs(true);
      redraw();
    } catch (error) {
      showError(error.message);
    } finally {
      busy = false;
      saveButton.disabled = false;
      get("delete-sheet").disabled = false;
    }
  }

  editor.querySelector("form").onsubmit = (event) => {
    event.preventDefault();
    const sheet = current();
    if (mode === "columns") {
      const keys = columnOrder
        .filter((column) => column.shown)
        .map((column) => column.key);
      if (!keys.length) return showError("Keep at least one column visible.");
      return persist(
        sheets.map((item) =>
          item === sheet ? { ...sheet, columns: keys } : item,
        ),
        active,
      );
    }
    const title = name.value.trim();
    if (!title) return showError("Enter a spreadsheet name.");
    const partIds = [...chosen];
    if (mode === "new") {
      const id = crypto.randomUUID();
      return persist(
        [...sheets, { id, name: title, columns: defaultColumns, partIds }],
        id,
      );
    }
    return persist(
      sheets.map((item) =>
        item === sheet ? { ...sheet, name: title, partIds } : item,
      ),
      active,
    );
  };
  get("delete-sheet").onclick = () => {
    if (confirm("Delete this spreadsheet? Its parts will remain in inventory."))
      persist(
        sheets.filter((sheet) => sheet.id !== active),
        defaultSheet.id,
      );
  };
  get("close-sheet-editor").onclick = () => {
    if (!busy) editor.close();
  };
  editor.oncancel = (event) => {
    if (busy) event.preventDefault();
  };

  get("new-sheet").onclick = () => openEditor("new");
  get("edit-sheet").onclick = () => openEditor("edit");
  get("sheet-columns").onclick = () => openEditor("columns");
  renderTabs();
  return { render };
}
