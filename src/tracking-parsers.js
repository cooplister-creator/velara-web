// Перенос обработчиков logistics-web (без доступа к прежней базе).
const TRK_LABEL_RE = /^(quote no|booking|service name|number of orig|shipper|consign|notify|also notify|pre[\s-]*carriage|place of|ocean vessel|vessel|voy|port of|final dest|container no|seal no|marks|no\.? of|kind of|gross w|measurement|freight|ex\.? ?rate|prepaid|payable|total|date\b|laden|b\/l|bill of lading|ref\.? ?no|as carrier|cargo arrival|particulars|description)/i;
const TRK_SUFFIX_RE = /(\bLLC|\bLTD|\bLIMITED|\bINC|\bCORP|\bCORPORATION|\bCO|\bCOMPANY|\bBHD|\bGMBH|\bPTE|\bPLC|\bJSC|\bOJSC|B\.V|S\.A|\bSRL|\bLLP|\bPVT|\bAG|\bOY)\.?[\s*]*$/i;
const TRK_ADDR_RE = /\d|STREET|\bSTR\b|ROAD|\bRD\b|\bAVE|BLOCK|\bBLD|OFFICE|\bRM\b|FLOOR|CITY|RUSSIA|CHINA|KOREA|MALAYSIA|EMAIL|\bTEL|PHONE|\bINN|\bTAX|ул\.|дом|г\./i;
const TRK_LINES = [
  ["SINOKOR", "Sinokor"], ["CHANGAN SHIPPING", "Changan"], ["SWIFT\\s*\\(?HONG", "Swift"], ["FESCO", "FESCO"], ["HEUNG[\\s-]?A", "Heung-A"], ["SITC", "SITC"], ["COSCO", "COSCO"],
  ["\\bHMM\\b|HYUNDAI MERCHANT", "HMM"], ["EVERGREEN", "Evergreen"], ["MAERSK", "Maersk"], ["MEDITERRANEAN SHIPPING|\\bMSC\\b", "MSC"],
  ["CMA\\s?CGM", "CMA CGM"], ["HAPAG", "Hapag-Lloyd"], ["\\bZIM\\b", "ZIM"], ["OOCL", "OOCL"], ["YANG MING", "Yang Ming"],
  ["KMTC", "KMTC"], ["NAMSUNG", "Namsung"], ["OCEAN NETWORK EXPRESS", "ONE"], ["PAN OCEAN", "Pan Ocean"], ["\\bT\\.?S\\.? LINES", "TS Lines"]
];
const TRK_SCAC = { SNKO: "Sinokor", FESO: "FESCO", HASL: "Heung-A", SITC: "SITC", COSU: "COSCO", MAEU: "Maersk", MEDU: "MSC", CMDU: "CMA CGM", HDMU: "HMM" };

