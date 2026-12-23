"use strict";

const $ = id => document.getElementById(id);

// HASNAIN AI TRADING PRO V2.0

function splitCSVLine(line, delimiter) {
  const out = [];
  let value = "";
  let quoted = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];

    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        value += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (ch === delimiter && !quoted) {
      out.push(value.trim());
      value = "";
    } else {
      value += ch;
    }
  }

  out.push(value.trim());
  return out.map(x => x.replace(/^["']|["']$/g, "").trim());
}

function parseDukascopyDate(value) {
  const s = String(value || "").trim();

  let m = s.match(/^(\d{4})(\d{2})(\d{2})[ T](\d{2})(\d{2})(\d{2})$/);

  if (m) {
    return Date.UTC(
      Number(m[1]),
      Number(m[2]) - 1,
      Number(m[3]),
      Number(m[4]),
      Number(m[5]),
      Number(m[6])
    );
  }

  m = s.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/);

  if (m) {
    return Date.UTC(
      Number(m[1]),
      Number(m[2]) - 1,
      Number(m[3]),
      Number(m[4]),
      Number(m[5]),
      Number(m[6])
    );
  }

  const parsed = Date.parse(s);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseCSV(text) {
  const lines = String(text || "")
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map(x => x.trim())
    .filter(Boolean);

  if (lines.length < 61) {
    throw new Error("کم از کم 60 کینڈلز درکار ہیں۔");
  }

  const delimiter = lines[0].includes(";")
    ? ";"
    : lines[0].includes("\t") ? "\t" : ",";

  const first = splitCSVLine(lines[0], delimiter);

  const norm = x =>
    String(x).toLowerCase().replace(/[^a-z]/g, "");

  const headers = first.map(norm);

  const aliases = {
    datetime: ["datetime", "timestamp", "date", "time"],
    open: ["open", "o"],
    high: ["high", "h"],
    low: ["low", "l"],
    close: ["close", "c"]
  };

  const idx = {};

  for (const key of Object.keys(aliases)) {
    idx[key] = headers.findIndex(
      x => aliases[key].includes(x)
    );
  }

  const hasHeader =
    idx.open >= 0 &&
    idx.high >= 0 &&
    idx.low >= 0 &&
    idx.close >= 0;

  let start = hasHeader ? 1 : 0;

  if (!hasHeader) {
    if (first.length === 6) {
      idx.datetime = 0;
      idx.open = 1;
      idx.high = 2;
      idx.low = 3;
      idx.close = 4;
    } else if (first.length === 7) {
      idx.datetime = -1;
      idx.open = 2;
      idx.high = 3;
      idx.low = 4;
      idx.close = 5;
    } else if (first.length === 5) {
      idx.datetime = -1;
      idx.open = 0;
      idx.high = 1;
      idx.low = 2;
      idx.close = 3;
    } else {
      throw new Error("CSV کا فارمیٹ پہچانا نہیں جا سکا۔");
    }
  }

  const rows = [];

  for (let i = start; i < lines.length; i++) {
    const a = splitCSVLine(lines[i], delimiter);

    let timestamp = null;

    if (idx.datetime >= 0 && a[idx.datetime] !== undefined) {
      timestamp = parseDukascopyDate(a[idx.datetime]);
    } else if (a.length >= 7) {
      timestamp = parseDukascopyDate(
        `${a[0]} ${a[1]}`
      );
    }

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
        timestamp,
        open,
        high,
        low,
        close
      });
    }
  }

  if (rows.length < 60) {
    throw new Error(
      `صرف ${rows.length} درست OHLC کینڈلز ملیں۔`
    );
  }

  if (rows.every(r => Number.isFinite(r.timestamp))) {
    rows.sort((a, b) => a.timestamp - b.timestamp);
  }

  return rows;
}// TIMEFRAME CONVERSION

