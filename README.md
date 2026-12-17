# Pallet Scanner (Android)

The fuller Android version of Pallet Scanner: labels incoming pallets, and scans pallets or
cartons into the factory. It was made from **Pallet Scanner Lite** (`../android-lite`, batch
scanning only), which is separate: each has its own web address, settings and history, and
both can be on one device. A fix to shared parts (`gs1.js`, the camera) needs making in both.

It's a web app:
it's opened once from a web address in Chrome, installed to the home screen, and from
then on it opens and works like a normal app, **including with no network**.

It has two sections, chosen at the top of the screen. It always opens on **Into factory**.

## Incoming pallets

1. Choose the product and fill in the ME number, ED number and eligibility. The arrival
   date is filled in as today; it can be changed. These carry over to the next pallet.
2. Scan every carton on the pallet.
3. **Print label** shows the label to check, then opens the device's print screen.
4. Stick it on and press **Next pallet**. (**Change this pallet** goes back to fix a mistake;
   the corrected label keeps the same pallet number, so the old and new labels can't both
   be counted in a batch.)

The label shows the product, total weight, cartons, ME and ED numbers, eligibility and
arrival date, and a QR code holding all of them, so any device can read it. **Pallets aren't
recorded anywhere:** the label is the only record. Only the last label can be printed again,
from the device that made it.

The code's format is described at the top of `pallet.js`. It ends with a check, so a scan
that lost a character is refused instead of giving a wrong weight.

**Printing:** the device needs a printer Android can print to (Settings → Connected devices →
Printing, usually with the printer maker's print service app). The label fills
whatever paper is chosen in the print screen (a 100 × 150 mm label, A4, A5…). Print portrait,
at 100%, with no margins.

## Into factory

- Choose a dryer and product; the target weight is worked out automatically
  (product weight × dryer multiplier, rounded down, the same rule as the desktop program).
  Dryers limited to certain products only offer those products.
- Scan a **pallet label** to add the whole pallet (its weight, cartons, ME and ED numbers),
  or scan single cartons, in any mix. The same pallet is refused twice. If the pallet's
  product isn't the batch's, it asks first. The laptops' pallet labels work too; they don't
  hold ME/ED numbers, so the ones in the boxes are used.
- **If a pallet has been split, scan its cartons, not its label.** The label doesn't list the
  cartons, so the app can't tell if a carton was already counted with its pallet.
- Scan cartons with a scanner that acts as a keyboard (built-in scanner on a rugged device,
  or a Bluetooth scanner), or with the camera. Shows the total against the target:
  underweight / target reached / overweight.
- ME and ED numbers are typed (or scanned) into boxes on the batch screen. Each carton
  records the numbers in the boxes when it's scanned, the same as the laptops. The boxes
  keep their numbers for the next batch. If a carton is scanned while the cursor is still
  in an ME/ED box, it's added as a carton and the number is put back.
- Each carton in the list shows its ME and ED numbers. **Totals by ME/ED number** (cartons
  and weight for each combination) are shown as you go, worked out from the cartons on the
  list, so removing or clearing cartons takes them off. The row for the numbers in the boxes
  is marked with a blue bar.
- Duplicates are refused. Cartons can be removed by tapping them or by scanning them.
  Weights can be added by hand.
- **Finish batch** emails the batch automatically: one formatted email (result, batch
  details, the source breakdown and every carton, in tables) with two CSVs attached:
  - **Scan Summary** `<product> <date time>.csv`: one row per carton or whole pallet, the
    same columns as the laptops' CSV (a pallet's details are in the Item column);
  - **Source Breakdown** `<product> <date time>.csv`: cartons and weight for each ME/ED
    combination.

  The time is in the file names so two batches of the same product on one day don't
  overwrite each other. If there's no network, the batch waits and is sent as soon as the
  device is back online.
- Settings: products and their weights, dryers (multiplier and products), overweight
  allowance, device name, dark/light colours, and a **Send a test email** button.
- History of finished batches on that device, showing whether each was emailed, with
  **Send now** / **Email again**.

Not included (on purpose): a record of incoming pallets, PDF reports.
The laptops can't read this app's QR pallet labels.

## How the emails work

```
Android app  --(batch, over the internet)-->  Google Apps Script in a Gmail account
             --(email with 2 CSVs attached)--> your Outlook inbox
             --(Power Automate)-->             CSVs saved in OneDrive / SharePoint
```

