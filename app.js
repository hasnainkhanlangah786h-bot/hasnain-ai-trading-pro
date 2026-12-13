const $ = id => document.getElementById(id);

function parseCSV(text){
  const lines = text.trim().split(/\r?\n/);
  if(lines.length < 61) throw new Error("کم از کم 60 کینڈلز اور ایک header row درکار ہے۔");
  const headers = lines[0].split(",").map(x => x.trim().toLowerCase());
  const idx = {}; headers.forEach((h,i) => idx[h] = i);
  for(const k of ["open","high","low","close"]) if(idx[k] === undefined) throw new Error(`CSV میں ${k} کالم موجود نہیں۔`);
  const rows = lines.slice(1).map(line => {
    const a = line.split(",");
    return {open:+a[idx.open], high:+a[idx.high], low:+a[idx.low], close:+a[idx.close]};
  }).filter(r => [r.open,r.high,r.low,r.close].every(Number.isFinite) && r.high >= Math.max(r.open,r.close) && r.low <= Math.min(r.open,r.close));
  if(rows.length < 60) throw new Error("60 سے کم درست OHLC rows ملیں۔");
  return rows;
}
function ema(values, period){
  const k=2/(period+1), out=[]; let v=values[0];
  values.forEach((x,i)=>{v=i===0?x:x*k+v*(1-k);out.push(v)});
  return out;
}
function rsi(values, period=14){
  let gains=0, losses=0;
  for(let i=1;i<=period;i++){const d=values[i]-values[i-1];gains+=Math.max(d,0);losses+=Math.max(-d,0)}
  let ag=gains/period, al=losses/period;
  for(let i=period+1;i<values.length;i++){const d=values[i]-values[i-1];ag=(ag*(period-1)+Math.max(d,0))/period;al=(al*(period-1)+Math.max(-d,0))/period}
  if(al===0) return 100;
  if(ag===0) return 0;
  return 100-100/(1+ag/al);
}
function avgRange(rows, count=14){
  const a=rows.slice(-count);
  return a.reduce((s,r)=>s+(r.high-r.low),0)/a.length;
}
function analyze(rows){
  const closes=rows.map(r=>r.close), n=rows.length, last=rows[n-1], prev=rows[n-2];
  const e9=ema(closes,9), e21=ema(closes,21), e50=ema(closes,50), rv=rsi(closes);
  const recent=rows.slice(-21,-1), prevHigh=Math.max(...recent.map(r=>r.high)), prevLow=Math.min(...recent.map(r=>r.low));
  const range=avgRange(rows), body=Math.abs(last.close-last.open), upper=last.high-Math.max(last.open,last.close), lower=Math.min(last.open,last.close)-last.low;
  let bull=0,bear=0; const br=[],sr=[],neutral=[];
  if(e9[n-1]>e21[n-1] && e21[n-1]>e50[n-1]){bull+=2;br.push("EMA 9، 21، 50 کی ترتیب اوپر کے رجحان کی تائید کرتی ہے۔")}
  else if(e9[n-1]<e21[n-1] && e21[n-1]<e50[n-1]){bear+=2;sr.push("EMA 9، 21، 50 کی ترتیب نیچے کے رجحان کی تائید کرتی ہے۔")}
  else neutral.push("EMA کی ترتیب واضح ٹرینڈ نہیں دکھا رہی۔");
  if(last.close>e21[n-1]){bull++;br.push("آخری قیمت EMA21 سے اوپر ہے۔")}
  else if(last.close<e21[n-1]){bear++;sr.push("آخری قیمت EMA21 سے نیچے ہے۔")}
  if(rv>50 && rv<70){bull++;br.push(`RSI ${rv.toFixed(1)} مثبت مومینٹم دکھاتا ہے۔`)}
  else if(rv<50 && rv>30){bear++;sr.push(`RSI ${rv.toFixed(1)} منفی مومینٹم دکھاتا ہے۔`)}
  else if(rv>=70) neutral.push("RSI 70 یا اس سے اوپر ہے؛ ممکنہ overbought حالت میں احتیاط کریں۔");
  else if(rv<=30) neutral.push("RSI 30 یا اس سے نیچے ہے؛ ممکنہ oversold حالت میں احتیاط کریں۔");
  if(last.low<prevLow && last.close>prevLow){bull+=2;br.push("ممکنہ bullish liquidity sweep: پچھلی کم سطح کے نیچے wick کے بعد close واپس اوپر ہے۔")}
  if(last.high>prevHigh && last.close<prevHigh){bear+=2;sr.push("ممکنہ bearish liquidity sweep: پچھلی بلند سطح کے اوپر wick کے بعد close واپس نیچے ہے۔")}
  if(last.close>prevHigh){bull++;br.push("قیمت نے حالیہ 20 کینڈلز کی high کے اوپر close کیا۔")}
  if(last.close<prevLow){bear++;sr.push("قیمت نے حالیہ 20 کینڈلز کی low کے نیچے close کیا۔")}
  if(last.close>last.open && lower>body*1.5 && lower>range*0.25){bull++;br.push("لمبی نچلی wick ممکنہ buying rejection دکھاتی ہے۔")}
  if(last.close<last.open && upper>body*1.5 && upper>range*0.25){bear++;sr.push("لمبی اوپری wick ممکنہ selling rejection دکھاتی ہے۔")}
  if(last.close>prev.high && prev.close<prev.open){bull++;br.push("پچھلی bearish candle کی high کے اوپر close؛ ممکنہ bullish engulfing/break۔")}
  if(last.close<prev.low && prev.close>prev.open){bear++;sr.push("پچھلی bullish candle کی low کے نیچے close؛ ممکنہ bearish break۔")}
  const support=Math.min(...rows.slice(-50).map(r=>r.low));
  const resistance=Math.max(...rows.slice(-50).map(r=>r.high));
  let signal="WAIT", reasons=["اشاروں میں واضح اتفاقِ رائے نہیں؛ انتظار بہتر ہے۔"];
  if(bull>=4 && bull>=bear+2){signal="BUY";reasons=br}
  else if(bear>=4 && bear>=bull+2){signal="SELL";reasons=sr}
  const total=bull+bear;
  const strength=total===0?0:Math.round(Math.max(bull,bear)/(total)*100);
  const atr=range;
  const stop=signal==="BUY"?last.close-1.5*atr:signal==="SELL"?last.close+1.5*atr:null;
  const target=signal==="BUY"?last.close+2*atr:signal==="SELL"?last.close-2*atr:null;
  return {signal,bull,bear,rv,last,support,resistance,reasons,neutral,strength,stop,target,atr};
}
$("analyze").addEventListener("click", async()=>{
  $("error").textContent="";
  const file=$("csv").files[0];
  if(!file){$("error").textContent="براہِ کرم پہلے CSV فائل منتخب کریں۔";return}
  try{
    const rows=parseCSV(await file.text()), a=analyze(rows), fmt=x=>x===null?"—":Number(x).toPrecision(7);
    $("signal").textContent=a.signal; $("signal").className="signal "+a.signal.toLowerCase();
    $("price").textContent=fmt(a.last.close); $("rsi").textContent=a.rv.toFixed(1);
    $("bull").textContent=a.bull; $("bear").textContent=a.bear;
    $("support").textContent=fmt(a.support); $("resistance").textContent=fmt(a.resistance);
    $("strength").textContent=a.strength+" / 100";
    $("stop").textContent=fmt(a.stop); $("target").textContent=fmt(a.target);
    $("reasons").replaceChildren(...a.reasons.map(t=>{const li=document.createElement("li");li.textContent=t;return li}));
    $("checks").replaceChildren(...a.neutral.map(t=>{const li=document.createElement("li");li.textContent=t;return li}));
    $("explain").textContent=`پلیٹ فارم: ${$("platform").value} • ٹائم فریم: ${$("tf").value} • Strength صرف اشاروں کا باہمی اسکور ہے، کامیابی کا فیصد یا probability نہیں۔`;
    $("result").hidden=false;
    $("result").scrollIntoView({behavior:"smooth",block:"start"});
  }catch(e){$("error").textContent=e.message}
});
