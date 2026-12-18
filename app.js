
"use strict";

const $ = id => document.getElementById(id);

function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 61)
    throw new Error("کم از کم 60 کینڈلز درکار ہیں۔");

  const headers = lines[0]
    .replace(/^\uFEFF/, "")
    .split(",")
    .map(x => x.trim().toLowerCase());

  const idx = {};
  headers.forEach((h, i) => idx[h] = i);

  for (const k of ["open", "high", "low", "close"]) {
    if (idx[k] === undefined)
      throw new Error(`CSV میں ${k} کالم موجود نہیں۔`);
  }

  const rows = lines.slice(1).filter(x => x.trim()).map(line => {
    const a = line.split(",");
    return {
      open: Number(a[idx.open]),
      high: Number(a[idx.high]),
      low: Number(a[idx.low]),
      close: Number(a[idx.close])
    };
  }).filter(r =>
    [r.open, r.high, r.low, r.close].every(Number.isFinite) &&
    r.open > 0 && r.high > 0 && r.low > 0 && r.close > 0 &&
    r.high >= Math.max(r.open, r.close, r.low) &&
    r.low <= Math.min(r.open, r.close, r.high)
  );

  if (rows.length < 60)
    throw new Error("60 سے کم درست OHLC کینڈلز ملیں۔");

  return rows;
}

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