function aggregateCandles(rows, timeframe) {
  const minutes = {
    "1m": 1,
    "5m": 5,
    "15m": 15,
    "1h": 60,
    "4h": 240
  }[timeframe] || 1;

  if (
    minutes === 1 ||
    !rows.every(r => Number.isFinite(r.timestamp))
  ) {
    return rows;
  }

  const bucketMs = minutes * 60000;
  const groups = new Map();

  for (const r of rows) {
    const bucket =
      Math.floor(r.timestamp / bucketMs) * bucketMs;

    if (!groups.has(bucket)) {
      groups.set(bucket, {
        timestamp: bucket,
        open: r.open,
        high: r.high,
        low: r.low,
        close: r.close
      });
    } else {
      const g = groups.get(bucket);
      g.high = Math.max(g.high, r.high);
      g.low = Math.min(g.low, r.low);
      g.close = r.close;
    }
  }

  return Array.from(groups.values())
    .sort((a, b) => a.timestamp - b.timestamp);
}

// EMA

function ema(values, period) {
  const k = 2 / (period + 1);
  const out = [];
  let value = values[0];

  values.forEach((x, i) => {
    value = i === 0
      ? x
      : x * k + value * (1 - k);

    out.push(value);
  });

  return out;
}

// RSI

function rsi(values, period = 14) {
  if (values.length <= period) return 50;

  let gains = 0;
  let losses = 0;

  for (let i = 1; i <= period; i++) {
    const change = values[i] - values[i - 1];

    gains += Math.max(change, 0);
    losses += Math.max(-change, 0);
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;

  for (let i = period + 1; i < values.length; i++) {
    const change = values[i] - values[i - 1];

    avgGain =
      (avgGain * (period - 1) +
      Math.max(change, 0)) / period;

    avgLoss =
      (avgLoss * (period - 1) +
      Math.max(-change, 0)) / period;
  }

  if (avgLoss === 0 && avgGain === 0) return 50;
  if (avgLoss === 0) return 100;
  if (avgGain === 0) return 0;

  return 100 - 100 / (1 + avgGain / avgLoss);
}

// ATR

function atr(rows, period = 14) {
  const ranges = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const previous = rows[i - 1].close;

    ranges.push(Math.max(
      r.high - r.low,
      Math.abs(r.high - previous),
      Math.abs(r.low - previous)
    ));
  }

  const recent = ranges.slice(-period);

  return recent.length
    ? recent.reduce((a, b) => a + b, 0) / recent.length
    : 0;
}

// HIGHER TIMEFRAME TREND

function getTrend(rows) {
  if (rows.length < 50) return "نامکمل";

  const closes = rows.map(r => r.close);
  const n = closes.length;

  const e9 = ema(closes, 9)[n - 1];
  const e21 = ema(closes, 21)[n - 1];
  const e50 = ema(closes, 50)[n - 1];

  if (e9 > e21 && e21 > e50) {
    return "Bullish";
  }

  if (e9 < e21 && e21 < e50) {
    return "Bearish";
  }

  return "Mixed";
}// ======================================
// MAIN AI MARKET ANALYSIS
// ======================================

