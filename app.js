
// CSV DATA - Dukascopy + Normal CSV Support
function parseCSV(text) {
  const lines = text
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/)
    .filter(line => line.trim());

  if (lines.length < 61) {
    throw new Error("کم از کم 60 کینڈلز درکار ہیں۔");
  }

  // Automatically detect delimiter
  const firstLine = lines[0];

  const delimiters = [";", ",", "\t"];

  const delimiter = delimiters.sort(
    (a, b) =>
      firstLine.split(b).length -
      firstLine.split(a).length
  )[0];

  const splitRow = line =>
    line.split(delimiter).map(x =>
      x.trim().replace(/^["']|["']$/g, "")
    );

  const firstRow = splitRow(firstLine);

  // Detect whether CSV has headers
  const normalize = x =>
    x.toLowerCase().replace(/[^a-z]/g, "");

  const aliases = {
    open: ["open", "o"],
    high: ["high", "h"],
    low: ["low", "l"],
    close: ["close", "c"]
  };

  const headers = firstRow.map(normalize);

  const idx = {};

  for (const key of ["open", "high", "low", "close"]) {
    idx[key] = headers.findIndex(h =>
      aliases[key].includes(h)
    );
  }

  const hasHeader =
    Object.values(idx).every(i => i !== -1);

  let startIndex = hasHeader ? 1 : 0;

  // Dukascopy files usually have no header:
  // DateTime;Open;High;Low;Close;Volume
  // Or Date;Time;Open;High;Low;Close;Volume

  if (!hasHeader) {
    if (firstRow.length >= 7) {
      idx.open = 2;
      idx.high = 3;
      idx.low = 4;
      idx.close = 5;
    } else if (firstRow.length === 6) {
      idx.open = 1;
      idx.high = 2;
      idx.low = 3;
      idx.close = 4;
    } else if (firstRow.length >= 5) {
      idx.open = 0;
      idx.high = 1;
      idx.low = 2;
      idx.close = 3;
    } else {
      throw new Error("CSV کا فارمیٹ درست نہیں ہے۔");
    }
  }

  const rows = [];

  for (let i = startIndex; i < lines.length; i++) {
    const a = splitRow(lines[i]);

    const open = Number(a[idx.open]);
    const high = Number(a[idx.high]);
    const low = Number(a[idx.low]);
    const close = Number(a[idx.close]);

    if (
      [open, high, low, close].every(Number.isFinite) &&
      open > 0 &&
      high > 0 &&
      low > 0 &&
      close > 0 &&
      high >= Math.max(open, close, low) &&
      low <= Math.min(open, close, high)
    ) {
      rows.push({
        open,
        high,
        low,
        close
      });
    }
  }

  if (rows.length < 60) {
    throw new Error(
      `صرف ${rows.length} درست کینڈلز ملیں۔ کم از کم 60 ضروری ہیں۔`
    );
  }

  return rows;
}
