<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Golden Clove Label Printer — Project Guide

## Purpose

A single-page Next.js app used by Golden Clove Spices to generate **4 in × 6 in** product labels as PDFs and print them on **thermal label printers**. The operator picks a product preset (or types values manually), edits the ingredients, net weight, MRP, and barcode, previews the label live, then saves or prints the PDF.

## Tech Stack

- Next.js 16.3.4 (App Router), React 19.2.8, TypeScript, Tailwind CSS v4 (via `@tailwindcss/postcss`)
- `jspdf` ^4 — builds the PDF (inches as units, portrait, page size `[4, 6]`)
- `jsbarcode` ^3 — renders CODE128 barcodes to canvas
- ESLint 9 with `eslint-config-next`
- Scripts: `npm run dev`, `npm run build`, `npm run start`, `npm run lint`

## File Map

| Path | Role |
| --- | --- |
| `app/page.tsx` | Client component: all form state, preset loading, barcode preview, PDF generate/save/print. |
| `app/layout.tsx` | Root layout; Geist fonts; page metadata ("Generate Item Labels"). |
| `app/globals.css` | Tailwind import and basic light/dark background variables. |
| `app/instructions/page.tsx` | Client page `/instructions`: grouped template selector (instruction sheets and product labels), editable label fields (Name, Ingredients chips, Use By, MRP), Generate/Save/Print buttons, and a rotated preview for sheets or a plain preview for labels. Linked from the landing page. |
| `components/LabelPreview.tsx` | Client component: HTML/CSS mock of the 4×6 label shown on screen (`#printable-area`). Must mirror `lib/pdf.ts`. |
| `lib/instructions.ts` | `INSTRUCTION_TEMPLATES` for sheets: `title`, `fileName`, and `steps` (`lead` bold, `body`, optional italic `tip`, Hindi `hi` line, optional Hindi `tipHi`). Also `PRODUCT_LABEL_TEMPLATES` and `productLabelDefaults`. |
| `lib/instructionsPdf.ts` | `layoutInstructions` and `layoutProductLabel`, `fitSteps`, `groupByBaseline`, `drawLines`, `generateInstructionPdf` (4×6 PDF, top half upright, bottom half rotated 180°, dashed cut line), and `generateProductLabelPdf` (full-page label). Hindi lines are rasterized to PNG. |
| `public/fonts/NotoSansDevanagari-Regular.ttf` | Noto Sans Devanagari (OFL). Used for Hindi preview text and for canvas measurement and rasterization. Loaded by the `NotoDevanagari` `@font-face` in `app/globals.css`. |
| `lib/pdf.ts` | `generateLabelPdf(...)`: draws the real label with jsPDF and returns the `jsPDF` doc. Browser-only (uses `document`). |
| `lib/layout.ts` | Shared constants: `PAGE`, `STATIC_TEXT`, `SECTIONS` (Y positions in inches), `CATALOG_COLUMNS` (product catalog groups). Source of truth for label geometry and fixed copy. |
| `lib/productsData.ts` | `ProductPreset` interface and `PRODUCT_PRESETS` array (~1,400 lines of data). |
| `README.md` | Default create-next-app README. Not project-specific. |
| `CLAUDE.md` | Contains only `@AGENTS.md` so Claude tooling reads this file. |

## Core Flow

1. User selects a preset from the **Load Catalog Preset** dropdown. `handleProductSelect` in `app/page.tsx` copies `ingredients`, `netWt`, `mrp`, `barcode`, `fileName`, and `displayName` into state and regenerates the barcode preview.
2. Ingredients are edited as a list (chips). `list.join(", ")` is what gets printed. An empty list is rejected on generate.
3. **Generate PDF Vector** validates that ingredients, net weight, MRP, and barcode are non-empty, then calls `generateLabelPdf` and stores the doc in state.
4. **Save Local** downloads `${fileName}.pdf`. **Print Label** opens the PDF blob in a hidden iframe and calls `contentWindow.print()`.
5. The on-screen preview updates on every keystroke from the same state (it does not use the PDF).

## Product Presets (`lib/productsData.ts`)

```ts
interface ProductPreset {
  id: string;          // unique slug, used as the dropdown value
  displayName: string; // shown in the dropdown and printed as the item name
  ingredients: string[];
  netWt: string;       // e.g. "250 g", "1 KG", "Each"; "" for Ceylon Cinnamon
  mrp: string;         // e.g. "135/-"
  barcode: string;     // CODE128 value, usually 12 digits
  fileName: string;    // default PDF filename (without .pdf)
}
```

- Entries are grouped roughly as: whole spices, powders, seeds, oils, and flours (the flours at the end use hyphenated `fileName` values, while the rest use underscores).
- Add a product by appending an object with a **unique `id`** and a **valid CODE128 barcode**. Keep `fileName` free of spaces and slashes (e.g. `Posto/Poppy` is already stored as `posto_poppy_seeds_100gms`).
- Prices and weights are business data. Do not change them without confirmation.