function analyze(rows, higherRows = []) {
  if (rows.length < 60) {
    throw new Error("کم از کم 60 کینڈلز ضروری ہیں۔");
  }

  const closes = rows.map(r => r.close);
  const n = rows.length;
  const last = rows[n - 1];
  const prev = rows[n - 2];

  const e9 = ema(closes, 9);
  const e21 = ema(closes, 21);
  const e50 = ema(closes, 50);

  const rv = rsi(closes);
  const volatility = atr(rows);

  let bull = 0;
  let bear = 0;

  const br = [];
  const sr = [];
  const neutral = [];

  // EMA TREND
  if (e9[n-1] > e21[n-1] && e21[n-1] > e50[n-1]) {
    bull += 2;
    br.push("EMA مثبت ٹرینڈ دکھا رہے ہیں۔");
  } else if (e9[n-1] < e21[n-1] && e21[n-1] < e50[n-1]) {
    bear += 2;
    sr.push("EMA منفی ٹرینڈ دکھا رہے ہیں۔");
  } else {
    neutral.push("EMA ٹرینڈ واضح نہیں۔");
  }

  if (last.close > e21[n-1]) {
    bull++;
    br.push("قیمت EMA21 سے اوپر ہے۔");
  } else if (last.close < e21[n-1]) {
    bear++;
    sr.push("قیمت EMA21 سے نیچے ہے۔");
  }

  // RSI
  if (rv > 52 && rv < 70) {
    bull++;
    br.push("RSI مثبت مومینٹم دکھا رہا ہے۔");
  } else if (rv < 48 && rv > 30) {
    bear++;
    sr.push("RSI منفی مومینٹم دکھا رہا ہے۔");
  } else {
    neutral.push("RSI واضح سمت نہیں دکھا رہا۔");
  }

  // MARKET STRUCTURE
  const recent = rows.slice(-21, -1);
  const prevHigh = Math.max(...recent.map(r => r.high));
  const prevLow = Math.min(...recent.map(r => r.low));

  // LIQUIDITY SWEEP
  const bullishSweep =
    last.low < prevLow && last.close > prevLow;

  const bearishSweep =
    last.high > prevHigh && last.close < prevHigh;

  if (bullishSweep) {
    bull += 2;
    br.push("Bullish Liquidity Sweep ملا۔");
  }

  if (bearishSweep) {
    bear += 2;
    sr.push("Bearish Liquidity Sweep ملا۔");
  }

  // BREAK OF STRUCTURE
  if (last.close > prevHigh) {
    bull += 2;
    br.push("Bullish BOS ملا۔");
  }

  if (last.close < prevLow) {
    bear += 2;
    sr.push("Bearish BOS ملا۔");
  }

  // CANDLE REJECTION
  const body = Math.abs(last.close - last.open);
  const upper = last.high - Math.max(last.open, last.close);
  const lower = Math.min(last.open, last.close) - last.low;

  if (
    last.close > last.open &&
    lower > Math.max(body * 1.5, volatility * 0.2)
  ) {
    bull++;
    br.push("Bullish Rejection Candle ملا۔");
  }

  if (
    last.close < last.open &&
    upper > Math.max(body * 1.5, volatility * 0.2)
  ) {
    bear++;
    sr.push("Bearish Rejection Candle ملا۔");
  }

  // ENGULFING
  if (
    last.close > last.open &&
    prev.close < prev.open &&
    last.open <= prev.close &&
    last.close >= prev.open
  ) {
    bull++;
    br.push("Bullish Engulfing ملا۔");
  }

  if (
    last.close < last.open &&
    prev.close > prev.open &&
    last.open >= prev.close &&
    last.close <= prev.open
  ) {
    bear++;
    sr.push("Bearish Engulfing ملا۔");
  }

  // HIGHER TIMEFRAME CONFIRMATION
  if (higherRows.length >= 60) {
    const trend = getTrend(higherRows);

    if (trend === "Bullish") {
      bull++;
      br.push("Higher Timeframe Bullish ہے۔");
    } else if (trend === "Bearish") {
      bear++;
      sr.push("Higher Timeframe Bearish ہے۔");
    } else {
      neutral.push("Higher Timeframe Mixed ہے۔");
    }
  } else {
    neutral.push("Higher Timeframe ڈیٹا ناکافی ہے۔");
  }

  // SUPPORT AND RESISTANCE
  const swing = rows.slice(-50);

  const support = Math.min(...swing.map(r => r.low));
  const resistance = Math.max(...swing.map(r => r.high));

  // CONFIDENCE SCORE
  const confidence = Math.min(
    100,
    Math.round(Math.max(bull, bear) / 12 * 100)
  );

  // SIGNAL FILTER
  let signal = "WAIT";
  let reasons = [];

  if (
    bull >= 6 &&
    bull >= bear + 2 &&
    confidence >= 50 &&
    !bearishSweep
  ) {
    signal = "BUY";
    reasons = br;
  } else if (
    bear >= 6 &&
    bear >= bull + 2 &&
    confidence >= 50 &&
    !bullishSweep
  ) {
    signal = "SELL";
    reasons = sr;
  }

  let strength = "Low";

  if (confidence >= 75) {
    strength = "High";
  } else if (confidence >= 50) {
    strength = "Medium";
  }

  if (signal === "WAIT") {
    reasons.push("BUY یا SELL کی تصدیق مکمل نہیں۔");
    neutral.push(`Bull: ${bull} | Bear: ${bear}`);
  }

  // STOP LOSS AND TAKE PROFIT
  let stop = null;
  let target = null;

  if (signal === "BUY" && volatility > 0) {
    stop = last.close - 1.5 * volatility;
    target = last.close + 2 * volatility;
  } else if (signal === "SELL" && volatility > 0) {
    stop = last.close + 1.5 * volatility;
    target = last.close - 2 * volatility;
  }

  return {
    signal, bull, bear, rv, last,
    e9: e9[n-1],
    e21: e21[n-1],
    e50: e50[n-1],
    support, resistance,
    reasons, neutral,
    confidence, strength,
    stop, target
  };
}

