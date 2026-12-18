import { PRODUCT_PRESETS } from "./productsData";

// "hindi" uses the bundled Devanagari font (public/fonts), since the built-in PDF fonts cannot draw it.
export type FontStyle = "bold" | "normal" | "italic" | "hindi";

export interface InstructionRun {
  text: string;
  style: FontStyle;
}

export interface InstructionStep {
  lead: string;
  body: string;
  tip?: string;
  hi: string;
  tipHi?: string;
}

export interface InstructionTemplate {
  id: string;
  name: string;
  fileName: string;
  title: string;
  steps: InstructionStep[];
}

export const INSTRUCTION_TEMPLATES: InstructionTemplate[] = [
  {
    id: "soft-multigrain-rotis",
    name: "Soft Multigrain Rotis",
    fileName: "soft_multigrain_rotis_instructions",
    title: "How to Make Soft Multigrain Rotis (No Breaking)",
    steps: [
      {
        lead: "Knead with warm water:",
        body: "Mix flour with warm water to make a soft dough.",
        tip: "Warm water stops cracks.",
        hi: "आटे में गुनगुना पानी मिलाकर नरम आटा गूंथ लें।",
        tipHi: "गुनगुने पानी से रोटी फटती नहीं है।",
      },
      {
        lead: "Rest 15 minutes:",
        body: "Cover and rest the dough so the grains absorb water.",
        hi: "आटे को ढककर छोड़ दें ताकि सभी अनाज अच्छी तरह पानी सोख लें।",
      },
      {
        lead: "Roll gently:",
        body: "Knead once more, then roll into medium-thick rotis.",
        tip: "Avoid rolling too thin.",
        hi: "आटे को एक बार फिर मसलें और हल्की मोटी रोटी बेलें।",
        tipHi: "ज़्यादा पतला न बेलें।",
      },
      {
        lead: "Cook on hot tawa:",
        body: "Flip when small bubbles appear. Press gently with a cloth to puff.",
        hi: "हल्के बुलबुले दिखने पर पलटें, और कपड़े से हल्का दबाकर फुलाएं।",
      },
      {
        lead: "Apply ghee:",
        body: "Brush with ghee while hot to keep soft.",
        hi: "रोटी को लंबे समय तक नरम रखने के लिए गरम-गरम पर घी लगाएं।",
      },
    ],
  },
];

// Full-page product label: Name, Ingredients, the instruction steps, then Use By and MRP.
export interface ProductLabelFields {
  name: string;
  ingredients: string[];
  useBy: string;
  mrp: string;
}

export interface ProductLabelTemplate {
  id: string;
  name: string;
  fileName: string;
  // productsData preset that seeds the editable fields.
  presetId: string;
  // INSTRUCTION_TEMPLATES entry printed in the instruction section.
  instructionId: string;
}

export const PRODUCT_LABEL_TEMPLATES: ProductLabelTemplate[] = [
  {
    id: "multigrain-label",
    name: "Multigrain",
    fileName: "multigrain_label",
    presetId: "multigrain-flour-1kg",
    instructionId: "soft-multigrain-rotis",
  },
  {
    id: "multigrain-soya-label",
    name: "Multigrain with Soyabean",
    fileName: "multigrain_with_soyabean_label",
    presetId: "multigrain-flour-with-soya-1kg",
    instructionId: "soft-multigrain-rotis",
  },
];

export function productLabelDefaults(template: ProductLabelTemplate): ProductLabelFields {
  const preset = PRODUCT_PRESETS.find((p) => p.id === template.presetId);
  if (!preset) throw new Error(`Unknown product preset: ${template.presetId}`);
  return {
    name: preset.displayName,
    ingredients: [...preset.ingredients],
    useBy: "",
    mrp: preset.mrp,
  };
}
