"use strict";

// HASNAIN AI TRADING PRO V10
// Multi-timeframe consensus edition. No win-rate guarantee.
// Educational technical analysis only. Confidence is a technical score,
// not the probability of a profitable trade.

const $ = id => document.getElementById(id);

// ---------------- CSV HELPERS ----------------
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
  return out.map(x => x.replace(/^\uFEFF/, "").replace(/^['"]|['"]$/g, "").trim());
}

function parseDateValue(value, timeValue = "") {
  const s = `${String(value || "").trim()} ${String(timeValue || "").trim()}`.trim();
  let m = s.match(/^(\d{4})(\d{2})(\d{2})\s+(\d{2})(\d{2})(\d{2})$/);
  if (!m) m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (m) {
    return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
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

  if (lines.length < 61) throw new Error("کم از کم 60 کینڈلز درکار ہیں۔");

  const delimiter = lines[0].includes(";") ? ";" : lines[0].includes("\t") ? "\t" : ",";
  const first = splitCSVLine(lines[0], delimiter);
  const norm = x => String(x).toLowerCase().replace(/[^a-z]/g, "");
  const headers = first.map(norm);
  const aliases = {
    date: ["date", "datetime", "timestamp", "time"],
    time: ["time"], open: ["open", "o"], high: ["high", "h"],
    low: ["low", "l"], close: ["close", "c"]
  };
  const idx = {};
  for (const key of Object.keys(aliases)) idx[key] = headers.findIndex(x => aliases[key].includes(x));

  const hasHeader = idx.open >= 0 && idx.high >= 0 && idx.low >= 0 && idx.close >= 0;
  let start = hasHeader ? 1 : 0;
  let dateIndex = idx.date;
  let timeIndex = -1;

  if (hasHeader) {
    // When both Date and Time headers exist, use them as separate fields.
    const dateHeaderIndex = headers.indexOf("date");
    const timeHeaderIndex = headers.indexOf("time");
    if (dateHeaderIndex >= 0 && timeHeaderIndex >= 0 && dateHeaderIndex !== timeHeaderIndex) {
      dateIndex = dateHeaderIndex;
      timeIndex = timeHeaderIndex;
    }
  } else {
    if (first.length === 6) {
      // Dukascopy ASCII: YYYYMMDD HHMMSS;Open;High;Low;Close;Volume
      dateIndex = 0; idx.open = 1; idx.high = 2; idx.low = 3; idx.close = 4;
    } else if (first.length === 7) {
      // Separate Date and Time columns, followed by OHLC and optional volume.
      dateIndex = 0; timeIndex = 1; idx.open = 2; idx.high = 3; idx.low = 4; idx.close = 5;
    } else if (first.length === 5) {
      dateIndex = -1; idx.open = 0; idx.high = 1; idx.low = 2; idx.close = 3;
    } else {
      throw new Error("CSV کا فارمیٹ پہچانا نہیں جا سکا۔");
    }
  }

  const parsedRows = [];
  for (let i = start; i < lines.length; i++) {
    const a = splitCSVLine(lines[i], delimiter);
    const timestamp = dateIndex >= 0 ? parseDateValue(a[dateIndex], timeIndex >= 0 ? a[timeIndex] : "") : null;
    const open = Number(a[idx.open]);
    const high = Number(a[idx.high]);
    const low = Number(a[idx.low]);
    const close = Number(a[idx.close]);

    if (![open, high, low, close].every(Number.isFinite)) continue;
    if (open <= 0 || high <= 0 || low <= 0 || close <= 0) continue;
    if (high < Math.max(open, close, low) || low > Math.min(open, close, high)) continue;
    parsedRows.push({ timestamp, open, high, low, close });
  }

  if (parsedRows.length < 60) throw new Error(`صرف ${parsedRows.length} درست OHLC کینڈلز ملیں۔`);

  const allHaveTime = parsedRows.every(r => Number.isFinite(r.timestamp));
  let duplicateCount = 0;
  let gapCount = 0;
  let rows = parsedRows;

  if (allHaveTime) {
    rows = parsedRows.slice().sort((a, b) => a.timestamp - b.timestamp);
    // Merge duplicate timestamps into one candle: first open, highest high,
    // lowest low, and last close. This avoids double-counting a minute.
    const merged = [];
    for (const r of rows) {
      const last = merged[merged.length - 1];
      if (last && last.timestamp === r.timestamp) {
        duplicateCount++;
        last.high = Math.max(last.high, r.high);
        last.low = Math.min(last.low, r.low);
        last.close = r.close;
      } else {
        merged.push({ ...r });
      }
    }
    rows = merged;
    for (let i = 1; i < rows.length; i++) {
      if (rows[i].timestamp - rows[i - 1].timestamp > 60000) gapCount++;
    }
  }

  if (rows.length < 60) throw new Error("Duplicate کینڈلز صاف کرنے کے بعد 60 سے کم کینڈلز باقی ہیں۔");
  rows.stats = {
    sourceRows: parsedRows.length,
    candles: rows.length,
    duplicatesRemoved: duplicateCount,
    gapsOverOneMinute: gapCount,
    hasTimestamps: allHaveTime
  };
  return rows;
}

// ---------------- CANDLE / INDICATOR HELPERS ----------------
function aggregateCandles(rows, timeframe) {
  const minutes = { "1m": 1, "5m": 5, "15m": 15, "1h": 60, "4h": 240 }[timeframe] || 1;
  if (minutes === 1) return rows;
  if (!rows.every(r => Number.isFinite(r.timestamp))) return rows;

  const bucketMs = minutes * 60000;
  const groups = new Map();
  for (const r of rows) {
    const bucket = Math.floor(r.timestamp / bucketMs) * bucketMs;
    if (!groups.has(bucket)) {
      groups.set(bucket, { timestamp: bucket, open: r.open, high: r.high, low: r.low, close: r.close, count: 1 });
    } else {
      const g = groups.get(bucket);
      g.high = Math.max(g.high, r.high);
      g.low = Math.min(g.low, r.low);
      g.close = r.close;
      g.count++;
    }
  }
  return Array.from(groups.values()).sort((a, b) => a.timestamp - b.timestamp);
}

function ema(values, period) {
  if (!values.length) return [];
  const k = 2 / (period + 1);
  const out = [values[0]];
  for (let i = 1; i < values.length; i++) out.push(values[i] * k + out[i - 1] * (1 - k));
  return out;
}

function rsi(values, period = 14) {
  if (values.length <= period) return 50;
  let gains = 0, losses = 0;
  for (let i = 1; i <= period; i++) {
    const change = values[i] - values[i - 1];
    gains += Math.max(change, 0);
    losses += Math.max(-change, 0);
  }
  let avgGain = gains / period, avgLoss = losses / period;
  for (let i = period + 1; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(change, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-change, 0)) / period;
  }
  if (avgGain === 0 && avgLoss === 0) return 50;
  if (avgLoss === 0) return 100;
  if (avgGain === 0) return 0;
  return 100 - 100 / (1 + avgGain / avgLoss);
}

function atr(rows, period = 14) {
  if (rows.length < 2) return 0;
  const ranges = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i], previous = rows[i - 1].close;
    ranges.push(Math.max(r.high - r.low, Math.abs(r.high - previous), Math.abs(r.low - previous)));
  }
  const recent = ranges.slice(-period);
  return recent.reduce((a, b) => a + b, 0) / Math.max(1, recent.length);
}

