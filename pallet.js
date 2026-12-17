// Incoming pallet labels: what the QR code holds, and the label that's printed.
//
// The QR code holds everything on the label, so any device can read it without looking
// anything up (pallets aren't recorded anywhere):
//
//   PLT1|261218-143207-K7|Beef Bone|1234.56|40|ME123|ED456|2026-12-18|EU, USA|3F9A
//   type  pallet number    product   kg     cartons ME  ED   arrived    eligibility  check
//
// - Only plain keyboard characters are used, because scanners "type" the code. Anything
//   else (and | or % in a name) is written as %XX.
// - The check at the end catches a scan with characters lost or changed on the way from a
//   Bluetooth scanner, which could otherwise give a wrong weight.
// - The two random characters in the pallet number stop two devices that print in the same
//   second making the same number.
"use strict";

const PalletCode = (() => {
  const TYPE = "PLT1"; // change the number if the order or meaning of the fields changes
  const SYMBOLOGY_PREFIX = /^\](?:Q\d|C\d|d\d)/; // sent by some scanners before the data
  const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no I, O, 0 or 1: easily mixed up

  const escape = (text) => String(text ?? "").replace(/[^\x20-\x7e]|[|%]/gu, (c) =>
    [...new TextEncoder().encode(c)].map((b) => "%" + b.toString(16).toUpperCase().padStart(2, "0")).join(""));

  /** CRC-16 (CCITT) of plain text, as 4 hex digits. */
  function check(text) {
    let crc = 0xffff;
    for (const c of text) {
      crc ^= c.charCodeAt(0) << 8;
      for (let i = 0; i < 8; i++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
    }
    return crc.toString(16).toUpperCase().padStart(4, "0");
  }

  function newNumber(when = new Date()) {
    const p = (n) => String(n).padStart(2, "0");
    const random = () => LETTERS[Math.floor(Math.random() * LETTERS.length)];
    return p(when.getFullYear() % 100) + p(when.getMonth() + 1) + p(when.getDate()) + "-" +
      p(when.getHours()) + p(when.getMinutes()) + p(when.getSeconds()) + "-" + random() + random();
  }

  /** What the QR code holds for a pallet {number, product, weight, cartons, me, ed, arrival, eligibility}. */
  function encode(p) {
    const text = [TYPE, p.number, p.product, p.weight.toFixed(2), p.cartons, p.me, p.ed, p.arrival, p.eligibility]
      .map(escape).join("|");
    return `${text}|${check(text)}`;
  }

  const clean = (text) => text.trim().replace(SYMBOLOGY_PREFIX, "");

  /** The laptops' pallet barcode: PAL + date and time (12) + cartons (4) + weight x 100 (7).
   *  Product, ME, ED and eligibility aren't in it. */
  function readLaptopCode(text) {
    const m = /^PAL(\d{6})(\d{6})(\d{4})(\d{7})$/.exec(text);
    if (!m) return null;
    const [yy, mm, dd] = m[1].match(/\d\d/g);
    return {
      number: `${m[1]}-${m[2]}`, product: "", weight: Number(m[4]) / 100, cartons: Number(m[3]),
      me: "", ed: "", arrival: `20${yy}-${mm}-${dd}`, eligibility: "", fromLaptop: true,
    };
  }

  /**
   * Read a scanned code. Returns null if it isn't a pallet label, {pallet} if it is, or
   * {problem: true} if it's a pallet label that didn't come through properly. A carton
   * barcode never has a | in it, so a damaged pallet code is never taken for a carton.
   */
  function read(barcode) {
    const text = clean(barcode);
    const laptop = readLaptopCode(text);
    if (laptop) return laptop.cartons > 0 && laptop.weight > 0 ? { pallet: laptop } : { problem: true };
    if (!text.includes("|")) return null;
    const end = text.lastIndexOf("|");
    const parts = text.slice(0, end).split("|");
    if (parts[0] !== TYPE || parts.length !== 9 || check(text.slice(0, end)) !== text.slice(end + 1)) return { problem: true };
    try {
      const [, number, product, weight, cartons, me, ed, arrival, eligibility] = parts.map(decodeURIComponent);
      const pallet = { number, product, weight: Number(weight), cartons: Number(cartons), me, ed, arrival, eligibility };
      if (!(pallet.weight > 0) || !Number.isInteger(pallet.cartons) || pallet.cartons < 1) return { problem: true };
      return { pallet };
    } catch {
      return { problem: true };
    }
  }

  return { newNumber, encode, read };
})();