// ======================================
// DISPLAY HELPERS
// ======================================

function renderList(id, items) {
  const el = $(id);
  if (!el) return;

  el.replaceChildren(...items.map(text => {
    const li = document.createElement("li");
    li.textContent = text;
    return li;
  }));
}

function formatPrice(value) {
  return value === null || !Number.isFinite(value)
    ? "—"
    : Number(value).toPrecision(7);
}

// ======================================
// ANALYSIS BUTTON
// ======================================

const analyzeButton = $("analyze");

if (analyzeButton) {
  analyzeButton.addEventListener("click", async () => {
    const errorEl = $("error");
    const resultEl = $("result");

    if (errorEl) errorEl.textContent = "";
    if (resultEl) resultEl.hidden = true;

    const file = $("csv") && $("csv").files[0];

    if (!file) {
      if (errorEl) {
        errorEl.textContent = "پہلے CSV فائل منتخب کریں۔";
      }
      return;
    }

    analyzeButton.disabled = true;

    try {
      const rawRows = parseCSV(await file.text());

      const timeframe = $("tf") ? $("tf").value : "1m";
      const selectedRows = aggregateCandles(rawRows, timeframe);

      if (selectedRows.length < 60) {
        throw new Error(
          `${timeframe} کے لیے صرف ${selectedRows.length} کینڈلز دستیاب ہیں۔ مزید ڈیٹا درکار ہے۔`
        );
      }

      const higherTimeframe = {
        "1m": "5m",
        "5m": "15m",
        "15m": "1h",
        "1h": "4h",
        "4h": "4h"
      }[timeframe] || "5m";

      const higherRows = aggregateCandles(
        rawRows,
        higherTimeframe
      );

      const a = analyze(selectedRows, higherRows);

      if ($("signal")) {
        $("signal").textContent = a.signal;
        $("signal").className =
          "signal " + a.signal.toLowerCase();
      }

      const values = {
        confidence: a.confidence + "%",
        strength: a.strength,
        price: formatPrice(a.last.close),
        rsi: a.rv.toFixed(1),
        ema9: formatPrice(a.e9),
        ema21: formatPrice(a.e21),
        ema50: formatPrice(a.e50),
        bull: a.bull,
        bear: a.bear,
        support: formatPrice(a.support),
        resistance: formatPrice(a.resistance),
        stop: formatPrice(a.stop),
        target: formatPrice(a.target)
      };

      for (const [id, value] of Object.entries(values)) {
        if ($(id)) $(id).textContent = value;
      }

      renderList("reasons", a.reasons);

      renderList("checks", [
        `منتخب ٹائم فریم: ${timeframe}`,
        `Higher Timeframe: ${higherTimeframe}`,
        `اصل کینڈلز: ${rawRows.length}`,
        `تجزیہ کینڈلز: ${selectedRows.length}`,
        ...a.neutral,
        "Confidence کامیابی کا حقیقی امکان نہیں۔"
      ]);

      if ($("explain")) {
        $("explain").textContent =
          `پلیٹ فارم: ${$("platform").value} • ` +
          `ٹائم فریم: ${timeframe} • ` +
          `Higher Timeframe: ${higherTimeframe}`;
      }

      if (resultEl) {
        resultEl.hidden = false;
        resultEl.scrollIntoView({
          behavior: "smooth",
          block: "start"
        });
      }

    } catch (error) {
      if (errorEl) {
        errorEl.textContent =
          error.message || "تجزیے میں مسئلہ پیش آیا۔";
      }
    } finally {
      analyzeButton.disabled = false;
    }
  });
}