function getTrend(rows) {
  if (rows.length < 50) return "نامکمل";
  const closes = rows.map(r => r.close), n = closes.length;
  const e9 = ema(closes, 9)[n - 1], e21 = ema(closes, 21)[n - 1], e50 = ema(closes, 50)[n - 1];
  if (e9 > e21 && e21 > e50) return "Bullish";
  if (e9 < e21 && e21 < e50) return "Bearish";
  return "Mixed";
}

// ---------------- V4 ANALYSIS ENGINE ----------------
function analyze(rows, higherRows = []) {
  if (rows.length < 60) throw new Error("کم از کم 60 کینڈلز ضروری ہیں۔");
  const closes = rows.map(r => r.close), n = rows.length;
  const last = rows[n - 1], prev = rows[n - 2];
  const e9 = ema(closes, 9), e21 = ema(closes, 21), e50 = ema(closes, 50);
  const rv = rsi(closes), volatility = atr(rows);
  let bull = 0, bear = 0;
  const br = [], sr = [], neutral = [];

  // Trend alignment and price location
  if (e9[n - 1] > e21[n - 1] && e21[n - 1] > e50[n - 1]) {
    bull += 2; br.push("EMA 9، 21 اور 50 مثبت ترتیب میں ہیں۔");
  } else if (e9[n - 1] < e21[n - 1] && e21[n - 1] < e50[n - 1]) {
    bear += 2; sr.push("EMA 9، 21 اور 50 منفی ترتیب میں ہیں۔");
  } else neutral.push("EMA ترتیب ملی جلی ہے۔");

  if (last.close > e21[n - 1]) { bull++; br.push("قیمت EMA21 سے اوپر ہے۔"); }
  else if (last.close < e21[n - 1]) { bear++; sr.push("قیمت EMA21 سے نیچے ہے۔"); }

  // RSI momentum: avoid treating overbought/oversold as automatic entry.
  if (rv >= 55 && rv < 70) { bull++; br.push("RSI مثبت مومینٹم دکھا رہا ہے۔"); }
  else if (rv <= 45 && rv > 30) { bear++; sr.push("RSI منفی مومینٹم دکھا رہا ہے۔"); }
  else if (rv >= 70 || rv <= 30) neutral.push("RSI انتہائی زون میں ہے؛ احتیاط ضروری ہے۔");
  else neutral.push("RSI درمیانی زون میں ہے۔");

  // Recent structure, sweep and breakout
  const recent = rows.slice(-21, -1);
  const prevHigh = Math.max(...recent.map(r => r.high));
  const prevLow = Math.min(...recent.map(r => r.low));
  const bullishSweep = last.low < prevLow && last.close > prevLow;
  const bearishSweep = last.high > prevHigh && last.close < prevHigh;
  if (bullishSweep) { bull += 2; br.push("Bullish liquidity sweep ملا۔"); }
  if (bearishSweep) { bear += 2; sr.push("Bearish liquidity sweep ملا۔"); }
  if (last.close > prevHigh) { bull += 2; br.push("قیمت نے حالیہ ساخت کے اوپر بریک آؤٹ کیا۔"); }
  if (last.close < prevLow) { bear += 2; sr.push("قیمت نے حالیہ ساخت کے نیچے بریک آؤٹ کیا۔"); }

  // Candle rejection and engulfing
  const body = Math.abs(last.close - last.open);
  const upper = last.high - Math.max(last.open, last.close);
  const lower = Math.min(last.open, last.close) - last.low;
  if (last.close > last.open && lower > Math.max(body * 1.5, volatility * 0.2)) {
    bull++; br.push("Bullish rejection candle ملا۔");
  }
  if (last.close < last.open && upper > Math.max(body * 1.5, volatility * 0.2)) {
    bear++; sr.push("Bearish rejection candle ملا۔");
  }
  if (last.close > last.open && prev.close < prev.open && last.open <= prev.close && last.close >= prev.open) {
    bull++; br.push("Bullish engulfing candle ملا۔");
  }
  if (last.close < last.open && prev.close > prev.open && last.open >= prev.close && last.close <= prev.open) {
    bear++; sr.push("Bearish engulfing candle ملا۔");
  }

  // Higher timeframe is derived from the same uploaded file, not independent data.
  let higherTrend = "نامکمل";
  if (higherRows.length >= 50) {
    higherTrend = getTrend(higherRows);
    if (higherTrend === "Bullish") { bull++; br.push("اسی CSV سے بننے والا Higher Timeframe مثبت ہے۔"); }
    else if (higherTrend === "Bearish") { bear++; sr.push("اسی CSV سے بننے والا Higher Timeframe منفی ہے۔"); }
    else neutral.push("Higher Timeframe کی سمت واضح نہیں۔");
  } else neutral.push("Higher Timeframe کے لیے کافی کینڈلز نہیں۔");

  const swing = rows.slice(-50);
  const support = Math.min(...swing.map(r => r.low));
  const resistance = Math.max(...swing.map(r => r.high));
  const lead = Math.max(bull, bear);
  const total = bull + bear;
  // A bounded technical-strength score, not a win probability.
  const confidence = total === 0 ? 0 : Math.min(100, Math.round((lead / 10) * 100));

  let signal = "WAIT", reasons = [];
  if (bull >= 6 && bull >= bear + 2 && confidence >= 60 && !bearishSweep) {
    signal = "BUY"; reasons = br.slice();
  } else if (bear >= 6 && bear >= bull + 2 && confidence >= 60 && !bullishSweep) {
    signal = "SELL"; reasons = sr.slice();
  }

  let strength = "Low";
  if (confidence >= 80) strength = "High";
  else if (confidence >= 60) strength = "Medium";
  if (signal === "WAIT") {
    reasons.push("BUY یا SELL کے لیے تمام شرائط پوری نہیں ہوئیں؛ انتظار بہتر ہے۔");
    neutral.push(`Bull اسکور: ${bull} | Bear اسکور: ${bear}`);
  }

  let stop = null, target = null;
  if (signal === "BUY" && volatility > 0) { stop = last.close - 1.5 * volatility; target = last.close + 2 * volatility; }
  if (signal === "SELL" && volatility > 0) { stop = last.close + 1.5 * volatility; target = last.close - 2 * volatility; }

  return { signal, bull, bear, rv, last, e9: e9[n - 1], e21: e21[n - 1], e50: e50[n - 1],
    support, resistance, reasons, neutral, confidence, strength, stop, target, higherTrend };
}

