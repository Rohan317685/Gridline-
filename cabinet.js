export const defaultCabinet = { rows: 26, columns: 5 };
export const cabinetLimits = { rows: 52, columns: 30 };

export function rowLabel(index) {
  return index <= 26
    ? String.fromCharCode(64 + index)
    : "A" + String.fromCharCode(38 + index);
}

export function drawerPosition(slot) {
  const match = typeof slot === "string" && /^(A?[A-Z])([1-9]\d?)$/.exec(slot);
  if (!match) return null;
  const [, label, column] = match;
  const rows =
    label.charCodeAt(label.length - 1) - 64 + (label.length === 2 ? 26 : 0);
  const columns = Number(column);
  return rows <= cabinetLimits.rows && columns <= cabinetLimits.columns
    ? { rows, columns }
    : null;
}

export function fitsCabinet(slot, cabinet) {
  const position = drawerPosition(slot);
  return (
    !!position &&
    position.rows <= cabinet.rows &&
    position.columns <= cabinet.columns
  );
}

export function validCabinet(cabinet) {
  return (
    !!cabinet &&
    Object.keys(cabinetLimits).every(
      (key) =>
        Number.isInteger(cabinet[key]) &&
        cabinet[key] >= 1 &&
        cabinet[key] <= cabinetLimits[key],
    )
  );
}

export function cabinetForParts(cabinet, parts) {
  const size = { ...cabinet };
  for (const part of parts) {
    const position = drawerPosition(part?.slot);
    if (!position) continue;
    size.rows = Math.max(size.rows, position.rows);
    size.columns = Math.max(size.columns, position.columns);
  }
  return size;
}
