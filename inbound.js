// The "Incoming pallets" section: scan the cartons on a pallet as it arrives, then print its
// label. The scan box, carton list and camera are shared with "Into factory" (see app.js);
// this file has the pallet's details, and printing.
//
// Pallets aren't recorded: once its label is on, the label is the record. The pallet being
// scanned is saved as it goes (so closing the app loses nothing), and the last label is
// kept so it can be printed again if it's damaged.
"use strict";

const OTHER_PRODUCT = "*other*"; // the "not in the list" choice; can't be a product name
const MAX_LABEL_TEXT = 60;       // longer than this wouldn't be readable on the label
const tidy = (text) => (text || "").replace(/\s+/g, " ").trim();
const today = () => stamp(nowIso()).slice(0, 10);

/** An empty pallet. Several pallets in a delivery are usually the same, so the details are
 *  carried over from the one before (they're all shown for checking before printing). */
function newPallet(previous = {}) {
  const sameDay = previous.arrivalSetOn === today();
  return {
    scans: [], removed: [],
    product: previous.product || "", otherProduct: previous.otherProduct || "",
    me: previous.me || "", ed: previous.ed || "", eligibility: previous.eligibility || "",
    // Only set if someone changes the date. Not carried into another day, or every later
    // pallet would quietly get an old date.
    arrival: sameDay ? previous.arrival : "", arrivalSetOn: sameDay ? previous.arrivalSetOn : "",
    number: "",   // given when the label is first printed, and kept if it's corrected
    label: null,  // the label just printed, until someone confirms it came out
  };
}

const savePallet = () => save(KEYS.pallet, state.pallet);
const palletProduct = (p) => tidy(p.product === OTHER_PRODUCT ? p.otherProduct : p.product);

function arrivalDate(p) {
  if (p.arrival && (p.scans.length || p.arrivalSetOn === today())) return p.arrival;
  return p.scans.length ? stamp(p.scans[0].at).slice(0, 10) : today(); // e.g. finished the next morning
}

function renderPalletDetails() {
  const p = state.pallet;
  const names = state.settings.products.map((x) => x.name)
    .sort((a, b) => a.localeCompare(b, "en-NZ", { sensitivity: "base" }));
  if (p.product && p.product !== OTHER_PRODUCT && !names.includes(p.product)) { // renamed or deleted in Settings
    p.otherProduct = p.product;
    p.product = OTHER_PRODUCT;
  }
  $("pallet-product").replaceChildren(
    el("option", { value: "", selected: !p.product }, "Choose the product…"),
    ...names.map((name) => el("option", { value: name, selected: name === p.product }, name)),
    el("option", { value: OTHER_PRODUCT, selected: p.product === OTHER_PRODUCT }, "Not in the list: type it"));
  $("pallet-other-field").hidden = p.product !== OTHER_PRODUCT;
  $("pallet-other").value = p.otherProduct;
  $("pallet-me").value = p.me;
  $("pallet-ed").value = p.ed;
  $("pallet-eligibility").value = p.eligibility;
  $("pallet-arrival").value = arrivalDate(p);
  $("eligibility-options").replaceChildren(...state.settings.eligibilities.map((value) => el("option", { value })));
  $("reprint-button").hidden = !state.lastLabel;
}

/** True (and asks about it) if this pallet's label has been printed but nobody has said it
 *  came out. Stops the next pallet's cartons going onto this one. */
function labelNeedsAnswer() {
  if (state.mode !== "inbound" || !state.pallet.label) return false;
  if (!dialogOpen()) askPrinted();
  return true;
}

