# Hasnain AI Trading Pro — Mobile Web App (PWA)

## موبائل پر ایپ کی طرح انسٹال کرنا
یہ فولڈر ایک Progressive Web App ہے۔ اسے انسٹال کرنے کے لیے ویب سائٹ کو HTTPS پر ہوسٹ کرنا ضروری ہے (localhost کے علاوہ)؛ صرف ZIP کھولنے سے Home Screen installation فعال نہیں ہوگی۔

1. اس فولڈر کے تمام files کسی HTTPS static hosting پر اپ لوڈ کریں، مثلاً GitHub Pages یا Netlify۔
2. اپنی شائع شدہ ویب سائٹ Android Chrome میں کھولیں۔
3. Chrome کے ⋮ مینو میں **Install app** یا **Add to Home screen** منتخب کریں۔
4. انسٹال ہونے کے بعد آئیکن سے ایپ کھولیں۔

## استعمال
- Quotex یا IQ Option پروفائل منتخب کریں (یہ صرف لیبل/پروفائل ہے، بروکر سے کنکشن نہیں)۔
- اسی مارکیٹ اور timeframe کا OHLC CSV منتخب کریں۔
- کم از کم 60 candles اور open/high/low/close کالم ضروری ہیں۔

## حدود
V1 CSV تجزیہ کرتا ہے، live broker feed نہیں لیتا، خودکار trade نہیں کرتا۔ Score کامیابی کی probability نہیں۔ OTC اور regular-market candles کو نہ ملائیں۔ پہلے demo/backtest کریں۔