## Label Geometry (`lib/layout.ts`)

All units are inches. Page is `PAGE = { w: 4, h: 6 }`.

| Key | Y (in) | Content |
| --- | --- | --- |
| `header` / `brand` | 0.35 / 0.60 | "A Product Of" / "GOLDEN CLOVE" |
| `ruleY` | 0.72 | Rule under the brand |
| `companyInfo` | 0.88 | Two-line company address (`STATIC_TEXT.companyInfo`) |
| `itemName` | 1.22 | Product display name |
| `ingredients` | 1.40 | Start of "Ingredients :" line; wraps with `ingredientsLineHeight` 0.14 |
| catalog top | ≥ 2.05 | Computed: `max(2.05, lastIngredientY + 0.22)` |
| `footerRuleY` | 4.52 | Grey rule above footer |
| `footerLine1` / `footerLine2` | 4.68 / 4.84 | "Visit our website" and "Contact us" lines |
| `fssaiTop` | 4.96 | FSSAI box top border; height 0.20 |
| `barcodeTop` / `barcodeW` / `barcodeH` | 5.25 / 1.6 / 0.48 | Barcode box, left-aligned at 0.25 |
| `netWtY` / `mrpY` | 5.42 / 5.66 | Right-aligned net weight and MRP |

### Product catalog block

- `CATALOG_COLUMNS` defines groups with `title`, `items`, and `col` (1 = left at x 0.25, 2 = right at x 2.10).
- Font size and line heights are **scaled down automatically** if the catalog would overflow the space between `catalogTopY` and `footerRuleY - 0.06`. Changing the list length can change the rendered font size.
- The preview (`LabelPreview.tsx`) renders the same groups with Tailwind classes and does not auto-scale. Long lists may look different on screen than in the PDF.

### Ingredients wrapping (in `lib/pdf.ts`)

- "Ingredients :" is bold. The first line fills the remaining width after the prefix, word by word.
- Remaining words are wrapped with `splitTextToSize` across the full width and placed at `ingredientsLineHeight` steps.

## PDF Generation (`lib/pdf.ts`)

Drawing order: header → brand → rule → company info → item name → ingredients → "Our Range Of Products" heading with double rule → catalog columns → footer rule and contact lines → FSSAI box (italic blue "fssai" in Times, licence number `12025011000100`) → barcode (JsBarcode CODE128, 2.0 width, 70 height, scaled to fit the 1.6 × 0.48 in box) → Net Wt and MRP.

- Text uses `helvetica` (and `times` for the FSSAI mark). Font sizes are in points, as jsPDF handles them.
- The barcode is rendered to a canvas and embedded as a PNG via `doc.addImage`.
- `generateLabelPdf` returns the `jsPDF` instance; callers decide whether to save, print, or discard it.

## Instruction Sheets (`/instructions`)

- A second page for cooking instructions (for example "How to Make Soft Multigrain Rotis"), reached from the **Instruction Sheets →** link on the landing page. It uses the same 4 × 6 in size and a template selector.
- The PDF is split into two identical halves. The top half is upright. The bottom half is the same content drawn at `(PAGE.w - x, PAGE.h - y)` with `angle: 180`, so the sheet can be cut in the middle to make two packs. A grey dashed cut line is drawn at `y = 3 in` (`HALF_H`), and the preview has a matching dashed border at 50%.
- `layoutInstructions` tries scales from 1.0 down to 0.5 until the text fits within the 3 in half. Text is left-aligned only (no `align` option).
- Each step is `"N. lead:"` in bold, then the body, then an optional italic tip in parentheses. Words are wrapped greedily across the mixed styles.
- Each step also has a Hindi line (`hi`, optional `tipHi`) placed on its own row under the English text. Its `FontStyle` is `"hindi"`.
- Hindi is rasterized in the PDF. jsPDF cannot shape Devanagari (matras land in the wrong place), so `rasterizeHindiRow` draws each Hindi row to a 600 DPI transparent canvas with `NotoDevanagari` and adds it with `addImage` as a PNG. The bottom copy is rotated 180° in its canvas. English stays vector Helvetica.
- Hindi widths come from canvas `measureText` after `document.fonts.load`, so the layout matches the raster. Don't embed the Devanagari TTF in jsPDF. It has no shaping and produces broken glyphs.
- `createDoc` enables `compress: true`. Without it the PNG rows make the PDF about 6 MB; with it, about 160 KB.
- When changing the Hindi font, update both `globals.css` and `public/fonts/`. The preview, canvas measurement, and rasterization all depend on the same file.
- To add a sheet, append an entry to `INSTRUCTION_TEMPLATES` in `lib/instructions.ts`. The selector and PDF pick it up automatically.
- The preview groups words by baseline and renders each line as one no-wrap element, so spacing follows the browser font. Line breaks match the PDF, but glyph widths may differ slightly.
- `groupByBaseline` also starts a new row when the horizontal gap between words is at least `ROW_GAP_BREAK` (0.25 in). This keeps right-aligned footer items on their own row. Row keys in the preview must include `x`, because two rows can share a baseline.
- `fitSteps` is the shared step layout used by both sheets and labels. It tries the scales in `SCALES` and keeps the first that fits within the given limit, or the smallest.

