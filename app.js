const $ = id => document.getElementById(id);
function parseCSV(text){
  const lines=text.trim().split(/\r?\n/);
  if(lines.length<61) throw new Error("کم از کم 60 کینڈلز اور ایک header row درکار ہے۔");
  const headers=lines[0].split(",").map(x=>x.trim().toLowerCase());
  const idx={}; headers.forEach((h,i)=>idx[h]=i);
  for(const k of ["open","high","low","close"]) if(idx[k]===undefined) throw new Error(`CSV میں ${k} کالم موجود نہیں۔`);
  const rows=lines.slice(1).map(line=>{
    const a=line.split(",");
    return {open:+a[idx.open],high:+a[idx.high],low:+a[idx.low],close:+a[idx.close]};
  }).filter(r=>[r.open,r.high,r.low,r.close].every(Number.isFinite));
  if(rows.length<60) throw new Error("60 سے کم درست OHLC rows ملیں۔");
  return rows;
}
function ema(values,period){
  const k=2/(period+1), out=[]; let v=values[0];
  values.forEach((x,i)=>{v=i===0?x:x*k+v*(1-k);out.push(v)});return out;
}
function rsi(values,period=14){
  let gains=0,losses=0;
  for(let i=1;i<=period;i++){const d=values[i]-values[i-1];gains+=Math.max(d,0);losses+=Math.max(-d,0)}
  let ag=gains/period,al=losses/period;
  for(let i=period+1;i<values.length;i++){const d=values[i]-values[i-1];ag=(ag*(period-1)+Math.max(d,0))/period;al=(al*(period-1)+Math.max(-d,0))/period}
  if(al===0)return 100;return 100-100/(1+ag/al);
}
$("analyze").addEventListener("click",async()=>{
  $("error").textContent="";
  const file=$("csv").files[0]; if(!file){$("error").textContent="براہِ کرم پہلے CSV فائل منتخب کریں۔";return}
  try{
    const rows=parseCSV(await file.text()), closes=rows.map(r=>r.close);
    const e9=ema(closes,9),e21=ema(closes,21),e50=ema(closes,50),rv=rsi(closes);
    const last=rows.at(-1), n=rows.length, prev=rows.slice(-21,-1);
    const prevHigh=Math.max(...prev.map(r=>r.high)),prevLow=Math.min(...prev.map(r=>r.low));
    let bull=0,bear=0,br=[],sr=[];
    if(e9[n-1]>e21[n-1]&&e21[n-1]>e50[n-1]){bull+=2;br.push("EMA 9 > 21 > 50: اوپر کا رجحان")}
    else if(e9[n-1]<e21[n-1]&&e21[n-1]<e50[n-1]){bear+=2;sr.push("EMA 9 < 21 < 50: نیچے کا رجحان")}
    if(last.close>e21[n-1]){bull++;br.push("قیمت EMA21 سے اوپر ہے")}
    else if(last.close<e21[n-1]){bear++;sr.push("قیمت EMA21 سے نیچے ہے")}
    if(rv>50&&rv<70){bull++;br.push(`RSI ${rv.toFixed(1)} مثبت مومینٹم دکھاتا ہے`)}
    else if(rv>30&&rv<50){bear++;sr.push(`RSI ${rv.toFixed(1)} منفی مومینٹم دکھاتا ہے`)}
    if(last.low<prevLow&&last.close>prevLow){bull+=2;br.push("ممکنہ bullish liquidity sweep")}
    if(last.high>prevHigh&&last.close<prevHigh){bear+=2;sr.push("ممکنہ bearish liquidity sweep")}
    if(last.close>prevHigh){bull++;br.push("پچھلی 20 کینڈلز کی high سے اوپر close")}
    if(last.close<prevLow){bear++;sr.push("پچھلی 20 کینڈلز کی low سے نیچے close")}
    let signal="WAIT", reasons=["واضح سمت کے لیے کافی اتفاقِ رائے نہیں۔"];
    if(bull>=4&&bull>bear){signal="BUY";reasons=br}
    else if(bear>=4&&bear>bull){signal="SELL";reasons=sr}
    $("signal").textContent=signal;$("signal").className="signal "+signal.toLowerCase();
    const fmt=x=>Number(x).toPrecision(7);
    $("price").textContent=fmt(last.close);$("rsi").textContent=rv.toFixed(1);
    $("bull").textContent=bull;$("bear").textContent=bear;
    const recent=rows.slice(-50);
    $("support").textContent=fmt(Math.min(...recent.map(r=>r.low)));
    $("resistance").textContent=fmt(Math.max(...recent.map(r=>r.high)));
    $("reasons").replaceChildren(...reasons.map(t=>{const li=document.createElement("li");li.textContent=t;return li}));
    $("explain").textContent=`پروفائل: ${$("platform").value} • ٹائم فریم: ${$("tf").value} • Score کامیابی کا امکان نہیں۔`;
    $("result").hidden=false;
  }catch(e){$("error").textContent=e.message}
});