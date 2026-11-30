const EOCD_SIGNATURE = 0x06054b50;
const CD_SIGNATURE = 0x02014b50;
const LFH_SIGNATURE = 0x04034b50;
const EXCEL_EPOCH_UTC_MS = Date.UTC(1899, 11, 30, 0, 0, 0);

function findEndOfCentralDirectory(view: DataView): number {
  const minOffset = Math.max(0, view.byteLength - 65557);
  for (let offset = view.byteLength - 22; offset >= minOffset; offset -= 1) {
    if (view.getUint32(offset, true) === EOCD_SIGNATURE) return offset;
  }
  return -1;
}

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== "undefined") {
    const stream = new DecompressionStream("deflate-raw");
    const writer = stream.writable.getWriter();
    const copy = new Uint8Array(compressed.byteLength);
    copy.set(compressed);
    const writePromise = writer.write(copy).then(() => writer.close());
    const reader = stream.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        total += value.byteLength;
      }
    }
    await writePromise;
    const output = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      output.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return output;
  }
  throw new Error("目前瀏覽器不支援直接解壓 .xlsx（缺少 DecompressionStream），請先轉存為 UTF-8 CSV 後再匯入。");
}

async function extractZipTextEntries(buffer: ArrayBuffer, targets: Set<string>): Promise<Map<string, string>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const eocdOffset = findEndOfCentralDirectory(view);
  if (eocdOffset < 0) {
    throw new Error("無法解析 .xlsx 檔案結構（找不到 ZIP 目錄結尾），請確認檔案未損毀。");
  }

  const entryCount = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder("utf-8");
  const results = new Map<string, string>();

  let offset = cdOffset;
  for (let index = 0; index < entryCount && offset + 46 <= view.byteLength; index += 1) {
    if (view.getUint32(offset, true) !== CD_SIGNATURE) break;
    const compressionMethod = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    offset += 46 + nameLen + extraLen + commentLen;

    if (!targets.has(name)) continue;
    if (localHeaderOffset + 30 > view.byteLength || view.getUint32(localHeaderOffset, true) !== LFH_SIGNATURE) {
      throw new Error(`無法讀取 .xlsx 內部項目：${name}`);
    }
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawData = bytes.subarray(dataStart, dataStart + compressedSize);

    if (compressionMethod === 0) {
      results.set(name, decoder.decode(rawData));
    } else if (compressionMethod === 8) {
      const inflated = await inflateRaw(rawData);
      results.set(name, decoder.decode(inflated));
    } else {
      throw new Error(`不支援的 .xlsx 壓縮格式（method ${compressionMethod}），請另存為 CSV 後匯入。`);
    }
  }

  return results;
}

function columnLettersToIndex(ref: string): number {
  const match = /^([A-Z]+)/i.exec(ref);
  if (!match) return -1;
  const letters = match[1].toUpperCase();
  let index = 0;
  for (let i = 0; i < letters.length; i += 1) {
    index = index * 26 + (letters.charCodeAt(i) - 64);
  }
  return index - 1;
}

function parseSharedStrings(xmlText: string | undefined): string[] {
  if (!xmlText) return [];
  const doc = new DOMParser().parseFromString(xmlText, "application/xml");
  const items = Array.from(doc.getElementsByTagName("si"));
  return items.map((si) => {
    const textNodes = Array.from(si.getElementsByTagName("t"));
    return textNodes.map((node) => node.textContent ?? "").join("");
  });
}

function parseWorksheetRows(xmlText: string, sharedStrings: string[]): string[][] {
  const doc = new DOMParser().parseFromString(xmlText, "application/xml");
  const rowNodes = Array.from(doc.getElementsByTagName("row"));
  const rows: string[][] = [];

  for (const rowNode of rowNodes) {
    const cells = Array.from(rowNode.getElementsByTagName("c"));
    const rowValues: string[] = [];

    for (const cell of cells) {
      const ref = cell.getAttribute("r") ?? "";
      const colIndex = columnLettersToIndex(ref);
      const targetIndex = colIndex >= 0 ? colIndex : rowValues.length;
      const cellType = cell.getAttribute("t") ?? "";

      let value = "";
      if (cellType === "s") {
        const vText = cell.getElementsByTagName("v")[0]?.textContent ?? "";
        const ssIndex = Number(vText);
        value = Number.isInteger(ssIndex) && ssIndex >= 0 ? (sharedStrings[ssIndex] ?? "") : "";
      } else if (cellType === "inlineStr") {
        const tNodes = Array.from(cell.getElementsByTagName("t"));
        value = tNodes.map((node) => node.textContent ?? "").join("");
      } else {
        value = cell.getElementsByTagName("v")[0]?.textContent ?? "";
      }

      while (rowValues.length < targetIndex) rowValues.push("");
      rowValues[targetIndex] = value;
    }

    rows.push(rowValues);
  }

  return rows;
}

export function formatExcelSerialDateTime(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 20000 || serial > 90000) return null;
  const totalSeconds = Math.round(serial * 86400);
  const date = new Date(EXCEL_EPOCH_UTC_MS + totalSeconds * 1000);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  const hours = String(date.getUTCHours()).padStart(2, "0");
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  const seconds = String(date.getUTCSeconds()).padStart(2, "0");
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

export async function readXlsxFirstSheetRows(buffer: ArrayBuffer): Promise<string[][]> {
  const entries = await extractZipTextEntries(
    buffer,
    new Set(["xl/sharedStrings.xml", "xl/worksheets/sheet1.xml"]),
  );
  const sheetXml = entries.get("xl/worksheets/sheet1.xml");
  if (!sheetXml) {
    throw new Error("找不到 .xlsx 第一張工作表（xl/worksheets/sheet1.xml）。");
  }
  const sharedStrings = parseSharedStrings(entries.get("xl/sharedStrings.xml"));
  return parseWorksheetRows(sheetXml, sharedStrings);
}
