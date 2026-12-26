export const columns = {
  slot: "Drawer",
  part: "Part name",
  pkg: "Package",
  qty: "Quantity",
  notes: "Notes",
  lcsc: "LCSC #",
  model: "3D model",
};

export const defaultColumns = ["slot", "part", "pkg", "qty", "notes"];
export const defaultSheet = {
  id: "inventory",
  name: "All inventory",
  columns: defaultColumns,
  partIds: null,
};
export const sheetLimit = 512 * 1024;
export const columnNameLimit = 80;
export const cellLimit = 2000;
export const filterConditions = {
  contains: "Contains",
  equals: "Equals",
  blank: "Is empty",
  filled: "Is not empty",
  atMost: "At most",
  atLeast: "At least",
};

export function validFilter(filter, keys) {
  if (
    !filter ||
    !keys.has(filter.key) ||
    !Object.hasOwn(filterConditions, filter.condition) ||
    typeof filter.value !== "string" ||
    filter.value.length > cellLimit
  )
    return false;
  if (filter.condition === "blank" || filter.condition === "filled")
    return filter.value === "";
  if (filter.condition === "atMost" || filter.condition === "atLeast")
    return filter.key === "qty" && /^\d{1,9}$/.test(filter.value);
  return !!filter.value.trim();
}

const partId = (id) => typeof id === "string" && /^[-a-zA-Z0-9_]+$/.test(id);

function validCustomColumn(column) {
  return (
    column &&
    typeof column.id === "string" &&
    /^custom-[\w-]{1,64}$/.test(column.id) &&
    typeof column.name === "string" &&
    !!column.name.trim() &&
    column.name.length <= columnNameLimit &&
    column.values &&
    typeof column.values === "object" &&
    !Array.isArray(column.values) &&
    Object.entries(column.values).every(
      ([id, value]) =>
        partId(id) && typeof value === "string" && value.length <= cellLimit,
    )
  );
}

export function validSheets(sheets) {
  if (!Array.isArray(sheets) || !sheets.length) return false;
  const ids = new Set();
  return sheets.every((sheet, index) => {
    const custom =
      sheet?.customColumns === undefined ? [] : sheet.customColumns;
    if (!Array.isArray(custom) || !custom.every(validCustomColumn))
      return false;
    const customIds = new Set(custom.map((column) => column.id));
    if (customIds.size !== custom.length) return false;
    if (
      sheet?.filter !== undefined &&
      !validFilter(
        sheet.filter,
        new Set([...Object.keys(columns), ...customIds]),
      )
    )
      return false;
    if (
      !sheet ||
      typeof sheet.id !== "string" ||
      !/^[\w-]{1,64}$/.test(sheet.id) ||
      ids.has(sheet.id) ||
      (index === 0
        ? sheet.id !== defaultSheet.id
        : sheet.id === defaultSheet.id) ||
      typeof sheet.name !== "string" ||
      !sheet.name.trim() ||
      sheet.name.length > 60 ||
      !Array.isArray(sheet.columns) ||
      !sheet.columns.length ||
      new Set(sheet.columns).size !== sheet.columns.length ||
      !sheet.columns.every(
        (key) =>
          typeof key === "string" &&
          (Object.hasOwn(columns, key) || customIds.has(key)),
      )
    )
      return false;
    ids.add(sheet.id);
    return index === 0
      ? sheet.partIds === null
      : Array.isArray(sheet.partIds) && sheet.partIds.every(partId);
  });
}