/** "2026-12-18" -> "18 Dec 2026" */
function fmtDay(day) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-NZ", { day: "numeric", month: "short", year: "numeric" });
}

// ------------------------------------------------------------------ the printed label
const LABEL_SIZES = {
  // A little shorter than the paper, so rounding can't push it onto a second page
  "100x150": { page: "100mm 150mm", width: "100mm", height: "149mm", ratio: "100 / 149" },
  a4: { page: "210mm 297mm", width: "210mm", height: "295mm", ratio: "210 / 295" },
};

/** The QR code as one SVG shape, so it prints sharp on any printer. */
function qrSvg(text) {
  const qr = qrcode(0, "M"); // 0: the smallest size that fits. M: still reads if 15% is damaged
  qr.addData(text, "Byte");
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 4; // the blank border scanners need
  let path = "";
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let run = 0;
      while (x + run < n && qr.isDark(y, x + run)) run++;
      if (run) path += `M${x + quiet} ${y + quiet}h${run}v1h-${run}z`;
      x += run;
    }
  }
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const size = n + quiet * 2;
  svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
  svg.setAttribute("shape-rendering", "crispEdges");
  svg.setAttribute("class", "label-qr");
  svg.innerHTML = `<rect width="${size}" height="${size}" fill="#fff"/><path fill="#000" d="${path}"/>`;
  return svg;
}

/**
 * The label. Sizes are in cqw (1% of the label's width), so the same label works at any
 * paper size and as the small preview on screen. Text that's too long is made smaller,
 * then goes onto two lines, and is never cut off: part of an ME number could look like a
 * different valid number.
 */
function buildLabel(pallet, size) {
  const { width, height, ratio } = LABEL_SIZES[size] || LABEL_SIZES["100x150"];
  const pen = document.createElement("canvas").getContext("2d");
  pen.font = "700 100px Arial, Helvetica, sans-serif";

  const value = (caption, text, room, biggest, smallest) => {
    const perUnit = (pen.measureText(text).width / 100) * 1.05; // width at font size 1
    let font = Math.min(biggest, room / perUnit);
    // Two lines: not quite half each, because lines don't break evenly
    if (font < smallest) font = Math.min(smallest, (room * 2 * 0.8) / perUnit);
    return el("div", { class: "label-field", style: `width:${room}cqw` },
      el("div", { class: "label-caption" }, caption),
      el("div", { class: "label-value", style: `font-size:${font.toFixed(2)}cqw` }, text));
  };
  const row = (...fields) => el("div", { class: "label-row" }, fields);

  return el("div", { class: "label", style: `--label-width:${width};--label-height:${height};--label-ratio:${ratio}` },
    el("div", { class: "label-inner" },
      el("div", { class: "label-header" }, el("b", {}, "INCOMING PALLET"), el("span", {}, pallet.number)),
      row(value("PRODUCT", pallet.product, 90, 13, 8)),
      row(value("TOTAL WEIGHT", `${fmtKg(pallet.weight)} kg`, 60, 11, 6), value("CARTONS", String(pallet.cartons), 26, 11, 6)),
      row(value("ME NUMBER", pallet.me || "–", 43, 6.5, 4.2), value("ED NUMBER", pallet.ed || "–", 43, 6.5, 4.2)),
      row(value("ELIGIBILITY", pallet.eligibility || "–", 90, 7, 4.5)),
      el("div", { class: "label-bottom" },
        qrSvg(PalletCode.encode(pallet)),
        el("div", { class: "label-side" },
          value("ARRIVED", fmtDay(pallet.arrival), 38, 6.5, 5),
          el("p", {}, "Scan the code to add the whole pallet."),
          el("p", {}, "Pallet split? Scan the cartons instead.")))));
}

/** Put the label on the (normally hidden) print page and open the device's print screen.
 *  It's left there afterwards: on Android the print screen is still reading it when
 *  window.print() returns. */
function printLabel(pallet, size) {
  $("print-label").replaceChildren(buildLabel(pallet, size));
  $("page-size").textContent = `@page { size: ${(LABEL_SIZES[size] || LABEL_SIZES["100x150"]).page}; margin: 0; }`;
  window.print();
}