// ---------------- SIMPLE WALK-FORWARD BACKTEST ----------------
// Tests each signal using only candles available at that point, then checks
// the next candle's direction. It is a rough historical check, not a strategy guarantee.
function backtest(rows, sampleSize = 300) {
  if (rows.length < 62) return { tested: 0, wins: 0, rate: null };
  const start = Math.max(60, rows.length - sampleSize - 1);
  let tested = 0, wins = 0;
  for (let i = start; i < rows.length - 1; i++) {
    const window = rows.slice(Math.max(0, i - 119), i + 1);
    if (window.length < 60) continue;
    const result = analyze(window, []);
    if (result.signal === "WAIT") continue;
    const nextClose = rows[i + 1].close;
    const won = result.signal === "BUY" ? nextClose > rows[i].close : nextClose < rows[i].close;
    tested++;
    if (won) wins++;
  }
  return { tested, wins, rate: tested ? Math.round(wins / tested * 100) : null };
}

// ---------------- DISPLAY HELPERS ----------------
function renderList(id, items) {
  const el = $(id);
  if (!el) return;
  el.replaceChildren(...items.map(item => {
    const li = document.createElement("li");
    li.textContent = item;
    return li;
  }));
}

function formatPrice(value) {
  return value === null || !Number.isFinite(value) ? "—" : Number(value).toPrecision(7);
}

