import {
  columns,
  filterConditions,
  validFilter,
  columnNameLimit,
  cellLimit,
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
function field(part, key, custom) {
  const values = custom.get(key)?.values;
  if (values) return Object.hasOwn(values, part.id) ? values[part.id] : "";
  return key === "model" && typeof part.model !== "string"
    ? part.model?.name
    : part[key];
}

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

function delimitedCell(value, separator) {
  let text = String(value ?? "");
  if (
    typeof value === "string" &&
    (/^[\s\uFEFF]*[=+@-]/u.test(text) || /^[\t\r\n]/.test(text))
  )
    text = "'" + text;
  if (separator === "\t" && !/["\r\n\t]/.test(text)) return text;
  return '"' + text.replaceAll('"', '""') + '"';
}

function tableCell(part, key, custom) {
  if (custom.has(key)) {
    const value = field(part, key, custom);
    return (
      '<button class="sheet-custom-cell" data-sheet-control data-edit-cell="' +
      key +
      '" aria-label="' +
      escape("Edit " + custom.get(key).name + " for " + part.part) +
      '">' +
      (escape(value) || '<span aria-hidden="true">—</span>') +
      "</button>"
    );
  }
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
  return escape(field(part, key, custom));
}

export function spreadsheets(store, getParts, getQuery, saveParts) {
  let sheets = store.workbook?.sheets ?? [defaultSheet];
  let revision = store.workbook?.revision ?? 0;
  let active = defaultSheet.id;
  let sort = "slot",
    direction = 1;
  const sortBySheet = new Map();
  let results = [],
    pageRows = [],
    page = 0,
    pageSize = 50,
    previousQuery = "",
    rangeAnchor;
  const collator = new Intl.Collator(undefined, { numeric: true });
  const selected = new Set();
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
  const fieldEditor = get("sheet-field-editor");
  const columnName = get("sheet-column-name");
  const cellValue = get("sheet-cell-value");
  const saveField = get("save-sheet-field");
  const fieldError = get("sheet-field-error");
  const deleteColumn = get("delete-sheet-column");
  const bulkDelete = get("delete-sheet-rows");
  const bulkCopy = get("copy-sheet-rows");
  const selectMatches = get("select-all-sheet-results");
  const filterButton = get("sheet-filter");
  const filterColumn = get("sheet-filter-column");
  const filterCondition = get("sheet-filter-condition");
  const filterValue = get("sheet-filter-value");
  const clearFilter = get("clear-sheet-filter");
  const previousPage = get("previous-sheet-page");
  const nextPage = get("next-sheet-page");
  columnName.maxLength = columnNameLimit;
  cellValue.maxLength = cellLimit;
  let editingColumn, editingPart;

  const customFields = () =>
    new Map(
      (current().customColumns ?? []).map((column) => [column.id, column]),
    );
  const label = (key, custom) => custom.get(key)?.name ?? columns[key];

  function message(text) {
    const status = get("sheet-message");
    status.textContent = text;
    status.hidden = !text;
  }

  function renderTabs(focus = false) {
    tabs.replaceChildren(
      ...sheets.map((sheet) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = sheet.name;
        button.title = sheet.name;
        button.setAttribute("aria-pressed", sheet.id === active);
        button.onclick = () => {
          if (busy) return;
          if (active !== sheet.id) switchSheet(sheet.id);
          message("");
          renderTabs(true);
          render();
        };
        return button;
      }),
    );
    get("edit-sheet").hidden = active === defaultSheet.id;
    if (focus) tabs.querySelector('[aria-pressed="true"]').focus();
  }

  function switchSheet(id) {
    active = id;
    selected.clear();
    rangeAnchor = undefined;
    page = 0;
    ({ sort, direction } = sortBySheet.get(id) ?? {
      sort: "slot",
      direction: 1,
    });
  }

  function matchesFilter(part, rule, custom) {
    if (!rule) return true;
    const value = String(field(part, rule.key, custom) ?? "").trim();
    const expected = rule.value.toLowerCase();
    switch (rule.condition) {
      case "blank":
        return value === "";
      case "filled":
        return value !== "";
      case "equals":
        return value.toLowerCase() === expected;
      case "atMost":
        return Number(value) <= Number(expected);
      case "atLeast":
        return Number(value) >= Number(expected);
      default:
        return value.toLowerCase().includes(expected);
    }
  }

  function render() {
    const sheet = current();
    const query = getQuery().trim().toLowerCase();
    if (query !== previousQuery) {
      page = 0;
      rangeAnchor = undefined;
      previousQuery = query;
    }
    const words = query ? query.split(/\s+/) : [];
    const ids = sheet.partIds && new Set(sheet.partIds);
    const custom = customFields();
    results = getParts().filter((part) => {
      if (
        (ids && !ids.has(part.id)) ||
        !matchesFilter(part, sheet.filter, custom)
      )
        return false;
      if (!words.length) return true;
      const text = [
        part.part,
        part.slot,
        part.lcsc,
        part.pkg,
        part.notes,
        ...Array.from(custom.keys(), (key) => field(part, key, custom)),
      ]
        .join(" ")
        .toLowerCase();
      return words.every((word) => text.includes(word));
    });
    if (selected.size) {
      const matchingIds = new Set(results.map((part) => part.id));
      for (const id of selected) if (!matchingIds.has(id)) selected.delete(id);
    }
    if (!sheet.columns.includes(sort)) {
      sort = sheet.columns[0];
      direction = 1;
    }
    results.sort(
      (a, b) =>
        direction *
        (sort === "qty"
          ? a.qty - b.qty
          : collator.compare(
              field(a, sort, custom) ?? "",
              field(b, sort, custom) ?? "",
            )),
    );
    const pages = Math.max(1, Math.ceil(results.length / pageSize));
    page = Math.min(page, pages - 1);
    const offset = page * pageSize;
    pageRows = results.slice(offset, offset + pageSize);
    const count = results.length.toLocaleString();
    get("sheet-count").textContent =
      pages > 1
        ? (offset + 1).toLocaleString() +
          "–" +
          (offset + pageRows.length).toLocaleString() +
          " of " +
          count +
          " parts"
        : count + (results.length === 1 ? " part" : " parts");
    get("sheet-pagination").hidden = results.length <= 50;
    get("sheet-page-number").textContent =
      "Page " + (page + 1) + " of " + pages;
    previousPage.disabled = page === 0;
    nextPage.disabled = page + 1 >= pages;
    get("export-sheet").disabled = !results.length;
    filterButton.textContent = sheet.filter ? "Filter · 1 active" : "Filter";
    table.innerHTML =
      '<table><thead><tr><th class="sheet-select" scope="col">' +
      '<button type="button" id="select-visible-sheet-rows" aria-label="Select all rows on this page" title="Select page">#</button></th>' +
      sheet.columns
        .map((key) => {
          const order = direction === 1 ? "ascending" : "descending";
          const title = escape(label(key, custom));
          return (
            '<th scope="col"' +
            (key === sort ? ' aria-sort="' + order + '"' : "") +
            '><div class="sheet-column-heading"><button data-sort="' +
            key +
            '">' +
            title +
            (key === sort ? (direction === 1 ? " ↑" : " ↓") : "") +
            "</button>" +
            (custom.has(key)
              ? '<button class="sheet-edit-column" data-edit-column="' +
                key +
                '" aria-label="Edit column ' +
                title +
                '">✎</button>'
              : "") +
            "</div></th>"
          );
        })
        .join("") +
      '<th class="sheet-add-column" scope="col"><button id="add-sheet-column" type="button" aria-label="Add column" title="Add column">+</button></th>' +
      "</tr></thead><tbody>" +
      pageRows
        .map(
          (part, index) =>
            '<tr data-id="' +
            escape(part.id) +
            '"><td class="sheet-select"><button type="button" data-sheet-control data-select-row aria-pressed="false" title="Drag to select rows" aria-label="' +
            escape("Select row for " + part.part) +
            '">' +
            (offset + index + 1) +
            "</button></td>" +
            sheet.columns
              .map((key) => "<td>" + tableCell(part, key, custom) + "</td>")
              .join("") +
            "<td></td></tr>",
        )
        .join("") +
      "</tbody></table>" +
      (!results.length
        ? '<div class="empty">' +
          (query || sheet.filter
            ? "No matching parts."
            : sheet.partIds
              ? "No parts on this sheet. Use Edit sheet to add parts."
              : "Your inventory is empty. Add a part to get started.") +
          "</div>"
        : "");
    updateRows();
  }

  function paintRows() {
    for (const handle of table.querySelectorAll("[data-select-row]")) {
      const row = handle.closest("tr");
      const marked = selected.has(row.dataset.id);
      handle.disabled = busy;
      handle.setAttribute("aria-pressed", marked);
      row.classList.toggle("sheet-row-selected", marked);
    }
  }

  function updateRows() {
    paintRows();
    const all = get("select-visible-sheet-rows");
    const onPage = pageRows.filter((part) => selected.has(part.id)).length;
    const pageSelected = onPage > 0 && onPage === pageRows.length;
    all.disabled = !pageRows.length || busy;
    all.setAttribute(
      "aria-pressed",
      pageSelected ? "true" : onPage ? "mixed" : "false",
    );
    selectMatches.hidden =
      !pageSelected ||
      results.length <= selected.size ||
      results.length <= pageRows.length;
    selectMatches.disabled = busy;
    get("sheet-bulk").hidden = !selected.size;
    get("sheet-selection-count").textContent =
      selected.size.toLocaleString() + " selected";
    bulkDelete.disabled = busy;
    bulkCopy.disabled = busy;
    get("clear-sheet-selection").disabled = busy;
  }

  function selectRange(start, end) {
    const first = results.findIndex((part) => part.id === start);
    const last = results.findIndex((part) => part.id === end);
    if (first < 0 || last < 0) return;
    for (const part of results.slice(
      Math.min(first, last),
      Math.max(first, last) + 1,
    ))
      selected.add(part.id);
  }

  let gesture;
  table.onpointerdown = (event) => {
    const handle = event.target.closest("[data-select-row]");
    if (
      busy ||
      event.button !== 0 ||
      (event.pointerType === "touch" && !handle) ||
      (event.target.closest("button, input, a, textarea, select") && !handle)
    )
      return;
    const row = event.target.closest("tbody tr[data-id]");
    if (!row) return;
    event.preventDefault();
    const id = row.dataset.id;
    const additive = event.ctrlKey || event.metaKey;
    const from =
      event.shiftKey && results.some((part) => part.id === rangeAnchor)
        ? rangeAnchor
        : id;
    if (!event.shiftKey) rangeAnchor = id;
    const base = additive ? new Set(selected) : new Set();
    gesture = {
      pointer: event.pointerId,
      from,
      last: id,
      base,
      toggle: additive && selected.has(id) && from === id,
    };
    table.setPointerCapture(event.pointerId);
    row.querySelector("[data-select-row]").focus({ preventScroll: true });
    selected.clear();
    for (const key of base) selected.add(key);
    if (gesture.toggle) selected.delete(id);
    else selectRange(from, id);
    paintRows();
  };
  table.onpointermove = (event) => {
    if (gesture?.pointer !== event.pointerId) return;
    const row = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest("tbody tr[data-id]");
    if (!row || !table.contains(row) || row.dataset.id === gesture.last) return;
    gesture.last = row.dataset.id;
    selected.clear();
    for (const id of gesture.base) selected.add(id);
    selectRange(gesture.from, gesture.last);
    paintRows();
  };
  table.onlostpointercapture = () => {
    if (!gesture) return;
    gesture = undefined;
    message("");
    updateRows();
  };

  table.addEventListener("click", (event) => {
    const handle = event.target.closest("[data-select-row]");
    if (handle && !event.detail && !busy) {
      const id = handle.closest("tr").dataset.id;
      if (event.shiftKey && rangeAnchor) selectRange(rangeAnchor, id);
      else {
        rangeAnchor = id;
        if (selected.has(id)) selected.delete(id);
        else selected.add(id);
      }
      message("");
      updateRows();
      return;
    }
    if (event.target.closest("#select-visible-sheet-rows")) {
      const remove = pageRows.every((part) => selected.has(part.id));
      for (const part of pageRows) {
        if (remove) selected.delete(part.id);
        else selected.add(part.id);
      }
      rangeAnchor = undefined;
      message("");
      updateRows();
      return;
    }
    const button = event.target.closest("button");
    if (!button) return;
    if (button.id === "add-sheet-column") return openField();
    if (button.dataset.editColumn) return openField(button.dataset.editColumn);
    if (button.dataset.editCell)
      return openField(
        button.dataset.editCell,
        button.closest("tr").dataset.id,
      );
    const key = button.dataset.sort;
    if (!key) return;
    direction = key === sort ? -direction : 1;
    sort = key;
    page = 0;
    rangeAnchor = undefined;
    sortBySheet.set(active, { sort, direction });
    render();
    table.querySelector('[data-sort="' + key + '"]').focus();
  });

  function exportRows(parts, separator) {
    const keys = current().columns;
    const custom = customFields();
    const rows = [
      keys.map((key) => label(key, custom)),
      ...parts.map((part) => keys.map((key) => field(part, key, custom))),
    ];
    return rows
      .map((row) =>
        row.map((value) => delimitedCell(value, separator)).join(separator),
      )
      .join("\r\n");
  }

  previousPage.onclick = () => {
    page--;
    render();
  };
  nextPage.onclick = () => {
    page++;
    render();
  };
  get("sheet-page-size").onchange = (event) => {
    pageSize = Number(event.target.value);
    page = 0;
    render();
  };
  selectMatches.onclick = () => {
    for (const part of results) selected.add(part.id);
    updateRows();
    bulkCopy.focus();
  };
  get("clear-sheet-selection").onclick = () => {
    selected.clear();
    rangeAnchor = undefined;
    message("");
    updateRows();
    get("select-visible-sheet-rows").focus();
  };
  get("spreadsheets").addEventListener("keydown", (event) => {
    if (
      busy ||
      event.repeat ||
      !selected.size ||
      document.querySelector("dialog[open]") ||
      event.target.closest("input, textarea, select, [contenteditable]")
    )
      return;
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && key === "c") {
      if (String(window.getSelection())) return;
      event.preventDefault();
      bulkCopy.click();
    } else if (key === "backspace" || key === "delete") {
      event.preventDefault();
      bulkDelete.click();
    }
  });
  bulkCopy.onclick = async () => {
    const parts = results.filter((part) => selected.has(part.id));
    try {
      await navigator.clipboard.writeText(exportRows(parts, "\t"));
      message(
        parts.length === 1
          ? "Copied 1 row."
          : "Copied " + parts.length + " rows.",
      );
    } catch {
      message("Could not copy rows. Check clipboard access and try again.");
    }
  };
  bulkDelete.onclick = async () => {
    if (busy || !selected.size) return;
    const sheet = current();
    const count = selected.size;
    const rows = count === 1 ? "1 row" : count + " rows";
    const inventory = sheet.partIds === null;
    if (
      !confirm(
        inventory
          ? "Permanently delete " + rows + " from inventory and every sheet?"
          : "Remove " +
              rows +
              " from this sheet? The parts will stay in inventory.",
      )
    )
      return;

    if (inventory) {
      busy = true;
      updateRows();
      try {
        if (
          !(await saveParts(
            getParts().filter((part) => !selected.has(part.id)),
          ))
        )
          return;
      } finally {
        busy = false;
        updateRows();
      }
    } else {
      const customColumns = sheet.customColumns?.map((column) => ({
        ...column,
        values: Object.fromEntries(
          Object.entries(column.values).filter(([id]) => !selected.has(id)),
        ),
      }));
      const saved = await persist(
        sheets.map((item) =>
          item === sheet
            ? {
                ...sheet,
                partIds: sheet.partIds.filter((id) => !selected.has(id)),
                customColumns,
              }
            : item,
        ),
        active,
        null,
      );
      if (!saved) return;
    }
    message(
      inventory
        ? "Deleted " + rows + "."
        : "Removed " + rows + " from this sheet.",
    );
    get("select-visible-sheet-rows").focus();
  };

  get("export-sheet").onclick = () => {
    const sheet = current();
    const csv = exportRows(results, ",") + "\r\n";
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
    const custom = customFields();
    columnList.innerHTML = columnOrder
      .map(
        ({ key, shown }, index) =>
          '<div class="sheet-column"><label><input type="checkbox" value="' +
          key +
          '"' +
          (shown ? " checked" : "") +
          ">" +
          escape(label(key, custom)) +
          "</label>" +
          '<button type="button" data-column="' +
          key +
          '" data-move="-1" aria-label="Move ' +
          escape(label(key, custom)) +
          ' up"' +
          (index === 0 ? " disabled" : "") +
          ">↑</button>" +
          '<button type="button" data-column="' +
          key +
          '" data-move="1" aria-label="Move ' +
          escape(label(key, custom)) +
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
      ...[...Object.keys(columns), ...customFields().keys()]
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

  function updateFilterValue() {
    const condition = filterCondition.value;
    const needsValue = condition !== "blank" && condition !== "filled";
    get("sheet-filter-value-label").hidden = !needsValue;
    filterValue.disabled = !needsValue;
    filterValue.required = needsValue;
    filterValue.inputMode =
      condition === "atMost" || condition === "atLeast" ? "numeric" : "text";
  }

  function updateFilterConditions(condition = filterCondition.value) {
    const choices = Object.entries(filterConditions).filter(
      ([key]) =>
        filterColumn.value === "qty" || (key !== "atMost" && key !== "atLeast"),
    );
    filterCondition.replaceChildren(
      ...choices.map(([key, title]) => new Option(title, key)),
    );
    if (choices.some(([key]) => key === condition))
      filterCondition.value = condition;
    updateFilterValue();
  }
  filterColumn.onchange = () => updateFilterConditions();
  filterCondition.onchange = updateFilterValue;

  function openEditor(action) {
    if (busy) return;
    mode = action;
    const sheet = current();
    const editingColumns = action === "columns";
    const editingFilter = action === "filter";
    get("sheet-editor-title").textContent = {
      columns: "Customize columns",
      filter: "Filter spreadsheet",
      new: "New spreadsheet",
      edit: "Edit spreadsheet",
    }[action];
    get("sheet-part-settings").hidden = editingColumns || editingFilter;
    get("sheet-column-settings").hidden = !editingColumns;
    get("sheet-filter-settings").hidden = !editingFilter;
    get("delete-sheet").hidden = action !== "edit";
    clearFilter.hidden = !editingFilter || !sheet.filter;
    saveButton.textContent = {
      columns: "Save columns",
      filter: "Save filter",
      new: "Create sheet",
      edit: "Save sheet",
    }[action];
    name.disabled = editingColumns || editingFilter;
    showError("");
    if (editingColumns) setColumns(sheet.columns);
    else if (editingFilter) {
      const custom = customFields();
      const keys = new Set([
        ...sheet.columns,
        ...Object.keys(columns),
        ...custom.keys(),
      ]);
      filterColumn.replaceChildren(
        ...Array.from(keys, (key) => new Option(label(key, custom), key)),
      );
      filterColumn.value = sheet.filter?.key ?? "part";
      filterValue.value = sheet.filter?.value ?? "";
      updateFilterConditions(sheet.filter?.condition ?? "contains");
    } else {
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
    if (!editingFilter) {
      filterValue.disabled = true;
      filterValue.required = false;
    }
    editor.showModal();
    (editingColumns
      ? columnList.querySelector("input")
      : editingFilter
        ? filterColumn
        : name
    ).focus();
  }

  async function saveFilter(rule) {
    page = 0;
    rangeAnchor = undefined;
    const next = { ...current() };
    if (rule) next.filter = rule;
    else delete next.filter;
    if (
      await persist(
        sheets.map((sheet) => (sheet.id === active ? next : sheet)),
        active,
      )
    )
      filterButton.focus();
  }
  clearFilter.onclick = () => saveFilter();

  function fieldMessage(text) {
    fieldError.textContent = text;
    fieldError.hidden = !text;
  }

  function openField(key, partId) {
    if (busy) return;
    editingColumn = customFields().get(key);
    editingPart = partId ? getParts().find((part) => part.id === partId) : null;
    const cell = !!editingPart;
    get("sheet-field-title").textContent = cell
      ? editingColumn.name
      : editingColumn
        ? "Edit column"
        : "Add column";
    get("sheet-column-name-label").hidden = columnName.disabled = cell;
    get("sheet-cell-label").hidden = !cell;
    deleteColumn.hidden = cell || !editingColumn;
    columnName.value = editingColumn?.name ?? "";
    cellValue.value = cell ? field(editingPart, key, customFields()) : "";
    get("sheet-cell-part").textContent = editingPart?.part ?? "";
    fieldMessage("");
    fieldEditor.showModal();
    (cell ? cellValue : columnName).focus();
  }

  const updateSheet = (changes) =>
    sheets.map((item) => (item === current() ? { ...item, ...changes } : item));
  fieldEditor.querySelector("form").onsubmit = async (event) => {
    event.preventDefault();
    const sheet = current();
    const custom = sheet.customColumns ?? [];
    if (editingPart) {
      const values = {
        ...editingColumn.values,
        [editingPart.id]: cellValue.value,
      };
      if (!cellValue.value) delete values[editingPart.id];
      const key = editingColumn.id;
      const partId = editingPart.id;
      if (
        await persist(
          updateSheet({
            customColumns: custom.map((column) =>
              column === editingColumn ? { ...column, values } : column,
            ),
          }),
          active,
          fieldEditor,
        )
      ) {
        table
          .querySelector(
            'tr[data-id="' +
              CSS.escape(partId) +
              '"] [data-edit-cell="' +
              key +
              '"]',
          )
          ?.focus();
      }
      return;
    }
    const title = columnName.value.trim();
    if (!title) return fieldMessage("Enter a column name.");
    const key = editingColumn?.id ?? "custom-" + crypto.randomUUID();
    const changes = editingColumn
      ? {
          customColumns: custom.map((column) =>
            column === editingColumn ? { ...column, name: title } : column,
          ),
        }
      : {
          customColumns: [...custom, { id: key, name: title, values: {} }],
          columns: [...sheet.columns, key],
        };
    if (await persist(updateSheet(changes), active, fieldEditor))
      table.querySelector('[data-edit-column="' + key + '"]')?.focus();
  };
  deleteColumn.onclick = async () => {
    if (
      busy ||
      !confirm("Delete this column and all its values from this sheet?")
    )
      return;
    const sheet = current();
    const keys = sheet.columns.filter((key) => key !== editingColumn.id);
    if (
      await persist(
        updateSheet({
          columns: keys.length ? keys : defaultColumns,
          customColumns: sheet.customColumns.filter(
            (column) => column !== editingColumn,
          ),
          ...(sheet.filter?.key === editingColumn.id
            ? { filter: undefined }
            : {}),
        }),
        active,
        fieldEditor,
      )
    )
      get("add-sheet-column").focus();
  };
  get("close-sheet-field").onclick = () => {
    if (!busy) fieldEditor.close();
  };
  fieldEditor.oncancel = (event) => {
    if (busy) event.preventDefault();
  };

  async function persist(next, nextActive, dialog = editor) {
    if (busy) return false;
    const show =
      dialog === editor
        ? showError
        : dialog === fieldEditor
          ? fieldMessage
          : message;
    if (new TextEncoder().encode(JSON.stringify(next)).length > sheetLimit) {
      show(
        "This workbook is full. Remove some rows or shorten custom cell values.",
      );
      return false;
    }
    busy = true;
    const buttons = [
      saveButton,
      get("delete-sheet"),
      saveField,
      deleteColumn,
      clearFilter,
    ];
    buttons.forEach((button) => {
      button.disabled = true;
    });
    updateRows();
    show("");
    try {
      const result = await store.saveSheets(next, revision);
      sheets = next;
      revision = result.revision;
      if (active !== nextActive) switchSheet(nextActive);
      dialog?.close();
      if (dialog === editor) renderTabs(true);
      render();
      return true;
    } catch (error) {
      show(error.message);
      return false;
    } finally {
      busy = false;
      buttons.forEach((button) => {
        button.disabled = false;
      });
      updateRows();
    }
  }

  editor.querySelector("form").onsubmit = (event) => {
    event.preventDefault();
    const sheet = current();
    if (mode === "filter") {
      const rule = {
        key: filterColumn.value,
        condition: filterCondition.value,
        value: filterValue.disabled ? "" : filterValue.value.trim(),
      };
      if (
        !validFilter(
          rule,
          new Set([...Object.keys(columns), ...customFields().keys()]),
        )
      )
        return showError(
          rule.condition === "atMost" || rule.condition === "atLeast"
            ? "Enter a whole number from 0 to 999,999,999."
            : "Enter a filter value.",
        );
      return saveFilter(rule);
    }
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
  filterButton.onclick = () => openEditor("filter");
  renderTabs();
  return { render };
}
