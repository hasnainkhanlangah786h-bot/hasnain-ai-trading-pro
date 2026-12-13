alert("JavaScript Loaded");
const $ = id => document.getElementById(id);

function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 61) throw new Error("کم از کم 60 کینڈلز درکار ہیں۔");

  const headers = lines[0].replace(/^\uFEFF/, "").split(",").map(x => x.trim().toLowerCase());
  const idx = {};
  headers.forEach((h, i) => idx[h] = i);

  for (const k of ["open", "high", "low", "close"]) {
    if (idx[k] === undefined) throw new Error(`CSV میں ${k} کالم موجود نہیں۔`);
  }

  const rows = lines.slice(1).map(line => {
    const a = line.split(",");
    return {
      open: Number(a[idx.open]),
      high: Number(a[idx.high]),
      low: Number(a[idx.low]),
      close: Number(a[idx.close])
    };
  }).filter(r =>
    [r.open, r.high, r.low, r.close].every(Number.isFinite) &&
    r.high >= Math.max(r.open, r.close) &&
    r.low <= Math.min(r.open, r.close)
  );

  if (rows.length < 60) throw new Error("60 سے کم درست OHLC rows ملیں۔");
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

function avgRange(rows, count = 14) {
  const a = rows.slice(-count);
  return a.reduce((s, r) => s + (r.high - r.low), 0) / a.length;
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

  const recent = rows.slice(-21, -1);
  const prevHigh = Math.max(...recent.map(r => r.high));
  const prevLow = Math.min(...recent.map(r => r.low));

  const range = avgRange(rows);
  const body = Math.abs(last.close - last.open);
  const upper = last.high - Math.max(last.open, last.close);
  const lower = Math.min(last.open, last.close) - last.low;

  let bull = 0, bear = 0;
  const br = [], sr = [], neutral = [];

  if (e9[n-1] > e21[n-1] && e21[n-1] > e50[n-1]) {
    bull += 2;
    br.push("EMA 9، 21، 50 اوپر کے رجحان کی تائید کرتے ہیں۔");
  } else if (e9[n-1] < e21[n-1] && e21[n-1] < e50[n-1]) {
    bear += 2;
    sr.push("EMA 9، 21، 50 نیچے کے رجحان کی تائید کرتے ہیں۔");
  } else {
    neutral.push("EMA ترتیب واضح ٹرینڈ نہیں دکھا رہی۔");
  }

  if (last.close > e21[n-1]) {
    bull++;
    br.push("آخری قیمت EMA21 سے اوپر ہے۔");
  } else if (last.close < e21[n-1]) {
    bear++;
    sr.push("آخری قیمت EMA21 سے نیچے ہے۔");
  }

  if (rv > 50 && rv < 70) {
    bull++;
    br.push(`RSI ${rv.toFixed(1)} مثبت مومینٹم دکھاتا ہے۔`);
  } else if (rv < 50 && rv > 30) {
    bear++;
    sr.push(`RSI ${rv.toFixed(1)} منفی مومینٹم دکھاتا ہے۔`);
  } else if (rv >= 70) {
    neutral.push("RSI ممکنہ Overbought حالت دکھاتا ہے۔");
  } else if (rv <= 30) {
    neutral.push("RSI ممکنہ Oversold حالت دکھاتا ہے۔");
  }

  if (last.low < prevLow && last.close > prevLow) {
    bull += 2;
    br.push("ممکنہ Bullish Liquidity Sweep۔");
  }

  if (last.high > prevHigh && last.close < prevHigh) {
    bear += 2;
    sr.push("ممکنہ Bearish Liquidity Sweep۔");
  }

  if (last.close > prevHigh) {
    bull++;
    br.push("قیمت نے حالیہ 20 کینڈلز کی High کے اوپر Close کیا۔");
  }

  if (last.close < prevLow) {
    bear++;
    sr.push("قیمت نے حالیہ 20 کینڈلز کی Low کے نیچے Close کیا۔");
  }

  if (last.close > last.open && lower > body * 1.5 && lower > range * 0.25) {
    bull++;
    br.push("لمبی نچلی Wick ممکنہ Buying Rejection دکھاتی ہے۔");
  }

  if (last.close < last.open && upper > body * 1.5 && upper > range * 0.25) {
    bear++;
    sr.push("لمبی اوپری Wick ممکنہ Selling Rejection دکھاتی ہے۔");
  }

  if (last.close > prev.high && prev.close < prev.open) {
    bull++;
    br.push("ممکنہ Bullish Break۔");
  }

  if (last.close < prev.low && prev.close > prev.open) {
    bear++;
    sr.push("ممکنہ Bearish Break۔");
  }

  const support = Math.min(...rows.slice(-50).map(r => r.low));
  const resistance = Math.max(...rows.slice(-50).map(r => r.high));

  let signal = "WAIT";
  let reasons = ["اشاروں میں واضح اتفاق نہیں؛ انتظار بہتر ہے۔"];

  if (bull >= 4 && bull >= bear + 2) {
    signal = "BUY";
    reasons = br;
  } else if (bear >= 4 && bear >= bull + 2) {
    signal = "SELL";
    reasons = sr;
  }

  // Technical score is NOT a win probability.
  const maxScore = 9;
  const directionScore = Math.max(bull, bear);
  const confidence = Math.min(95, Math.round(directionScore / maxScore * 100));

  let strength = "Low";
  if (confidence >= 75) strength = "High";
  else if (confidence >= 50) strength = "Medium";

  if (signal === "WAIT") {
    neutral.push("BUY یا SELL کے لیے مطلوبہ تصدیق مکمل نہیں ہوئی۔");
  }

  const atr = range;
  const stop = signal === "BUY"
    ? last.close - 1.5 * atr
    : signal === "SELL"
    ? last.close + 1.5 * atr
    : null;

  const target = signal === "BUY"
    ? last.close + 2 * atr
    : signal === "SELL"
    ? last.close - 2 * atr
    : null;

  return {
    signal, bull, bear, rv, last,
    e9: e9[n-1], e21: e21[n-1], e50: e50[n-1],
    support, resistance, reasons, neutral,
    confidence, strength, stop, target
  };
}

$("analyze").addEventListener("click", async () => {
  $("error").textContent = "";
  const file = $("csv").files[0];

  if (!file) {
    $("error").textContent = "براہِ کرم پہلے CSV فائل منتخب کریں۔";
    return;
  }

  try {
    const rows = parseCSV(await file.text());
    const a = analyze(rows);
    const fmt = x => x === null ? "—" : Number(x).toPrecision(7);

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
      `پلیٹ فارم: ${$("platform").value} • ٹائم فریم: ${$("tf").value} • Confidence صرف تکنیکی اسکور ہے، کامیابی کا فیصد یا حقیقی probability نہیں۔`;

    $("result").hidden = false;
    $("result").scrollIntoView({ behavior: "smooth", block: "start" });

  } catch (e) {
    $("error").textContent = e.message;
  }
});
