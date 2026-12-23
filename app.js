
"use strict";

const $ = id => document.getElementById(id);

// =====================================
// CSV PARSER - DUKASCOPY + NORMAL CSV
// =====================================

function parseCSV(text) {
  const lines = text
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/)
    .filter(x => x.trim());

  if (lines.length < 61) {
    throw new Error("کم از کم 60 کینڈلز درکار ہیں۔");
  }

  const first = lines[0].trim();

  // Detect separator
  const delimiter = first.includes(";")
    ? ";"
    : first.includes("\t")
      ? "\t"
      : ",";

  const split = line =>
    line.split(delimiter).map(x =>
      x.trim().replace(/^["']|["']$/g, "")
    );

  const firstRow = split(first);

  const normalize = x =>
    x.toLowerCase().replace(/[^a-z]/g, "");

  const names = firstRow.map(normalize);

  const aliases = {
    open: ["open", "o"],
    high: ["high", "h"],
    low: ["low", "l"],
    close: ["close", "c"]
  };

  const idx = {};

  for (const key of Object.keys(aliases)) {
    idx[key] = names.findIndex(x =>
      aliases[key].includes(x)
    );
  }

  const hasHeader =
    Object.values(idx).every(x => x >= 0);

  let start = hasHeader ? 1 : 0;

  // Dukascopy format:
  // DateTime;Open;High;Low;Close;Volume

  if (!hasHeader) {
    if (firstRow.length === 6) {
      idx.open = 1;
      idx.high = 2;
      idx.low = 3;
      idx.close = 4;
    } else if (firstRow.length === 7) {
      idx.open = 2;
      idx.high = 3;
      idx.low = 4;
      idx.close = 5;
    } else if (firstRow.length === 5) {
      idx.open = 0;
      idx.high = 1;
      idx.low = 2;
      idx.close = 3;
    } else {
      throw new Error("CSV کا کالم فارمیٹ درست نہیں۔");
    }
  }

  const rows = [];

  for (let i = start; i < lines.length; i++) {
    const a = split(lines[i]);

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
      high >= Math.max(open, high === low ? close : close, low) &&
      low <= Math.min(open, close, high)
    ) {
      rows.push({ open, high, low, close });
    }
  }

  if (rows.length < 60) {
    throw new Error(
      `صرف ${rows.length} درست کینڈلز ملیں۔`
    );
  }

  return rows;
}

// =====================================
// EMA
// =====================================

function ema(values, period) {
  const k = 2 / (period + 1);
  const out = [];
  let v = values[0];

  values.forEach((x, i) => {
    v = i === 0 ? x : x * k + v * (1 - k);
    out.push(v);
  });

  return out;
}

// =====================================
// RSI
// =====================================

function rsi(values, period = 14) {
  if (values.length <= period) return 50;

  let gains = 0;
  let losses = 0;

  for (let i = 1; i <= period; i++) {
    const d = values[i] - values[i - 1];
    gains += Math.max(d, 0);
    losses += Math.max(-d, 0);
  }

  let ag = gains / period;
  let al = losses / period;

  for (let i = period + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];

    ag = (ag * (period - 1) + Math.max(d, 0)) / period;
    al = (al * (period - 1) + Math.max(-d, 0)) / period;
  }

  if (al === 0 && ag === 0) return 50;
  if (al === 0) return 100;
  if (ag === 0) return 0;

  return 100 - 100 / (1 + ag / al);
}

// =====================================
// ATR
// =====================================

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

  return recent.reduce((a, b) => a + b, 0) /
    Math.max(1, recent.length);
}

// =====================================
// MARKET ANALYSIS
// =====================================