async function printPallet() {
  if (labelNeedsAnswer()) return;
  const p = state.pallet;
  if (!p.scans.length) { showMessage("Scan the cartons on the pallet before printing its label."); return; }
  const label = {
    number: p.number || PalletCode.newNumber(),
    product: palletProduct(p), weight: batchTotal(p.scans), cartons: countCartons(p.scans),
    me: tidy(p.me), ed: tidy(p.ed), arrival: arrivalDate(p), eligibility: tidy(p.eligibility),
  };
  if (!label.product) { showMessage("Choose the product before printing the label."); return; }
  for (const [name, text] of [["product name", label.product], ["ME number", label.me], ["ED number", label.ed], ["eligibility", label.eligibility]]) {
    if (text.length > MAX_LABEL_TEXT) {
      showMessage(`The ${name} is too long for the label. Check it, and shorten it to ${MAX_LABEL_TEXT} characters or fewer.`);
      return;
    }
  }

  const missing = [!label.me && "ME number", !label.ed && "ED number", !label.eligibility && "eligibility"].filter(Boolean);
  const body = [el("div", { class: "label-preview" }, buildLabel(label, state.settings.labelSize))];
  if (missing.length) body.unshift(el("p", { class: "warning-text" }, `This label has no ${missing.join(" or ")}.`));
  if (!await confirmAction("Is this label right?", body, missing.length ? "Print anyway" : "Print label")) return;

  p.number = label.number;
  p.label = label;
  savePallet();
  state.lastLabel = label;
  save(KEYS.lastLabel, label);
  if (label.eligibility) { // offered as a suggestion next time, latest first
    const s = state.settings;
    s.eligibilities = [label.eligibility, ...s.eligibilities.filter((x) => !sameName(x, label.eligibility))].slice(0, 12);
    saveSettings();
  }
  setRemoveMode(false, false);
  printLabel(label, state.settings.labelSize);
  await askPrinted();
}

async function askPrinted() {
  const p = state.pallet;
  for (;;) {
    const answer = await openDialog({
      title: "Did the label print?",
      body: [
        el("p", {}, `${p.label.product}, ${fmtKg(p.label.weight)} kg, ${plural(p.label.cartons, "carton")}.`),
        el("p", {}, "Stick the label on the pallet, then press Next pallet."),
      ],
      buttons: [
        { label: "Change this pallet", value: "change" },
        { label: "Print again", value: "again" },
        { label: "Next pallet", value: "next", primary: true, class: "primary" },
      ],
    });
    if (answer === "again") { printLabel(p.label, state.settings.labelSize); continue; }
    if (answer === "next") {
      state.pallet = newPallet(p);
      savePallet();
      renderPalletDetails();
      renderBatch();
      showMessage("Ready for the next pallet. Check the details above, then scan its cartons.", false);
    } else if (answer === "change") {
      p.label = null;
      savePallet();
      showMessage("Make the change, then print a new label. Throw the old label away.", false);
    }
    return; // closed with Back: asked again at the next scan or button
  }
}

async function reprintLast() {
  const label = state.lastLabel;
  if (!label) return;
  const ok = await confirmAction("Print the last label again?", [
    el("p", {}, "Use this if the label was damaged or lost. Don't put it on a different pallet."),
    el("div", { class: "label-preview" }, buildLabel(label, state.settings.labelSize)),
  ], "Print again");
  if (ok) printLabel(label, state.settings.labelSize);
}

function setupInbound() {
  const p = () => state.pallet;
  $("pallet-product").addEventListener("change", (e) => {
    p().product = e.target.value;
    savePallet();
    renderPalletDetails();
    if (p().product === OTHER_PRODUCT) $("pallet-other").focus();
    else focusScan();
  });
  const boxes = [["pallet-other", "otherProduct", "pallet-me"], ["pallet-me", "me", "pallet-ed"],
    ["pallet-ed", "ed", "pallet-eligibility"], ["pallet-eligibility", "eligibility", null]];
  for (const [id, key, next] of boxes) {
    setupTextBox(id, next, (value) => { p()[key] = value; savePallet(); });
  }
  $("pallet-arrival").addEventListener("change", (e) => {
    p().arrival = e.target.value; // empty (cleared) goes back to the automatic date
    p().arrivalSetOn = e.target.value ? today() : "";
    savePallet();
    renderPalletDetails();
    focusScan();
  });
  $("print-button").addEventListener("click", printPallet);
  $("reprint-button").addEventListener("click", reprintLast);
  $("pallet-clear-button").addEventListener("click", clearBatch);
}