A web app can't send email by itself, so a small script in a Gmail account does it.
The app sends the batch to the script's web address; the script checks a secret code and
emails it **only to the addresses written in the script** (so someone who found the
address couldn't use it to email anyone else). Power Automate then saves the attachments.

## Files

| File | What it does |
|---|---|
| `index.html`, `style.css` | The screens. Colours match the desktop program's `theme.py`. |
| `app.js` | Everything the app does: scanning, totals, settings, history, sending, camera. |
| `inbound.js` | The Incoming pallets section: the pallet's details, printing and reprinting. |
| `pallet.js` | What the pallet QR code holds (writing and reading it), and the printed label. |
| `qrcode.js` | Draws QR codes. Kazuhiko Arase's qrcode-generator 1.4.4 (MIT licence), unchanged. |
| `gs1.js` | Reads the weight from GS1-128 barcodes, and `calculateTargetWeight`. A port of `gs1.py`; keep the two in step. |
| `config.js` | The email script's web address and secret code. The same for every device. |
| `defaults.js` | **Starting settings for a new device only.** After that, settings live on each device. |
| `sw.js` | Service worker: keeps a copy of the app on the device so it works offline. |
| `manifest.webmanifest`, `icons/` | Lets Android install it with a name and icon. Icons are drawn by `setup/make_icon.py`. |
| `tests/test.html` | Automated checks (see Testing). Not uploaded to the web host. |

## 1. Emails

Nothing to set up: this app uses the same email script and Power Automate flow as Pallet
Scanner Lite (the address is in `config.js`). To change who gets the emails, see sections 1
and 2 of `../android-lite/README.md`. The emails' sender name is still "Pallet Scanner Lite",
which is set in that script.

## 2. Putting the app on a web host (once)

The app has to be on an **https://** web address: Android only allows installing apps
and using the camera from secure addresses. Any web host that serves plain files works.
Upload everything in this folder **except `tests/`**, to a **different
address from Lite** (e.g. its own GitHub repository), so it doesn't replace it:

- **Company website / IT:** ask for a folder such as `https://<company site>/scanner/`.
- **GitHub Pages** (free): put these files in a repository and turn on Pages. The files
  are public; that's acceptable (the secret code only stops strangers using the script,
  which can only email the addresses inside it), but a private host is better.
- **Netlify Drop** (free): drag the folder onto app.netlify.com/drop.

## 3. Setting up a device

1. Open the web address in **Chrome**.
2. Chrome menu (⋮) → **Add to Home screen** (or **Install app**).
3. Open it from the home screen. Go to **Settings → General**, fill in the **device name**
   (it's in the emails and the CSV file name), and press **Send a test email**.
4. Tap **Camera** once and allow camera access, if the camera will be used.

**Camera scanning** is slower than a scanner on purpose: a barcode only counts once it has
been read exactly the same three times (about half a second of holding still), its product
number's check digit must be right, and only the barcode inside the box is read. A barcode
stays ignored while it's in view, so it's never counted twice. If it won't read, use
**Zoom in** and hold the phone further back (phones can't focus closer than about 10 cm),
or **Light on** in dim areas.

**Zebra CS6080 scanners:** Settings → General shows Zebra's setup code. Scan it with the
scanner to put it on the right settings so it can connect (tap the code to make it bigger).
It's a copy of Zebra's code, square by square, including the hidden "reader programming"
flag that marks it as a settings code: if it ever needs changing, replace it the same way
rather than making a new code from its text.

**Hardware scanners** must be set to keyboard output and press **Enter** after each scan
(on Zebra devices: DataWedge → Keystroke output, with the Enter key added). The on-screen
keyboard stays hidden when the scan box is tapped, so it doesn't cover the screen.

## Updating

Copy the changed files to the web host. Devices download the new version in the
background the next time the app is opened, and use it the time after that: open the app,
close it, open it again. If files are added or removed, also change `CACHE` in `sw.js`
(e.g. `-v2` → `-v3`) and add new files to its `FILES` list.

`defaults.js` only affects devices that have never been set up. To change the targets on
devices already in use, change them in Settings on each device.

## Where the data is

Each device keeps its own settings, current batch and history (the last 200 batches) in
Chrome's storage for that web address. Nothing is shared between devices. **Uninstalling
the app or clearing Chrome's data for the site deletes them**, including batches still
waiting to be emailed (the History button shows "(n to send)" while any are waiting).

## Previewing changes

Double-click **`Preview.bat`**. It opens this folder's version of the app in the computer's
browser, so changes can be checked before they're pushed. Refresh the page (F5) to see new
changes; close the black window when finished. It has its own settings and batches, separate
from the real app's. Finishing a batch in it **does send a real email**.

(`Preview.bat` and `tests/preview_server.py` are kept on this computer only.)

## Testing

From this folder: `python -m http.server 8765 --bind 127.0.0.1`, then open
`http://127.0.0.1:8765/tests/test.html` in Chrome. It checks barcode reading, the target
weight rule and pallet codes, and drives the app: scans,
duplicates, removing, clear, finishing with and without network, the CSV, settings. It
wipes the app's saved data for that address, so it refuses to run anywhere except localhost.

To try the app on a computer, open `http://127.0.0.1:8765/` and type barcodes into the scan
box followed by Enter. Chrome's device toolbar (F12, then Ctrl+Shift+M) shows phone sizes.

Check by hand on a real device after changes: scanning with the scanner and the camera,
the Back gesture, printing a pallet label on
the real printer and scanning it into a batch, an email arriving with its CSV (and saved by Power Automate), finishing a
batch in flight mode then turning the network back on, and installing to the home screen.

Ideas for later: a PIN on Settings.