function trkWeight(s) {
  s = String(s).trim().replace(/(\d)\s+(?=\d{3}(\D|$))/g, "$1");
  const c = (s.match(/,/g) || []).length, d = (s.match(/\./g) || []).length;
  let v;
  if (c && d) { const last = Math.max(s.lastIndexOf(","), s.lastIndexOf(".")); v = s.slice(0, last).replace(/[.,]/g, "") + "." + s.slice(last + 1); }
  else if (c + d > 1) v = s.replace(/[.,]/g, "");
  else if (c + d === 1) { const i = s.search(/[.,]/), a = s.slice(0, i), b = s.slice(i + 1); v = (b.length === 3 && a.length <= 3) ? a + b : a + "." + b; }
  else v = s;
  v = parseFloat(v); return isFinite(v) ? Math.round(v * 1000) / 1000 : null;
}
function trkIsoOk(n) {
  const L = "0123456789A BCDEFGHIJK LMNOPQRSTU VWXYZ"; let sum = 0;
  for (let i = 0; i < 10; i++) { const ch = n[i]; const v = /\d/.test(ch) ? +ch : L.indexOf(ch) ; sum += v * Math.pow(2, i); }
  return (sum % 11) % 10 === +n[10];
}
function trkSizeNorm(tok) {
  tok = tok.toUpperCase();
  let m = tok.match(/^([24L])([0-9])([GRUPTBSH])([0-9])/);
  if (m) {
    const len = { 2: "20", 4: "40", L: "45" }[m[1]], hc = m[2] === "5";
    const t = { G: hc ? "HC" : "GP", H: hc ? "HC" : "GP", S: "GP", R: hc ? "RH" : "RF", U: "OT", P: "FR", T: "TK", B: "GP" }[m[3]];
    return len + t;
  }
  m = tok.match(/^(20|40|45)\s*['’′]?\s*(HQ|HC|H|GP|DC|DV|ST|RF|RH|OT|FR|TK)?$/);
  if (!m) return "";
  const t = { HQ: "HC", HC: "HC", H: "HC", GP: "GP", DC: "GP", DV: "GP", ST: "GP", RF: "RF", RH: "RH", OT: "OT", FR: "FR", TK: "TK" }[m[2] || ""] || "";
  return m[1] + t;
}
function trkFindSizes(text) {
  const out = [];
  const iso = /(?<![A-Z0-9])([24L][0-9][GRUPTBSH][0-9])(?:X\d+)?(?![A-Z0-9])/g; let m;
  const rest = text.replace(iso, (all, t, off) => { out.push({ off, v: trkSizeNorm(t) }); return " ".repeat(all.length); });
  const re = /(?<![\d.,A-Z])(20|40|45)\s*(['’′]|FT)?\s*(HQ|HC|H|GP|DC|DV|ST|RF|RH|OT|FR|TK)?(?:\s*X\s*\d+)?(?![A-Z0-9.,])/gi;
  while ((m = re.exec(rest))) { if (m[2] || m[3]) out.push({ off: m.index, v: trkSizeNorm((m[1] + (m[3] || "")).toUpperCase()) }); }
  return out.filter(x => x.v).sort((a, b) => a.off - b.off).map(x => x.v);
}
function trkLines(items) {
  const its = items.filter(i => i.s.trim()).slice().sort((a, b) => a.y - b.y || a.x - b.x);
  const lines = [];
  its.forEach(i => {
    const l = lines[lines.length - 1];
    if (l && Math.abs(i.y - l.y) <= 3) l.items.push(i); else lines.push({ y: i.y, items: [i] });
  });
  lines.forEach(l => {
    l.items.sort((a, b) => a.x - b.x);
    let t = "", prev = null;
    l.items.forEach(i => { if (prev && i.x - (prev.x + prev.w) > 1.5) t += " "; else if (prev && !/\s$/.test(t)) t += ""; t += i.s; prev = i; });
    l.text = t.replace(/\s+/g, " ").trim();
  });
  return lines;
}
function trkRuns(items) {
  const runs = []; let cur = null;
  items.forEach(i => {
    if (cur && i.x - (cur.x2) <= 4) { cur.text += (i.x - cur.x2 > 1.5 ? " " : "") + i.s; cur.x2 = i.x + i.w; }
    else { cur = { x: i.x, x2: i.x + i.w, text: i.s }; runs.push(cur); }
  });
  runs.forEach(r => { r.text = r.text.replace(/\s+/g, " ").trim(); });
  return runs;
}
/* значение под подписью: колонка ограничивается ближайшей подписью справа на той же строке */
function trkBelow(lines, li, it, maxLines) {
  const L = lines[li]; let xr = Infinity;
  L.items.forEach(o => { if (o !== it && o.x > it.x + 2 && TRK_LABEL_RE.test(o.s.trim())) xr = Math.min(xr, o.x); });
  const out = []; let lastY = L.y;
  for (let k = li + 1; k < lines.length && out.length < (maxLines || 8); k++) {
    const l = lines[k]; if (l.y - lastY > 22) break;
    const runs = trkRuns(l.items.filter(o => o.x < xr - 3));
    const r = runs.find(r => r.x >= it.x - 10 && r.x <= it.x + 40);
    if (!r) continue;
    if (TRK_LABEL_RE.test(r.text)) break;
    out.push(r.text); lastY = l.y;
  }
  if (!out.length) {
    for (let k = li + 1; k < lines.length && k <= li + 2; k++) {
      const l = lines[k]; if (l.y - L.y > 22) break;
      const r = trkRuns(l.items.filter(o => o.x < xr - 3)).find(r => r.x >= it.x - 10 && r.x2 <= xr + 25 && r.x < xr - 3);
      if (!r || TRK_LABEL_RE.test(r.text)) continue;
      out.push(r.text); break;
    }
  }
  return out;
}
function trkSame(lines, li, it) {
  const m = it.s.match(/[:：]\s*(\S.*)$/); if (m) return m[1].trim();
  const L = lines[li]; const rest = L.items.filter(o => o.x > it.x + it.w - 1);
  if (!rest.length || rest[0].x - (it.x + it.w) > 10 || TRK_LABEL_RE.test(rest[0].s.trim())) return "";
  const runs = trkRuns(rest); return runs[0] ? runs[0].text : "";
}
function trkFindLabel(lines, re) {
  for (let li = 0; li < lines.length; li++) for (const it of lines[li].items) if (re.test(it.s.trim())) return { li, it };
  return null;
}
function trkValue(lines, re, maxLines) {
  const f = trkFindLabel(lines, re); if (!f) return [];
  const same = trkSame(lines, f.li, f.it); if (same) return [same];
  return trkBelow(lines, f.li, f.it, maxLines);
}
function trkCutAddr(s) {
  return s.replace(/\s*,\s*(?=\d|ADD\b|ADDRESS|TEL\b|P\.?O\.?\s)/i, "|").split("|")[0].replace(/\s+(ADDRESS|ADD|TEL|PHONE|INN|TAX ID|ИНН)\b.*$/i, "").replace(/[\s,*]+$/, "").trim();
}
function trkConsignee(lines) {
  const v = trkValue(lines, /^(consignee|consigned to|consigner|грузополучатель|получатель)\b/i, 6);
  if (!v.length) return "";
  let name = trkCutAddr(v[0]);
  if (!/^(ООО|OOO|ЗАО|АО|ПАО|ИП|ОАО)\b/i.test(name) && !TRK_SUFFIX_RE.test(name) && v[1] && !TRK_ADDR_RE.test(v[1]) && v[1].length < 40 && name.length < 35)
    name = (name + " " + trkCutAddr(v[1])).trim();
  if (name[0] === '"' && (name.match(/"/g) || []).length % 2) name = name.slice(1);
  return name;
}
function trkVesselVoy(lines) {
  let vessel = "", voy = "";
  const f = trkFindLabel(lines, /^(((ocean|name of)\s+)?vessel(?!\s*arrival)|export carrier\s*\(?vessel\)?)/i);
  const splitVV = s => {
    s = s.replace(/^(M\/?V\.?|MV|M\.V\.?|VSL\.?)\s+/i, "").trim();
    let m = s.match(/^(.*?)[\s,\/\-]*\b(?:VOY(?:AGE)?\.?\s*(?:NO\.?)?|V\.?)\s*[:.]?\s*([A-Z0-9-]*\d[A-Z0-9-]*)$/i);
    if (m && m[1]) return [m[1].trim(), m[2].trim()];
    m = s.match(/^(.*?)\s*[\/|]\s*([A-Z0-9-]*\d[A-Z0-9-]*)$/i);
    if (m && m[1]) return [m[1].trim(), m[2].trim()];
    m = s.match(/^(.+?)\s+(\d{3,4}[A-Z]{0,2}|[A-Z]{1,3}\d{2,4}[A-Z]?)$/);
    if (m) return [m[1].trim(), m[2].trim()];
    return [s, ""];
  };
  if (f) {
    const v = trkSame(lines, f.li, f.it) || trkBelow(lines, f.li, f.it, 1)[0] || "";
    if (/voy/i.test(f.it.s)) { const p = splitVV(v); vessel = p[0]; voy = p[1]; }
    else vessel = v.trim();
  }
  if (!voy) { const vv = trkValue(lines, /^voy(age)?\.?\s*(no\.?)?\s*:?$/i, 1)[0]; if (vv) voy = vv.trim(); }
  if (!voy && vessel) { const p = splitVV(vessel); if (p[1]) { vessel = p[0]; voy = p[1]; } }
  return [vessel, voy];
}
function trkBillNo(lines, fileName) {
  const f = trkFindLabel(lines, /^(b\/?l\s*(no|number|#)\.?|bill of lading\s*(no|number)\.?|коносамент\s*№?)/i);
  if (f) {
    let best = null;
    lines.forEach((l, k) => { if (k < f.li || l.y - lines[f.li].y > 40) return;
      l.items.forEach(o => { const s = o.s.trim(); if (o === f.it || !/^[A-Z0-9][A-Z0-9\-\/]{7,24}$/i.test(s) || !/\d/.test(s)) return;
        const dx = o.x - f.it.x; if (dx < -15 || dx > 90) return; const d = Math.abs(l.y - lines[f.li].y) + Math.abs(dx) / 4;
        if (!best || d < best.d) best = { d, s }; }); });
    if (best) return best.s.toUpperCase();
  }
  const m = String(fileName || "").toUpperCase().match(/\b([A-Z]{4}\d{8,14}[A-Z0-9]*)\b/) || String(fileName || "").toUpperCase().match(/(?:^|[^A-Z0-9])([A-Z]{4,8}\d{5,14})(?![A-Z0-9])/);
  if (m && !/^[A-Z]{3}[UJZ]\d{7}$/.test(m[1])) return m[1];
  let top = null; lines.forEach(l => l.items.forEach(o => { const t = o.s.trim(); if (/^[A-Z]{3,8}\d{5,12}$/.test(t) && !/^[A-Z]{3}[UJZ]\d{7}$/.test(t) && (!top || l.y < top.y)) top = { y: l.y, s: t }; }));
  return top ? top.s : "";
}
/* коносамент без подписей полей (формат «GTNB…»): стороны блоками, судно/рейс/порты в одной строке */
function trkUnlabeled(rec, lines, fileName) {
  if (!rec.bill) { const b = lines.find(l => /^[A-Z]{3,5}\d{6,12}$/.test(l.text.trim())); if (b) rec.bill = b.text.trim(); }
  let vi = -1, runs = null;
  for (let i = 0; i < lines.length; i++) { const r = trkRuns(lines[i].items); if (r.length >= 3 && /^\d{3,4}[A-Z]{0,2}$/.test(r[1].text)) { vi = i; runs = r; break; } }
  if (vi >= 0) {
    if (!rec.vessel) { rec.vessel = runs[0].text; rec.voyage = runs[1].text; }
    if (!rec.pod && lines[vi + 1]) { const r2 = trkRuns(lines[vi + 1].items); if (r2[0]) rec.pod = r2[0].text; }
  }
  if (!rec.consignee && vi > 0) {
    const part = lines.slice(0, vi).filter(l => l.text && l.text !== rec.bill);
    const gaps = []; for (let k = 1; k < part.length; k++) gaps.push(part[k].y - part[k - 1].y);
    const med = gaps.slice().sort((a, b) => a - b)[Math.floor(gaps.length / 2)] || 10;
    const blocks = []; let cur = [];
    part.forEach((l, k) => { if (k && l.y - part[k - 1].y > med * 1.6 && cur.length) { blocks.push(cur); cur = []; } cur.push(l); });
    if (cur.length) blocks.push(cur);
    if (blocks.length >= 2) rec.consignee = trkCutAddr(blocks[1][0].text);
  }
  lines.forEach(l => {
    const m = l.text.match(/([A-Z]{3}[UJZ])\s?(\d{6})\s?(\d)\b(.*)$/); if (!m) return;
    const c = rec.cont.find(x => x.no === m[1] + m[2] + m[3]); if (!c) return;
    const cc = l.text.match(/\b(COC|SOC)\b/); if (cc && !c.coc) c.coc = cc[1];
    const wm = m[4].match(/\d{1,3}(?:,\d{3})*\.\d{1,4}/g);
    if (wm && !c.w) { const v = Math.max.apply(null, wm.map(x => trkWeight(x) || 0)); if (v >= 100) c.w = String(v); }
  });
  lines.forEach((l, k) => {
    const m = l.text.match(/([A-Z]{3}[UJZ]\d{7})\s*\/\s*([A-Z0-9\-]+)\s*\/\s*(\d{2}[A-Z0-9']*)/); if (!m) return;
    const c = rec.cont.find(x => x.no === m[1]); if (!c) return;
    if (!c.seal) c.seal = m[2].toUpperCase();
    const nx = lines[k + 1] && lines[k + 1].text.match(/([\d.,]+)\s*KGS?\b/i);
    if (nx && !c.w) { const v = trkWeight(nx[1]); if (v) c.w = String(v); }
  });
}
function trkClean(t) {
  return String(t).replace(/[\u3000-\u9fff\uff00-\uffef]+/g, "").replace(/\(\s*\)/g, "").replace(/^\s*\)\s*/, "").replace(/\(\s*$/, "").replace(/VesseI/g, "Vessel").replace(/PIace/g, "Place").replace(/DeIivery/g, "Delivery");
}
function trkParse(pages, fileName) {
  pages = pages.map(p => ({ items: p.items.map(i => Object.assign({}, i, { s: trkClean(i.s) })) }));
  const all = []; const lineSets = pages.map(p => trkLines(p.items));
  lineSets.forEach(ls => ls.forEach(l => all.push(l.text)));
  const text = all.join("\n"), up = text.toUpperCase();
  const lines0 = lineSets.reduce((a, b) => a.concat(b), []);
  const rec = { bill: "", line: "", consignee: "", vessel: "", voyage: "", pod: "", eta: "", cont: [], notes: [], type: "Документ" };
  if (/ARRIVAL NOTICE|УВЕДОМЛЕНИЕ О ПРИБЫТИИ|ИЗВЕЩЕНИЕ О ПРИБЫТИИ/.test(up)) rec.type = "Извещение о прибытии";
  else if (/BILL OF LADING|КОНОСАМЕНТ/.test(up)) rec.type = "Коносамент";
  const first = lineSets[0] || [];
  rec.bill = trkBillNo(first, fileName);
  rec.consignee = trkConsignee(first);
  const vv = trkVesselVoy(first); rec.vessel = vv[0]; rec.voyage = vv[1];
  rec.pod = (trkValue(first, /^port of discharge/i, 1)[0] || "").trim();
  const em = text.match(/(?:vessel\s+arrival\s+date|arrival\s+date|\bETA\b)\s*[:\-]?\s*(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})/i) || null;
  if (em) rec.eta = em[3].padStart(2, "0") + "." + em[2].padStart(2, "0") + "." + em[1];
  else { const e2 = text.match(/(?:arrival\s+date|\bETA\b)\s*[:\-]?\s*(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/i); if (e2) rec.eta = e2[1].padStart(2, "0") + "." + e2[2].padStart(2, "0") + "." + e2[3]; }
  for (const [re, name] of TRK_LINES) if (new RegExp(re, "i").test(up)) { rec.line = name; break; }
  if (!rec.line && rec.bill) rec.line = TRK_SCAC[rec.bill.slice(0, 4)] || "";
  /* контейнеры */
  const conts = [], weights = [], sizes = [];
  lineSets.forEach((ls, pi) => {
    const hdr = ls.findIndex(l => /container\s*no/i.test(l.text));
    let end = ls.findIndex((l, k) => k > hdr && /total no\.?\s*of containers|freight and charges|^\(\*\)/i.test(l.text));
    if (end < 0) end = ls.length;
    const from = hdr >= 0 ? hdr + 1 : 0;
    ls.forEach((l, k) => {
      const inReg = k >= from && k < end, ay = pi * 10000 + l.y;
      const cre = /(?<![A-Z0-9])([A-Z]{3}[UJZ])\s?(\d{6})\s?(\d)(?!\d)/g; let m, had = false, rest = l.text;
      while ((m = cre.exec(l.text))) {
        const no = m[1] + m[2] + m[3]; if (!trkIsoOk(no)) { rec.notes.push("Номер " + no + " не проходит проверку контрольной цифры"); }
        had = true;
        const after = l.text.slice(m.index + m[0].length).trim().split(/\s+/);
        const seal = after.find(t => /^[A-Z0-9][A-Z0-9\-\/]{3,14}$/i.test(t) && !/^(N\/M|KGS?|CBM)$/i.test(t) && !trkFindSizes(t).length && !/^[A-Z]{3}[UJZ]\d{7}$/.test(t)) || "";
        conts.push({ no, seal: seal.toUpperCase(), size: "", w: "", y: ay });
        rest = rest.replace(m[0], " ".repeat(m[0].length));
      }
      if (inReg) {
        const sz = trkFindSizes(rest.toUpperCase());
        if (had && sz.length) { const c = conts.filter(c => c.y === ay); if (c.length) c.forEach(x => { if (!x.size) x.size = sz[0]; }); }
        else sz.forEach(v => sizes.push({ v, y: ay }));
        const wre = /(\d{1,3}(?:[ ,.]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?)\s*(?:KGS?|KG|КГ)\b/gi; let w;
        while ((w = wre.exec(rest))) { const v = trkWeight(w[1]); if (v) weights.push({ v, y: ay }); }
      }
    });
  });
  const seen = {}; rec.cont = conts.filter(c => seen[c.no] ? false : (seen[c.no] = 1));
  const n = rec.cont.length;
  const uniqS = Array.from(new Set(sizes.map(s => s.v)));
  rec.cont.forEach((c, i) => {
    if (!c.size && sizes.length) { if (uniqS.length === 1) c.size = uniqS[0]; else if (sizes.length === n) c.size = sizes[i].v; }
    if (n === 1 && weights.length) c.w = Math.max.apply(null, weights.map(x => x.v));
    else if (n > 1 && weights.length === n) c.w = weights[i].v;
  });
  if (n > 1 && weights.length === 1) rec.notes.push("Вес указан один на " + n + " контейнеров (" + weights[0].v + " кг): разнесите вручную");
  /* пломбы: «20GP/XSPU2018497/F600456/…», перенос «…/A42» + «50186113/…», подпись «Seals: F248330» */
  const badSeal = v => !v || /^(SAID|SHIPPER|CONTAIN|N\/?M|CY|CFS|FCL|LCL)$/i.test(v) || trkFindSizes(v).length > 0 || /^\d{1,3}$/.test(v);
  rec.cont.forEach(c => {
    if (!badSeal(c.seal)) return;
    const k = lines0.findIndex(l => l.text.replace(/\s/g, "").indexOf(c.no) >= 0);
    if (k < 0) return;
    const it = lines0[k].items.find(i => i.s.replace(/\s/g, "").indexOf(c.no) >= 0);
    let t = (it ? it.s : lines0[k].text).replace(/\s+/g, "");
    const nx = lines0[k + 1] && lines0[k + 1].items.slice().sort((a, b) => a.x - b.x)[0];
    if (/\/[A-Z0-9]{1,12}$/.test(t) && nx && /^\d{2,12}\//.test(nx.s.trim())) t += nx.s.trim();
    const m = t.slice(t.indexOf(c.no) + c.no.length).match(/^\/([A-Z0-9-]{4,16})(?=\/|$)/);
    if (m && !badSeal(m[1]) && !/^\d+(PALLETS?|PACKAGES?|CARTONS?|PKGS?)/i.test(m[1])) c.seal = m[1];
    else if (badSeal(c.seal)) c.seal = "";
  });
  if (rec.cont.length === 1 && !rec.cont[0].seal) { const m = text.match(/\bSEALS?\s*(?:NO\.?|#)?\s*:\s*([A-Z0-9-]{4,16})/i); if (m && !badSeal(m[1])) rec.cont[0].seal = m[1].toUpperCase(); }
  /* количество мест по каждому КТК */
  const PK = /(\d[\d,]*)\s*(PALLETS?|PLTS?|PACKAGES?|PKGS?|CARTONS?|CTNS?|BAGS?|ROLLS?|CASES?|BUNDLES?|CRATES?|DRUMS?|BOX(?:ES)?|PLACES?|МЕСТ)\b/i;
  const PKW = { PALLET: "поддоны", PLT: "поддоны", PACKAGE: "", PKG: "", CARTON: "картонные коробки", CTN: "картонные коробки", BAG: "мешки", ROLL: "рулоны", CASE: "ящики", BUNDLE: "связки", CRATE: "обрешётка", DRUM: "бочки", BOX: "ящики", PLACE: "", "МЕСТ": "" };
  const pkW = m => { const u = m[2].toUpperCase(); return [u, u.replace(/S$/, ""), u.replace(/ES$/, "")].map(x => PKW[x]).find(x => x !== undefined) || ""; };
  const pkN = m => parseInt(m[1].replace(/,(\d{3})(?!\d)/g, "$1"), 10);
  rec.cont.forEach(c => {
    if (c.pcs) return;
    const re = new RegExp(c.no.slice(0, 4) + "\\s?" + c.no.slice(4, 10) + "\\s?" + c.no.slice(10));
    const k = lines0.findIndex(l => re.test(l.text));
    if (k < 0) return;
    for (const t of [lines0[k].text, lines0[k + 1] && lines0[k + 1].text, lines0[k - 1] && lines0[k - 1].text]) { const m = t && t.match(PK); if (m) { c.pcs = String(pkN(m)); c.pack = pkW(m); break; } }
  });
  if (rec.cont.length === 1 && !rec.cont[0].pcs) {
    const m = text.match(PK);
    if (m) { rec.cont[0].pcs = String(pkN(m)); rec.cont[0].pack = pkW(m); }
    else { const v = trkValue(first, /^no\.?\s*of\b/i, 4).map(x => x.trim()).find(x => /^\d[\d\s]*([.,]0+)?$/.test(x)); if (v) rec.cont[0].pcs = String(parseInt(v.replace(/\s/g, ""), 10)); }
  }
  rec.cont.forEach(c => { c.w = c.w === "" ? "" : String(c.w); delete c.y; });
  if ((text.match(/[А-Яа-я]/g) || []).length < 15) trkUnlabeled(rec, first, fileName);
  return { rec, text };
}
const GTD_PK = { PX: "поддоны", PL: "поддоны", CT: "картонные коробки", BX: "ящики", CS: "ящики", CR: "обрешётка", BG: "мешки", SA: "мешки", RO: "катушки (барабаны)", DR: "бочки", BE: "связки", BL: "кипы", PK: "упаковки", NE: "без упаковки", NT: "сети", TU: "трубы", BA: "бочки" };
function gtdPack(t) {
  if (/НА ПОДДОН|\/PX\b|\bPX-/.test(t)) return "поддоны";
  const m = t.match(/\b([A-Z]{2})-\d+/) || t.match(/\d+\/([A-Z]{2})\b/);
  if (/БЕЗ УПАКОВ/i.test(t)) return "без упаковки";
  return m ? (GTD_PK[m[1]] || m[1]) : "";
}
function gtdNum(s) { const v = parseFloat(String(s || "").replace(/[\s ]/g, "").replace(",", ".")); return isNaN(v) ? 0 : v; }
function gtdParse(pages, fileName) {
  const all = [], items = [];
  pages.forEach((p, pi) => trkLines(p.items).forEach(l => { l.page = pi; all.push(l); }));
  const text = all.map(l => l.text).join("\n");
  const r = { file: fileName, no: "", g5: 0, g6: 0, g12: 0, pay: 0, release: "", corrected: "", refs: [], cont: [], items, warn: [] };
  const nm = text.match(/(\d{8}\/\d{6}\/\d{7})/); r.no = nm ? nm[1] : "";
  /* гр.5 и 6: числа в строке под подписями (подписи и числа могут быть склеены в один кусок текста) */
  const words = l => { const o = []; l.items.forEach(i => { const re = /\S+/g; let m; while ((m = re.exec(i.s))) o.push({ s: m[0], x: i.x + (i.s.length ? i.w * m.index / i.s.length : 0) }); }); return o; };
  const labX = (l, re) => { for (const i of l.items) { const m = re.exec(i.s); if (m) return i.x + (i.s.length ? i.w * m.index / i.s.length : 0); } return null; };
  const hi = all.findIndex(l => /5\s*Всего т(-ов|оваров)/.test(l.text) && /6\s*Всего мест/.test(l.text));
  if (hi >= 0) {
    const L = all[hi], x5 = labX(L, /5\s*Всего т(-ов|оваров)/), x6 = labX(L, /6\s*Всего мест/), x7 = labX(L, /(^|\s)7\s/);
    for (let k = hi + 1; k < all.length && all[k].y - L.y < 30 && all[k].page === L.page; k++) {
      const nums = words(all[k]).filter(w => /^\d+$/.test(w.s) && w.x >= x5 - 15);
      if (!nums.length) continue;
      nums.forEach(w => { if (w.x < x6 - 3) r.g5 = +w.s; else if (x7 === null || w.x < x7 - 3) r.g6 = +w.s; });
      if (!r.g6 && nums.length >= 2) { r.g5 = +nums[0].s; r.g6 = +nums[1].s; }
      break;
    }
  }
  const h12 = all.findIndex(l => /12 Общая таможенная/.test(l.text));
  if (h12 >= 0) { const x = labX(all[h12], /12 Общая/); const n = all.slice(h12 + 1, h12 + 3).map(l => words(l).find(w => w.x >= x - 5 && /^\d+\.\d+$/.test(w.s))).find(Boolean); if (n) r.g12 = gtdNum(n.s); }
  const pm = text.match(/ИТОГО:\s*(\d[\d .]*\.\d+)\s*РУБ/); if (pm) r.pay = gtdNum(pm[1]);
  const rm = text.match(/ВЫПУСК ТОВАРОВ\s*РАЗРЕШЕН\s*(\d{2})(\d{2})(\d{2})/i) || text.match(/(\d{2})(\d{2})(\d{2})\s*ВЫПУСК ТОВАРОВ РАЗРЕШЕН/i); if (rm) r.release = rm[1] + "." + rm[2] + ".20" + rm[3];
  const cm = text.match(/СКОРРЕКТИРОВАНЫ ГРАФЫ:\s*([^\n]+(?:\n[^\n]*\d[^\n]*)?)/); if (cm) r.corrected = cm[1].replace(/\s+/g, " ").replace(/[,.]?\s*[A-ZА-Я]?$/, "").replace(/[,.]\s*$/, "").slice(0, 160);
  const refs = new Set(); (text.match(/\d{8}\/\d{6}\/\d{7}/g) || []).forEach(n => { if (n !== r.no) refs.add(n); }); r.refs = Array.from(refs);
  /* товары */
  let cur = null;
  all.forEach((l, k) => {
    const code = l.items.find(i => i.x > 330 && /^\d{10}$/.test(i.s.trim()));
    if (code) {
      const nit = l.items.filter(i => i.x < code.x && code.x - i.x < 60 && /^\d{1,3}$/.test(i.s.trim())).pop();
      if (nit) { cur = { n: +nit.s, code: code.s.trim(), desc: "", places: null, part: false, gross: 0, net: 0, cont: "", conts: [] }; items.push(cur);
        const prev = all[k - 1], d0 = l.items.find(i => i.x < 300 && /^1-/.test(i.s.trim()));
        if (d0) cur.desc = d0.s.trim().replace(/^1-\s*/, ""); else if (prev && prev.page === l.page && l.y - prev.y < 8) { const d = prev.items.find(i => i.x < 300 && /^1-/.test(i.s.trim())); if (d) cur.desc = d.s.trim().replace(/^1-\s*/, ""); }
        return; }
    }
    if (!cur) return;
    const left = l.items.filter(i => i.x > 40 && i.x < 330).map(i => i.s).join(" ").trim();
    if (!cur.desc && /^1-/.test(left)) cur.desc = left.replace(/^1-\s*/, "");
    const pl = left.match(/^2-\s*(?:МЕСТ\s*)?(\d+)/i);
    if (/^2-/.test(left) && !cur.pack) cur.pack = gtdPack(left);
    if (pl && cur.places === null) { cur.places = +pl[1]; cur.part = /ЧАСТЬ МЕСТА/i.test(left); }
    else if (/^2-\s*БЕЗ/i.test(left) && cur.places === null) cur.places = 0;
    const addC = t => { const re = /([A-Z]{4}\d{7})(?:-[0-9A-Z]{2,4})*(-ЧАСТЬ)?/g; let m; while ((m = re.exec(t))) if (!cur.conts.some(c => c.no === m[1])) cur.conts.push({ no: m[1], part: !!m[2] }); };
    if (cur.contWant && cur.conts.length < cur.contWant && /^[A-Z]{4}\d{7}/.test(left)) { addC(left); cur.cont = cur.conts.map(c => c.no + (c.part ? " (часть)" : "")).join(", "); }
    const c3 = left.match(/^3-\s*(?:[A-Z]{2}\s+)?(\d+)\s*:/);
    if (c3 && !cur.conts.length) {
      cur.contWant = +c3[1]; addC(left);
      cur.cont = cur.conts.map(c => c.no + (c.part ? " (часть)" : "")).join(", ");
    }
    const g = l.text.match(/\ba\s+(?:[A-Z]{2}\s+)?b\s+(\d{1,3}(?:[  ]\d{3})+\.\d+|\d+\.\d+)/); if (g && !cur.gross) cur.gross = gtdNum(g[1]);
    const n = l.text.match(/\b\d{2}\s?\d{2}\s+\d{3}\s+(\d{1,3}(?:[  ]\d{3})+\.\d+|\d+\.\d+)/); if (n && cur.gross && !cur.net) cur.net = gtdNum(n[1]);
  });
  items.forEach(i => i.conts.forEach(c => { if (r.cont.indexOf(c.no) < 0) r.cont.push(c.no); }));
  r.gross = items.reduce((s, i) => s + i.gross, 0); r.net = items.reduce((s, i) => s + i.net, 0);
  r.placesItems = items.reduce((s, i) => s + (i.part ? 0 : (i.places || 0)), 0);
  r.partCount = items.filter(i => i.part).length;
  /* «N (N-ЧАСТЬ МЕСТА)»: несколько товаров в одних и тех же N местах — считаем эти места один раз */
  const partMax = items.filter(i => i.part).reduce((m, i) => Math.max(m, i.places || 0), 0);
  r.partOk = !!(r.partCount && r.g6 && r.placesItems + partMax === r.g6);
  /* проверки */
  if (r.g5 && items.length !== r.g5) r.warn.push("Распознано товаров " + items.length + ", а в гр.5 — " + r.g5);
  if (!r.partCount && r.g6 && r.placesItems !== r.g6) r.warn.push("Сумма мест по товарам " + r.placesItems + " ≠ гр.6 (" + r.g6 + ")");
  if (r.partCount && !r.partOk) r.warn.push("У " + r.partCount + " товар(ов) «часть места» — сверить места можно только по упаковочному листу");
  items.forEach(i => { if (!i.gross) r.warn.push("Товар " + i.n + ": не найден вес брутто"); else if (i.net > i.gross) r.warn.push("Товар " + i.n + ": нетто больше брутто"); else if (i.net && i.net === i.gross) r.warn.push("Товар " + i.n + ": брутто = нетто (" + i.gross + " кг)"); });
  if (r.corrected) r.warn.push("Скорректированная ДТ: " + r.corrected);
  if (items.some(i => i.conts.some(c => c.part))) r.warn.push("Контейнер указан как «часть»: в нём есть и другие ДТ");
  items.forEach(i => { if (i.conts.length > 1) r.warn.push("Товар " + i.n + " в " + i.conts.length + " контейнерах: " + i.conts.map(c => c.no).join(", ") + " — вес по контейнерам из ДТ не разделить"); });
  return r;
}

function trkPort(p) {
  const u = String(p || "").toUpperCase();
  if (/VRANGEL/.test(u)) return "Врангель"; if (/VLADIVOSTOK/.test(u)) return "Владивосток"; if (/VOSTOCHN/.test(u)) return "Восточный"; if (/NAKHODKA/.test(u)) return "Находка";
  return String(p || "").replace(/,\s*RUSSIA$/i, "");
}
export {trkParse, gtdParse, trkPort, trkIsoOk, TRK_SCAC};