function rsi(values, period = 14) {
  let gains = 0, losses = 0;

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
  return recent.reduce((a, b) => a + b, 0) / recent.length;
}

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

  // 1. EMA trend confirmation
  if (e9[n-1] > e21[n-1] && e21[n-1] > e50[n-1]) {
    bull += 2;
    br.push("EMA 9، 21، 50 مضبوط Bullish Trend دکھا رہے ہیں۔");
  } else if (e9[n-1] < e21[n-1] && e21[n-1] < e50[n-1]) {
    bear += 2;
    sr.push("EMA 9، 21، 50 مضبوط Bearish Trend دکھا رہے ہیں۔");
  } else {
    neutral.push("EMA ترتیب مکمل طور پر واضح نہیں۔");
  }

  // 2. Price position
  if (last.close > e21[n-1]) {
    bull++;
    br.push("قیمت EMA 21 سے اوپر ہے۔");
  } else if (last.close < e21[n-1]) {
    bear++;
    sr.push("قیمت EMA 21 سے نیچے ہے۔");
  }

  // 3. RSI momentum
  if (rv > 50 && rv < 70) {
    bull++;
    br.push(`RSI ${rv.toFixed(1)} مثبت مومینٹم دکھاتا ہے۔`);
  } else if (rv < 50 && rv > 30) {
    bear++;
    sr.push(`RSI ${rv.toFixed(1)} منفی مومینٹم دکھاتا ہے۔`);
  } else if (rv >= 70) {
    neutral.push("RSI Overbought زون میں ہے۔");
  } else if (rv <= 30) {
    neutral.push("RSI Oversold زون میں ہے۔");
  } else {
    neutral.push("RSI واضح سمت کی تصدیق نہیں کر رہا۔");
  }

  // 4. Recent market structure
  const recent = rows.slice(-21, -1);

  const prevHigh = Math.max(...recent.map(r => r.high));
  const prevLow = Math.min(...recent.map(r => r.low));

  // 5. Liquidity sweep
  if (last.low < prevLow && last.close > prevLow) {
    bull += 2;
    br.push("ممکنہ Bullish Liquidity Sweep ملا ہے۔");
  }

  if (last.high > prevHigh && last.close < prevHigh) {
    bear += 2;
    sr.push("ممکنہ Bearish Liquidity Sweep ملا ہے۔");
  }

  // 6. Breakout confirmation
  if (last.close > prevHigh) {
    bull++;
    br.push("قیمت نے گزشتہ 20 کینڈلز کی High توڑی ہے۔");
  }

  if (last.close < prevLow) {
    bear++;
    sr.push("قیمت نے گزشتہ 20 کینڈلز کی Low توڑی ہے۔");
  }

  // 7. Candle rejection
  const body = Math.abs(last.close - last.open);
  const upper = last.high - Math.max(last.open, last.close);
  const lower = Math.min(last.open, last.close) - last.low;

  if (
    last.close > last.open &&
    lower > body * 1.5 &&
    lower > volatility * 0.25
  ) {
    bull++;
    br.push("Bullish Candle Rejection موجود ہے۔");
  }

  if (
    last.close < last.open &&
    upper > body * 1.5 &&
    upper > volatility * 0.25
  ) {
    bear++;
    sr.push("Bearish Candle Rejection موجود ہے۔");
  }

  // 8. Engulfing confirmation
  if (
    last.close > last.open &&
    prev.close < prev.open &&
    last.open <= prev.close &&
    last.close >= prev.open
  ) {
    bull++;
    br.push("Bullish Engulfing Candle ملی ہے۔");
  }

  if (
    last.close < last.open &&
    prev.close > prev.open &&
    last.open >= prev.close &&
    last.close <= prev.open
  ) {
    bear++;
    sr.push("Bearish Engulfing Candle ملی ہے۔");
  }

  // Support and Resistance
  const swing = rows.slice(-50);

  const support = Math.min(...swing.map(r => r.low));
  const resistance = Math.max(...swing.map(r => r.high));

  // Technical confidence, NOT win probability
  const maxScore = 9;
  const directionScore = Math.max(bull, bear);

  const confidence = Math.min(
    95,
    Math.round(directionScore / maxScore * 100)
  );

  let signal = "WAIT";
  let reasons = ["تصدیق مکمل نہیں؛ بہتر موقع کا انتظار کریں۔"];

  // Signal filter
  if (
    bull >= 5 &&
    bull >= bear + 2 &&
    confidence >= 55
  ) {
    signal = "BUY";
    reasons = br;
  } else if (
    bear >= 5 &&
    bear >= bull + 2 &&
    confidence >= 55
  ) {
    signal = "SELL";
    reasons = sr;
  }

  let strength = "Low";

  if (confidence >= 75) strength = "High";
  else if (confidence >= 55) strength = "Medium";

  if (signal === "WAIT") {
    neutral.push("مضبوط BUY یا SELL سگنل موجود نہیں۔");
  }

  // Risk calculation
  let stop = null;
  let target = null;

  if (signal === "BUY") {
    stop = last.close - 1.5 * volatility;
    target = last.close + 2 * volatility;
  }

  if (signal === "SELL") {
    stop = last.close + 1.5 * volatility;
    target = last.close - 2 * volatility;
  }

  return {
    signal,
    bull,
    bear,
    rv,
    last,
    e9: e9[n-1],
    e21: e21[n-1],
    e50: e50[n-1],
    support,
    resistance,
    reasons,
    neutral,
    confidence,
    strength,
    stop,
    target
  };
}

// MAIN ANALYSIS BUTTON
$("analyze").addEventListener("click", async () => {
  $("error").textContent = "";
  $("result").hidden = true;

  const file = $("csv").files[0];

  if (!file) {
    $("error").textContent =
      "براہ کرم پہلے CSV فائل منتخب کریں۔";
    return;
  }

  try {
    const rows = parseCSV(await file.text());
    const a = analyze(rows);

    const fmt = x =>
      x === null ? "—" : Number(x).toPrecision(7);

    $("signal").textContent = a.signal;
    $("signal").className =
      "signal " + a.signal.toLowerCase();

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
      "V3 Technical Score حقیقی کامیابی یا جیت کا امکان نہیں۔";

    $("result").hidden = false;

    $("result").scrollIntoView({
      behavior: "smooth",
      block: "start"
    });

  } catch (e) {
    $("error").textContent =
      e.message || "تجزیے میں مسئلہ پیش آیا۔";
  }
});
