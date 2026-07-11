const normalize = (value) => String(value || "").normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();

const boxInside = (box, page) => box && box.x >= 0 && box.y >= 0 && box.width >= 0 && box.height >= 0 && box.x + box.width <= page.width + 1 && box.y + box.height <= page.height + 1;
const similarity = (left, right) => {
  const a = new Set(normalize(left).split(" ").filter(Boolean)); const b = new Set(normalize(right).split(" ").filter(Boolean));
  if (!a.size || !b.size) return 0;
  const overlap = [...a].filter((token) => b.has(token)).length;
  return overlap / Math.max(a.size, b.size);
};

const locateReference = (reference, pagesByNumber) => {
  const page = pagesByNumber.get(Number(reference.pageNumber));
  if (!page) return { pageNumber: Number(reference.pageNumber), text: String(reference.text || "").slice(0, 1000), boundingBox: null, evidenceStatus: "unresolved", source: "model_quote", verified: false };
  const needle = normalize(reference.text);
  if (!needle) return { pageNumber: page.pageNumber, text: "", boundingBox: null, evidenceStatus: "unresolved", source: "model_quote", verified: false };
  const pageText = normalize(page.text);
  const exactPageMatch = pageText.includes(needle);
  const candidates = [...(page.words || []), ...(page.blocks || [])];
  const matching = candidates.find((item) => normalize(item.text) === needle || normalize(item.text).includes(needle) || needle.includes(normalize(item.text))) || candidates.find((item) => similarity(item.text, reference.text) >= 0.8);
  if (!exactPageMatch && !matching) return { pageNumber: page.pageNumber, text: String(reference.text).slice(0, 1000), boundingBox: null, evidenceStatus: "unresolved", source: "model_quote", verified: false };
  const boundingBox = matching?.boundingBox && boxInside(matching.boundingBox, page) ? matching.boundingBox : null;
  const exact = exactPageMatch || normalize(matching?.text) === needle;
  return { pageNumber: page.pageNumber, text: String(reference.text).slice(0, 1000), boundingBox, evidenceStatus: exact ? "exact" : "fuzzy", source: matching ? "ocr_evidence" : "page_text", verified: true };
};

const linkField = (field, pagesByNumber, unresolved) => {
  if (!field) return field;
  const references = (field.evidenceReferences || []).map((ref) => locateReference(ref, pagesByNumber));
  const verifiedReferences = references.filter((reference) => reference.verified);
  const hasValue = field.value !== null && field.value !== undefined && String(field.value).trim() !== "";
  if (hasValue && verifiedReferences.length === 0) {
    unresolved.count += 1;
    return { ...field, confidence: field.confidence == null ? null : Math.min(field.confidence, 0.49), confidenceSource: "model", status: field.status === "extracted" ? "ambiguous" : field.status, evidenceReferences: references, warnings: [...new Set([...(field.warnings || []), "No matching OCR evidence was found."])] };
  }
  const evidenceConfidence = verifiedReferences.some((reference) => reference.evidenceStatus === "exact") ? 1 : verifiedReferences.length ? 0.8 : 0;
  const modelConfidence = field.confidence;
  return { ...field, confidence: modelConfidence == null ? evidenceConfidence : Math.min(1, modelConfidence * 0.7 + evidenceConfidence * 0.3), confidenceSource: verifiedReferences.length ? "ai_and_evidence" : field.confidenceSource, evidenceReferences: references };
};

const mapObject = (object, pages, unresolved) => Object.fromEntries(Object.entries(object || {}).map(([key, field]) => [key, linkField(field, pages, unresolved)]));
const mapNamed = (rows, pages, unresolved) => (rows || []).map((row) => ({ ...row, field: linkField(row.field, pages, unresolved) }));

export const linkExtractionEvidence = ({ extraction, pages }) => {
  const byNumber = new Map(pages.map((page) => [page.pageNumber, page]));
  const unresolved = { count: 0 };
  const linked = {
    ...extraction,
    commonFields: mapObject(extraction.commonFields, byNumber, unresolved),
    specializedFields: mapObject(extraction.specializedFields, byNumber, unresolved),
    lineItems: extraction.lineItems.map((row) => ({
      ...row,
      ...Object.fromEntries(Object.entries(row).filter(([key]) => key !== "evidenceReferences").map(([key, field]) => [key, linkField(field, byNumber, unresolved)])),
      evidenceReferences: (row.evidenceReferences || []).map((ref) => locateReference(ref, byNumber)).filter(Boolean)
    })),
    customFields: extraction.customFields.map((row) => ({ ...row, field: linkField(row.field, byNumber, unresolved) })),
    parties: mapNamed(extraction.parties, byNumber, unresolved), dates: mapNamed(extraction.dates, byNumber, unresolved),
    amounts: mapNamed(extraction.amounts, byNumber, unresolved), references: mapNamed(extraction.references, byNumber, unresolved)
  };
  return { extraction: linked, unresolvedCount: unresolved.count };
};
