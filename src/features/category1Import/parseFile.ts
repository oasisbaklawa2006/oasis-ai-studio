import {
  buildColumnMappings,
  CATEGORY1_COLUMN_ALIASES,
  mapRawRowToCategory1,
  normalizeHeader,
} from "./columnMapping";
import { detectInFileDuplicates } from "./duplicateDetection";
import type { ParseFileResult, StagedCategory1Row } from "./types";
import { validateCategory1Row } from "./validate";

/** Splits CSV text into rows of cells. A quoted cell may hold commas, quotes and line breaks. */
function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let cells: string[] = [];
  let current = "";
  let inQuotes = false;
  const endCell = () => {
    cells.push(current.trim());
    current = "";
  };
  const endRow = () => {
    endCell();
    if (cells.some(Boolean)) rows.push(cells);
    cells = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (ch === '"') {
      if (inQuotes && text.charAt(i + 1) === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      endCell();
    } else if (ch === "\n" && !inQuotes) {
      endRow();
    } else if (ch !== "\r" || inQuotes) {
      current += ch;
    }
  }
  endRow();
  return rows;
}

function rowsToRecords([headers, ...rows]: string[][]): Record<string, string>[] {
  return rows.map((cells) =>
    Object.fromEntries(headers.map((header, idx) => [header, cells.at(idx) ?? ""])),
  );
}

export function parseCsvText(text: string): Record<string, string>[] {
  const rows = parseCsvRows(text.replace(/^\uFEFF/, ""));
  return rows.length < 2 ? [] : rowsToRecords(rows);
}

const namesProducts = (cell: string) =>
  CATEGORY1_COLUMN_ALIASES[normalizeHeader(cell)] === "product_name";

async function readSheets(file: Blob) {
  try {
    const { default: read } = await import("read-excel-file/universal-single-thread");
    return (await read(file)).map((sheet) => sheet.data);
  } catch (error) {
    throw new Error("This Excel file could not be opened. Save it again as .xlsx and retry.", {
      cause: error,
    });
  }
}

/** Reads the first sheet that has a product name column; the column titles need not be on the first row. */
export async function parseXlsxFile(file: Blob): Promise<Record<string, string>[]> {
  const sheets = (await readSheets(file)).map((data) => {
    const rows = data.map((cells) =>
      cells.map((cell) =>
        cell == null ? "" : cell instanceof Date ? cell.toISOString() : String(cell).trim(),
      ),
    );
    return { rows, titles: rows.slice(0, 10).findIndex((cells) => cells.some(namesProducts)) };
  });
  const sheet = sheets.find(({ titles }) => titles >= 0);
  if (!sheet) {
    throw new Error(
      'No sheet has a "Product name" column. Add that title above the product names.',
    );
  }
  return rowsToRecords(sheet.rows.slice(sheet.titles).filter((cells) => cells.some(Boolean)));
}

export function parseJsonText(text: string): Record<string, string>[] {
  const parsed = JSON.parse(text) as unknown;
  const rows = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { rows?: unknown }).rows)
      ? (parsed as { rows: unknown[] }).rows
      : null;

  if (!rows) {
    throw new Error("JSON must be an array of objects or { rows: [...] }");
  }

  return rows.map((row) => {
    if (!row || typeof row !== "object") return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(row as Record<string, unknown>)) {
      out[k] = v == null ? "" : String(v);
    }
    return out;
  });
}

function stageRows(rawRows: Record<string, string>[], fileName: string): StagedCategory1Row[] {
  const sourceDocument = fileName.replace(/\.[^.]+$/, "");
  const staged: StagedCategory1Row[] = rawRows.map((raw, idx) => {
    const row = mapRawRowToCategory1(raw, idx + 1, sourceDocument);
    const issues = validateCategory1Row(row);
    return {
      row,
      raw,
      columnMappings: buildColumnMappings(raw),
      issues,
      duplicates: [],
      canSubmit: false,
    };
  });

  const dupes = detectInFileDuplicates(staged);
  for (const entry of dupes) {
    const target = staged.find((s) => s.row.rowIndex === entry.rowIndex);
    if (!target) continue;
    target.duplicates.push(...entry.duplicates);
    if (entry.duplicates.some((d) => d.kind.startsWith("in_file"))) {
      target.issues.push({
        level: "error",
        code: "duplicate_in_file",
        message: `Duplicate in file: ${entry.duplicates.map((d) => d.matchedValue).join(", ")}`,
      });
    }
  }

  for (const s of staged) {
    s.canSubmit = !s.issues.some((i) => i.level === "error");
  }

  return staged;
}

export async function parseCategory1File(file: File): Promise<ParseFileResult> {
  const extension = file.name.toLowerCase().split(".").pop();
  if (extension !== "xlsx" && extension !== "csv" && extension !== "json") {
    throw new Error(
      "Choose an Excel (.xlsx), CSV or JSON file. Save an older .xls file as .xlsx first.",
    );
  }
  const rawRows =
    extension === "xlsx"
      ? await parseXlsxFile(file)
      : extension === "json"
        ? parseJsonText(await file.text())
        : parseCsvText(await file.text());

  if (!rawRows.length) {
    throw new Error("The file has no product rows.");
  }

  return {
    format: extension,
    fileName: file.name,
    sourceDocument: file.name.replace(/\.[^.]+$/, ""),
    rawRows,
    staged: stageRows(rawRows, file.name),
  };
}
