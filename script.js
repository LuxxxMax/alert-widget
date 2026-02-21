// script.js - conversion to EUR, caches rates 10 minutes, updates theme elements
(function(){
  const TARGET = "EUR";
  const TARGET_SYMBOL = "€";
  const CACHE_TTL = 10 * 60 * 1000; // 10 minutes
  const API_BASE = "https://api.exchangerate.host/convert";

  function fmt(n){ return Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function cacheKey(from,to){ return `fx_${from}_${to}`; }
  function getCached(from,to){ try{ const raw=localStorage.getItem(cacheKey(from,to)); if(!raw) return null; const obj=JSON.parse(raw); if(Date.now()-obj.ts>CACHE_TTL){ localStorage.removeItem(cacheKey(from,to)); return null;} return obj.rate;}catch(e){return null;} }
  function setCached(from,to,rate){ try{ localStorage.setItem(cacheKey(from,to), JSON.stringify({rate:rate, ts:Date.now()})); }catch(e){} }

  function ensureNoteElement(){
    if(document.querySelector(".conversionNote")) return;
    const final = document.querySelector(".botFinal");
    if(!final) return;
    const note = document.createElement("div");
    note.className = "conversionNote";
    final.insertAdjacentElement("afterend", note);
  }

  function updateThemeDisplays(donor, converted, origAmount, origCurrency){
    ensureNoteElement();
    const fullWeight = document.querySelector(".fullWeight");
    const filler = document.querySelector(".fillerText");
    const final = document.querySelector(".botFinal");
    const hiddenBot = document.querySelector(".hidden .botText");
    const note = document.querySelector(".conversionNote");
    const convertedText = `${TARGET_SYMBOL}${fmt(converted)}`;
    const originalText = `${fmt(origAmount)} ${origCurrency}`;
    if(fullWeight) fullWeight.textContent = convertedText;
    if(final) final.textContent = convertedText;
    if(filler) filler.textContent = `${donor ? donor + " • " : ""}Original: ${originalText}`;
    if(hiddenBot) hiddenBot.textContent = `${donor ? donor + " • " : ""}${originalText}`;
    if(note) note.textContent = `Prikazano u ${TARGET} (${TARGET_SYMBOL}) — konverzija izvršena.`;
  }

  function showFallback(donor, amount, currency){
    ensureNoteElement();
    const fullWeight = document.querySelector(".fullWeight");
    const filler = document.querySelector(".fillerText");
    const final = document.querySelector(".botFinal");
    const hiddenBot = document.querySelector(".hidden .botText");
    const note = document.querySelector(".conversionNote");
    const originalText = `${fmt(amount)} ${currency}`;
    if(fullWeight) fullWeight.textContent = originalText;
    if(final) final.textContent = originalText;
    if(filler) filler.textContent = `${donor ? donor + " • " : ""}Original: ${originalText}`;
    if(hiddenBot) hiddenBot.textContent = `${donor ? donor + " • " : ""}${originalText}`;
    if(note) note.textContent = `Prikazano u originalnoj valuti (${currency}). Konverzija nije dostupna.`;
  }

  async function convertAndShow(origAmount, origCurrency, donor){
    if(!origAmount || isNaN(origAmount)){ showFallback(donor, origAmount || 0, origCurrency); return; }
    if(origCurrency === TARGET){ updateThemeDisplays(donor, origAmount, origAmount, origCurrency); return; }
    const cached = getCached(origCurrency, TARGET);
    if(cached){ updateThemeDisplays(donor, origAmount * cached, origAmount, origCurrency); return; }
    try{
      const url = `${API_BASE}?from=${encodeURIComponent(origCurrency)}&to=${encodeURIComponent(TARGET)}&amount=1`;
      const resp = await fetch(url);
      if(!resp.ok) throw new Error("API");
      const data = await resp.json();
      const rate = data && data.info && data.info.rate ? data.info.rate : (data && data.result ? Number(data.result) : null);
      if(!rate) throw new Error("No rate");
      setCached(origCurrency, TARGET, rate);
      updateThemeDisplays(donor, origAmount * rate, origAmount, origCurrency);
    }catch(err){
      console.warn("Conversion failed", err);
      showFallback(donor, origAmount, origCurrency);
    }
  }

  function extractAndHandle(payload){
    const rawAmount = payload && (payload.amount || payload.value || payload.amount_value || payload.donation) || null;
    const rawCurrency = payload && (payload.currency || payload.currency_code || payload.currencyCode || payload.currencySymbol) || null;
    const donor = payload && (payload.name || payload.username || payload.user) || document.querySelector(".fillerText")?.textContent || "";
    if(rawAmount && rawCurrency){
      const amt = Number(String(rawAmount).replace(/[^0-9\.\-]/g,'')) || 0;
      const cur = String(rawCurrency).toUpperCase();
      convertAndShow(amt, cur, donor);
      return;
    }
    const domAmountText = document.querySelector(".fullWeight")?.textContent || document.querySelector(".hidden .botText")?.textContent || null;
    if(domAmountText){
      const m = domAmountText.match(/([0-9\.,]+)\s*([A-Za-z€$£]+)/);
      if(m){
        const amt = Number(String(m[1]).replace(/,/g,'')) || 0;
        const cur = m[2].replace(/[^A-Za-z]/g,'').toUpperCase() || TARGET;
        convertAndShow(amt, cur, donor);
        return;
      }
    }
    showFallback(donor, 0, TARGET);
  }

  function init(){
    // handle global payload if present
    if(window.payload && typeof window.payload === "object"){ extractAndHandle(window.payload); }

    // listen for postMessage events from Streamlabs
    window.addEventListener("message", function(e){
      try{
        const data = (typeof e.data === "string") ? JSON.parse(e.data) : e.data;
        if(!data) return;
        const possible = data.message || data.payload || data.data || data;
        if(possible && (possible.amount || possible.value || possible.currency || possible.currency_code)) {
          extractAndHandle(possible);
        }
      }catch(err){}
    }, false);

    // fallback attempts to read DOM after Streamlabs renders template
    setTimeout(()=>{ extractAndHandle(null); }, 300);
    setTimeout(()=>{ extractAndHandle(null); }, 1000);
  }

  init();

  // debug helper for hosted page console
  window.__convertTest = function(a,c,n){ extractAndHandle({ amount: a, currency: c, name: n || "Test" }); };
})();