## Product Labels (`/instructions`, full page)

- The page's dropdown has two groups. "Instruction sheets" are half-page two-pack sheets. "Product labels" are full-page 4 × 6 in labels: `PRODUCT_LABEL_TEMPLATES` in `lib/instructions.ts` ("Multigrain" and "Multigrain with Soyabean").
- Each label has `presetId` (a `PRODUCT_PRESETS` entry in `lib/productsData.ts`) and `instructionId` (the steps reused from `INSTRUCTION_TEMPLATES`, currently `soft-multigrain-rotis`).
- `productLabelDefaults` fills Name, Ingredients, and MRP from the preset. `useBy` starts empty. All four are editable in the page's form. Edit the preset to change the defaults.
- Label layout (`layoutProductLabel` in `lib/instructionsPdf.ts`): Name (bold 16 pt) at the top, then Ingredients (label bold 9 pt), then the instruction steps via `fitSteps` between them and the footer. The footer is on the bottom line: "Use By:" at the left and "MRP:" right-aligned, both 11 pt. An empty Use By draws `____________` so it can be written by hand.
- Labels are not mirrored and have no cut line. `generateProductLabelPdf` and the preview use one layer. Sheets keep the two-layer rotated layout.
- Shared drawing: `drawLines(doc, lines, rotated)` draws English as vector text and Hindi rows as rasterized PNGs. Both sheets and labels use it.
- The preview and PDF both come from `layoutProductLabel`, so editing a field re-runs layout. `pdfDoc` is cleared on every edit so a stale PDF is never printed.

## Barcode Preview (`app/page.tsx`)

- `updateBarcodePreview` renders a CODE128 canvas at height 55 and feeds the data URL to the on-screen preview.
- It runs inside `requestAnimationFrame`. Invalid values are logged and leave the previous preview in place.
- The PDF uses separate JsBarcode options (height 70, width 2.0, font 20). Keep the two visually consistent when changing either.

## Keeping Preview and PDF in Sync

`LabelPreview.tsx` duplicates the layout as HTML/CSS. When changing any of the following, update **both** `lib/pdf.ts` and `components/LabelPreview.tsx`:

- Any value in `SECTIONS` or `STATIC_TEXT` (the preview currently hard-codes some positions such as `top: 4.52in` and `4.94in`, so switch them to the shared constants if you touch them)
- Catalog groups or column placement
- Footer, FSSAI, barcode, and pricing positions
- Font sizes

Note: the preview's FSSAI row is at `4.94in` while the PDF uses `fssaiTop` 4.96 in. Align these if you change either.

## Printing Notes

- The label is designed for a 4 × 6 in thermal label roll. Printing uses the browser print dialog on a blob PDF, so the printer driver's scaling should be set to **100% / actual size** with no "fit to page" or margins.
- Operators select the thermal printer in the OS/browser dialog. The app does not talk to printers directly.

## Conventions and Gotchas

- `app/page.tsx` and `components/LabelPreview.tsx` are client components (`"use client"`). `lib/pdf.ts` uses `document`, so import it only from client code.
- Existing `// eslint-disable-next-line @typescript-eslint/no-explicit-any` in `pdf.ts` covers the `colTotals` object. Prefer a typed object instead of adding more `any`.
- The `FSSAI licence number` and company text are hard-coded in both `lib/layout.ts` and `LabelPreview.tsx` (the licence number also appears in `pdf.ts` directly). Prefer `STATIC_TEXT` / constants when changing them.
- The `Ceylon Cinnamon` preset has an empty `netWt`. The PDF then prints `Net Wt : ` with nothing after it. Confirm the intended value before changing it.
- Required-field validation in `handleGenerate` uses `alert`. Keep the same pattern unless the UI is reworked.
- The Next.js-managed block at the top of this file must stay in place.

## Making Changes

1. Product data: edit `lib/productsData.ts` only; keep the `ProductPreset` shape.
2. Label layout or copy: edit `lib/layout.ts` first, then mirror in `lib/pdf.ts` and `components/LabelPreview.tsx`.
3. Run `npm run lint` and `npm run build` before finishing. Visually check the preview and generate a PDF at 100% scale.
4. Keep the README out of project-specific changes unless the setup changes.
