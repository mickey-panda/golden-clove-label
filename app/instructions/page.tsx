"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { jsPDF } from "jspdf";
import { INSTRUCTION_TEMPLATES } from "../../lib/instructions";
import { generateInstructionPdf, groupByBaseline, layoutInstructions, PlacedText } from "../../lib/instructionsPdf";

const PT = 1 / 72;

function InstructionLines({ lines }: { lines: PlacedText[] }) {
  return (
    <>
      {groupByBaseline(lines).map((row) => (
        <div
          key={row[0].y}
          className="absolute whitespace-pre text-black leading-none"
          style={{
            left: `${row[0].x}in`,
            top: `${row[0].y - row[0].size * PT * 0.8}in`,
            fontSize: `${row[0].size}pt`,
            fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
          }}
        >
          {row.map((word, i) => (
            <span
              key={i}
              style={{
                fontWeight: word.style === "bold" ? 700 : 400,
                fontStyle: word.style === "italic" ? "italic" : "normal",
                fontFamily: word.style === "hindi" ? '"NotoDevanagari", sans-serif' : undefined,
              }}
            >
              {i > 0 ? " " : ""}
              {word.text}
            </span>
          ))}
        </div>
      ))}
    </>
  );
}

export default function InstructionsPage() {
  const [selectedId, setSelectedId] = useState<string>(INSTRUCTION_TEMPLATES[0].id);
  const [pdfDoc, setPdfDoc] = useState<jsPDF | null>(null);
  const [lines, setLines] = useState<PlacedText[]>([]);

  const template = INSTRUCTION_TEMPLATES.find((t) => t.id === selectedId) ?? INSTRUCTION_TEMPLATES[0];

  useEffect(() => {
    let cancelled = false;
    layoutInstructions(template).then((result) => {
      if (!cancelled) setLines(result.lines);
    });
    return () => {
      cancelled = true;
    };
  }, [template]);

  const handleTemplateSelect = (id: string) => {
    setSelectedId(id);
    setPdfDoc(null);
  };

  const handleGenerate = async () => {
    setPdfDoc(await generateInstructionPdf(template));
  };

  const handleSave = () => {
    if (!pdfDoc) return;
    pdfDoc.save(`${template.fileName}.pdf`);
  };

  const handlePrint = () => {
    if (!pdfDoc) return;
    const blobUrl = pdfDoc.output("bloburl");
    const iframe = document.createElement("iframe");
    iframe.style.display = "none";
    iframe.src = blobUrl as unknown as string;
    document.body.appendChild(iframe);
    iframe.onload = () => {
      iframe.contentWindow?.print();
    };
  };

  return (
    <main className="min-h-screen flex flex-col lg:flex-row gap-8 p-6 bg-gray-100 text-gray-800">
      <div className="w-full lg:w-[380px] bg-white rounded-xl shadow-md border border-gray-200 p-6 space-y-4 self-start">
        <div>
          <Link href="/" className="text-xs font-semibold text-blue-600 hover:text-blue-800">← Back to labels</Link>
          <h1 className="text-xl font-bold tracking-tight text-gray-900 mt-1">Instruction Sheets</h1>
          <p className="text-xs text-gray-400 mt-0.5">4 × 6 in sheet, top half and upside-down bottom half for two packs</p>
        </div>

        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3">
          <label className="block text-xs font-bold text-emerald-800 uppercase mb-1">Select Instruction Sheet</label>
          <select
            value={selectedId}
            onChange={(e) => handleTemplateSelect(e.target.value)}
            className="w-full bg-white border border-emerald-300 text-gray-900 rounded-md px-2.5 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            {INSTRUCTION_TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        <button onClick={handleGenerate} className="w-full bg-green-600 hover:bg-green-700 text-white font-semibold py-2.5 rounded-lg transition-colors shadow-sm">
          Generate PDF
        </button>

        {pdfDoc && (
          <div className="flex gap-3 pt-2 border-t">
            <button onClick={handleSave} className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2.5 rounded-lg transition-colors shadow-sm">Save Local</button>
            <button onClick={handlePrint} className="flex-1 bg-orange-600 hover:bg-orange-700 text-white font-semibold py-2.5 rounded-lg transition-colors shadow-sm">Print Label</button>
          </div>
        )}
      </div>

      <div className="sticky top-8 flex-1 flex justify-center items-start overflow-auto p-2 bg-gray-50 rounded-xl border border-dashed border-gray-300">
        <div
          className="bg-white shadow-2xl relative select-none"
          style={{ width: "4in", height: "6in" }}
        >
          {/* Top half: normal orientation */}
          <div className="absolute inset-0" style={{ clipPath: "inset(0 0 50% 0)" }}>
            <InstructionLines lines={lines} />
          </div>
          {/* Bottom half: same content rotated 180° about the page centre */}
          <div className="absolute inset-0" style={{ clipPath: "inset(0 0 50% 0)", transform: "rotate(180deg)" }}>
            <InstructionLines lines={lines} />
          </div>
          {/* Cut line between the halves, matching the PDF */}
          <div
            className="absolute left-0 right-0 border-t border-dashed border-gray-500"
            style={{ top: "50%" }}
          />
        </div>
      </div>
    </main>
  );
}