function analyze(rows) {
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
    br.push("EMA 9، 21، 50 مثبت ٹرینڈ دکھا رہے ہیں۔");
  } else if (e9[n-1] < e21[n-1] && e21[n-1] < e50[n-1]) {
    bear += 2;
    sr.push("EMA 9، 21، 50 منفی ٹرینڈ دکھا رہے ہیں۔");
  } else {
    neutral.push("EMA ترتیب واضح نہیں ہے۔");
  }

  // PRICE POSITION

  if (last.close > e21[n-1]) {
    bull++;
    br.push("قیمت EMA21 سے اوپر ہے۔");
  } else if (last.close < e21[n-1]) {
    bear++;
    sr.push("قیمت EMA21 سے نیچے ہے۔");
  }

  // RSI

  if (rv > 50 && rv < 70) {
    bull++;
    br.push(`RSI ${rv.toFixed(1)} مثبت مومینٹم دکھا رہا ہے۔`);
  } else if (rv < 50 && rv > 30) {
    bear++;
    sr.push(`RSI ${rv.toFixed(1)} منفی مومینٹم دکھا رہا ہے۔`);
  } else {
    neutral.push(`RSI ${rv.toFixed(1)} ہے۔`);
  }

  // MARKET STRUCTURE

  const recent = rows.slice(-21, -1);

  const prevHigh = Math.max(...recent.map(r => r.high));
  const prevLow = Math.min(...recent.map(r => r.low));

  // LIQUIDITY SWEEP

  if (last.low < prevLow && last.close > prevLow) {
    bull += 2;
    br.push("Bullish Liquidity Sweep ملا ہے۔");
  }

  if (last.high > prevHigh && last.close < prevHigh) {
    bear += 2;
    sr.push("Bearish Liquidity Sweep ملا ہے۔");
  }

  // BREAKOUT

  if (last.close > prevHigh) {
    bull++;
    br.push("قیمت نے حالیہ 20 کینڈلز کی High توڑی ہے۔");
  }

  if (last.close < prevLow) {
    bear++;
    sr.push("قیمت نے حالیہ 20 کینڈلز کی Low توڑی ہے۔");
  }

  // CANDLE REJECTION

  const body = Math.abs(last.close - last.open);
  const upper = last.high - Math.max(last.open, last.close);
  const lower = Math.min(last.open, last.close) - last.low;

  if (
    last.close > last.open &&
    lower > body * 1.5 &&
    lower > volatility * 0.25
  ) {
    bull++;
    br.push("Bullish Candle Rejection ملا ہے۔");
  }

  if (
    last.close < last.open &&
    upper > body * 1.5 &&
    upper > volatility * 0.25
  ) {
    bear++;
    sr.push("Bearish Candle Rejection ملا ہے۔");
  }

  // ENGULFING

  if (
    last.close > last.open &&
    prev.close < prev.open &&
    last.open <= prev.close &&
    last.close >= prev.open
  ) {
    bull++;
    br.push("Bullish Engulfing ملا ہے۔");
  }

  if (
    last.close < last.open &&
    prev.close > prev.open &&
    last.open >= prev.close &&
    last.close <= prev.open
  ) {
    bear++;
    sr.push("Bearish Engulfing ملا ہے۔");
  }

  // SUPPORT / RESISTANCE

  const swing = rows.slice(-50);

  const support = Math.min(...swing.map(r => r.low));
  const resistance = Math.max(...swing.map(r => r.high));

  // CONFIDENCE

  const maxScore = 9;
  const confidence = Math.min(
    100,
    Math.round(Math.max(bull, bear) / maxScore * 100)
  );

  // SIGNAL FILTER

  let signal = "WAIT";
  let reasons = [];

  if (bull >= 5 && bull >= bear + 2 && confidence >= 55) {
    signal = "BUY";
    reasons = br;
  } else if (bear >= 5 && bear >= bull + 2 && confidence >= 55) {
    signal = "SELL";
    reasons = sr;
  }

  let strength = "Low";

  if (confidence >= 75) strength = "High";
  else if (confidence >= 55) strength = "Medium";

  if (signal === "WAIT") {
    reasons.push("BUY یا SELL کے لیے مطلوبہ تصدیق مکمل نہیں ہوئی۔");
    neutral.push(`Bull Score: ${bull} | Bear Score: ${bear}`);
    neutral.push("مزید واضح مارکیٹ سمت کا انتظار کریں۔");
  }

  // RISK ESTIMATES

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

// =====================================
// ANALYSIS BUTTON
// =====================================

const analyzeButton = $("analyze");

if (analyzeButton) {
  analyzeButton.addEventListener("click", async () => {

    $("error").textContent = "";
    $("result").hidden = true;

    const file = $("csv").files[0];

    if (!file) {
      $("error").textContent = "براہ کرم پہلے CSV فائل منتخب کریں۔";
      return;
    }

    analyzeButton.disabled = true;

    try {
      const text = await file.text();
      const rows = parseCSV(text);
      const a = analyze(rows);

      const fmt = x =>
        x === null || !Number.isFinite(x)
          ? "—"
          : Number(x).toPrecision(7);

      $("signal").textContent = a.signal;
      $("signal").className = "signal " + a.signal.toLowerCase();

      $("confidence").textContent = a.confidence + "%";
      $("strength").textContent = a.strength;

      $("price").textContent = fmt(a.last.close);
      $("rsi").textContent = a.rv.toFixed(1);

      $("ema9").textContent = fmt(a.e9);
      $("ema21").textContent = fmt(a.e21);
      $("ema50").textContent = fmt(a.e50);

      $("bull").textContent = a.bull;
      $("bear").textContent = a.bear;

      $("support").textContent = fmt(a.support);
      $("resistance").textContent = fmt(a.resistance);

      $("stop").textContent = fmt(a.stop);
      $("target").textContent = fmt(a.target);

      $("reasons").replaceChildren(
        ...a.reasons.map(t => {
          const li = document.createElement("li");
          li.textContent = t;
          return li;
        })
      );

      $("checks").replaceChildren(
        ...a.neutral.map(t => {
          const li = document.createElement("li");
          li.textContent = t;
          return li;
        })
      );

      $("explain").textContent =
        `پلیٹ فارم: ${$("platform").value} • ` +
        `ٹائم فریم: ${$("tf").value} • ` +
        "Confidence صرف تکنیکی اسکور ہے، کامیابی کا حقیقی امکان نہیں۔";

      $("result").hidden = false;

      $("result").scrollIntoView({
        behavior: "smooth",
        block: "start"
      });

    } catch (e) {
      $("error").textContent =
        e.message || "تجزیے میں مسئلہ پیش آیا۔";

    } finally {
      analyzeButton.disabled = false;
    }
  });
}