// ---------------- ANALYSIS BUTTON ----------------
const analyzeButton = $("analyze");
if (analyzeButton) {
  analyzeButton.addEventListener("click", async () => {
    const errorEl = $("error"), resultEl = $("result");
    if (errorEl) errorEl.textContent = "";
    if (resultEl) resultEl.hidden = true;
    const fileInput = $("csv"), file = fileInput && fileInput.files[0];
    if (!file) {
      if (errorEl) errorEl.textContent = "پہلے CSV فائل منتخب کریں۔";
      return;
    }
    analyzeButton.disabled = true;
    try {
      const rawRows = parseCSV(await file.text());
      const timeframe = $("tf") ? $("tf").value : "1m";
      const selectedRows = aggregateCandles(rawRows, timeframe);
      if (selectedRows.length < 60) {
        throw new Error(`${timeframe} کے لیے صرف ${selectedRows.length} کینڈلز دستیاب ہیں؛ مزید ڈیٹا درکار ہے۔`);
      }
      const higherTimeframe = { "1m": "5m", "5m": "15m", "15m": "1h", "1h": "4h", "4h": "4h" }[timeframe] || "5m";
      const higherRows = aggregateCandles(rawRows, higherTimeframe);
      const a = analyze(selectedRows, higherRows);

      // V10: independently calculate 1m, 5m and 15m signals from
      // the same uploaded historical series. These are related timeframes,
      // not independent market feeds.
      const mtfRows = {
        "1m": aggregateCandles(rawRows, "1m"),
        "5m": aggregateCandles(rawRows, "5m"),
        "15m": aggregateCandles(rawRows, "15m")
      };
      const mtfSignals = {};
      for (const tf of ["1m", "5m", "15m"]) {
        mtfSignals[tf] = mtfRows[tf].length >= 60
          ? analyze(mtfRows[tf], []).signal
          : "نامکمل";
      }
      const allAgree = ["1m", "5m", "15m"].every(tf => mtfSignals[tf] === a.signal)
        && a.signal !== "WAIT";
      const originalSignal = a.signal;
      if (!allAgree) {
        a.signal = "WAIT";
        a.stop = null;
        a.target = null;
        a.reasons = ["1m، 5m اور 15m تینوں کی ایک جیسی تصدیق نہیں ملی؛ محفوظ نتیجہ WAIT ہے."];
        a.neutral.push(`Multi-Timeframe: 1m ${mtfSignals["1m"]} | 5m ${mtfSignals["5m"]} | 15m ${mtfSignals["15m"]}`);
      } else {
        a.reasons.push("1m، 5m اور 15m تینوں ٹائم فریم ایک ہی سمت کی تصدیق کر رہے ہیں۔");
      }
      const bt = backtest(selectedRows);

      if ($("signal")) {
        $("signal").textContent = a.signal;
        $("signal").className = "signal " + a.signal.toLowerCase();
      }
      const values = {
        confidence: a.confidence + "%", strength: a.strength, price: formatPrice(a.last.close),
        rsi: a.rv.toFixed(1), ema9: formatPrice(a.e9), ema21: formatPrice(a.e21), ema50: formatPrice(a.e50),
        bull: a.bull, bear: a.bear, support: formatPrice(a.support), resistance: formatPrice(a.resistance),
        stop: formatPrice(a.stop), target: formatPrice(a.target)
      };
      for (const [id, value] of Object.entries(values)) if ($(id)) $(id).textContent = value;
      renderList("reasons", a.reasons);
      const stats = rawRows.stats || {};
      const backtestText = bt.tested
        ? `Backtest: ${bt.tested} سگنلز | درست سمت: ${bt.wins} | شرح: ${bt.rate}% (اگلی کینڈل)`
        : "Backtest: اس ڈیٹا میں قابلِ جانچ BUY/SELL سگنلز نہیں ملے۔";
      renderList("checks", [
        `منتخب ٹائم فریم: ${timeframe}`,
        `Higher Timeframe: ${higherTimeframe} (${a.higherTrend})`,
        `V10 Multi-Timeframe: 1m ${mtfSignals["1m"]} | 5m ${mtfSignals["5m"]} | 15m ${mtfSignals["15m"]}`,
        `اصل منتخب ٹائم فریم سگنل: ${originalSignal}`,
        `تینوں ٹائم فریم متفق: ${allAgree ? "ہاں" : "نہیں"}`,
        `اصل درست کینڈلز: ${stats.sourceRows || rawRows.length}`,
        `Duplicate صاف کیے: ${stats.duplicatesRemoved || 0}`,
        `ایک منٹ سے بڑے وقفے: ${stats.gapsOverOneMinute || 0}`,
        `تجزیہ کینڈلز: ${selectedRows.length}`,
        backtestText,
        ...a.neutral,
        "Confidence تکنیکی اسکور ہے، منافع یا جیت کا امکان نہیں؛ 95% درستگی کی ضمانت نہیں۔",
        "Backtest اگلی کینڈل کی سمت دیکھتا ہے؛ یہ بروکر کی expiry، spread یا execution شامل نہیں کرتا۔"
      ]);
      if ($("explain")) {
        const platform = $("platform") ? $("platform").value : "—";
        $("explain").textContent = `پلیٹ فارم: ${platform} • ٹائم فریم: ${timeframe} • Higher Timeframe: ${higherTimeframe}`;
      }
      if (resultEl) {
        resultEl.hidden = false;
        resultEl.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    } catch (error) {
      if (errorEl) errorEl.textContent = error.message || "تجزیے میں مسئلہ پیش آیا۔";
    } finally {
      analyzeButton.disabled = false;
    }
  });
}
