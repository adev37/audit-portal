const numeric = (field) => {
  const value = field?.normalizedValue ?? field?.value;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};
const scaled = (field, scale = 4) => {
  const raw = String(field?.normalizedValue ?? field?.value ?? "").trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(raw)) return null;
  const negative = raw.startsWith("-"); const [whole, fraction = ""] = raw.replace("-", "").split(".");
  const amount = BigInt(whole) * (10n ** BigInt(scale)) + BigInt((fraction + "0".repeat(scale)).slice(0, scale));
  return negative ? -amount : amount;
};
const outsideTolerance = (left, right, basis) => {
  if (left === null || right === null) return false;
  const difference = left > right ? left - right : right - left;
  const tolerance = (basis < 0n ? -basis : basis) / 100n;
  return difference > (tolerance > 200n ? tolerance : 200n);
};

const issue = (code, severity, message, fieldPaths = [], expectedValue, observedValue) => ({ code, severity, message, fieldPaths, expectedValue, observedValue });

export const validateExtractionDeterministically = (extraction) => {
  const issues = [...(extraction.validationIssues || [])];
  const subtotal = scaled(extraction.commonFields.subtotal);
  const tax = scaled(extraction.commonFields.taxAmount) || 0n;
  const discount = scaled(extraction.commonFields.discountAmount) || 0n;
  const total = scaled(extraction.commonFields.totalAmount);
  if (subtotal !== null && total !== null) {
    const expected = subtotal + tax - discount;
    if (outsideTolerance(expected, total, total)) issues.push(issue("TOTAL_MISMATCH", "high", "Subtotal, tax, discount, and total do not reconcile.", ["commonFields.subtotal", "commonFields.taxAmount", "commonFields.discountAmount", "commonFields.totalAmount"], String(expected), String(total)));
  }
  const lineTotal = extraction.lineItems.reduce((sum, row) => sum + (scaled(row.amount) || 0n), 0n);
  if (subtotal !== null && extraction.lineItems.length && outsideTolerance(lineTotal, subtotal, subtotal)) issues.push(issue("LINE_ITEM_SUBTOTAL_MISMATCH", "medium", "Line items do not reconcile with the document subtotal.", ["lineItems", "commonFields.subtotal"], String(subtotal), String(lineTotal)));
  extraction.lineItems.forEach((row, index) => {
    const quantity = scaled(row.quantity); const unitPrice = scaled(row.unitPrice); const amount = scaled(row.amount);
    if (quantity !== null && unitPrice !== null && amount !== null) {
      const expected = (quantity * unitPrice) / 10000n;
      if (outsideTolerance(expected, amount, amount)) issues.push(issue("LINE_ITEM_AMOUNT_MISMATCH", "medium", "Quantity multiplied by unit price does not match the line amount.", [`lineItems.${index}.quantity`, `lineItems.${index}.unitPrice`, `lineItems.${index}.amount`], String(expected), String(amount)));
    }
  });
  for (const [key, field] of Object.entries(extraction.commonFields)) {
    if (field.dataType === "date" && field.value && !/^\d{4}-\d{2}-\d{2}$/.test(String(field.normalizedValue || ""))) issues.push(issue("INVALID_DATE", "medium", `The ${key} value could not be normalized as a date.`, [`commonFields.${key}`], "YYYY-MM-DD", field.rawValue));
  }
  const effective = extraction.specializedFields.effectiveDate?.normalizedValue; const expiry = extraction.specializedFields.expiryDate?.normalizedValue;
  if (effective && expiry && expiry < effective) issues.push(issue("DATE_ORDER_INVALID", "high", "Expiry date precedes the effective date.", ["specializedFields.effectiveDate", "specializedFields.expiryDate"], `>= ${effective}`, expiry));
  const checkIn = extraction.specializedFields.checkInDate?.normalizedValue; const checkOut = extraction.specializedFields.checkOutDate?.normalizedValue;
  if (checkIn && checkOut && checkOut < checkIn) issues.push(issue("STAY_DATE_ORDER_INVALID", "high", "Check-out date precedes check-in date.", ["specializedFields.checkInDate", "specializedFields.checkOutDate"], `>= ${checkIn}`, checkOut));
  const gstin = extraction.specializedFields.gstin?.normalizedValue ?? extraction.specializedFields.gstin?.value;
  if (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(String(gstin).toUpperCase())) issues.push(issue("GSTIN_FORMAT_INVALID", "medium", "GSTIN format is invalid.", ["specializedFields.gstin"], "15-character GSTIN", gstin));
  return [...new Map(issues.map((entry) => [`${entry.code}:${entry.fieldPaths?.join(",")}`, entry])).values()].slice(0, 200);
};

export const calculateExtractionConfidence = ({ extraction, processingResult, unresolvedCount, validationIssues }) => {
  const fields = [];
  const add = (field) => field && field.value !== null && field.value !== undefined && fields.push(field);
  Object.values(extraction.commonFields).forEach(add); Object.values(extraction.specializedFields).forEach(add);
  extraction.lineItems.forEach((row) => Object.entries(row).filter(([key]) => key !== "evidenceReferences").forEach(([, field]) => add(field)));
  extraction.customFields.forEach((row) => add(row.field));
  const available = fields.map((field) => field.confidence).filter(Number.isFinite);
  const modelAndEvidence = available.length ? available.reduce((sum, value) => sum + value, 0) / available.length : 0;
  const ocr = Number(processingResult.overallConfidence || 0);
  const evidence = fields.length ? Math.max(0, 1 - unresolvedCount / fields.length) : 0;
  const critical = validationIssues.filter((entry) => ["high", "critical"].includes(entry.severity)).length;
  const validation = Math.max(0, 1 - critical * 0.2 - (validationIssues.length - critical) * 0.05);
  const overall = modelAndEvidence * 0.45 + ocr * 0.2 + evidence * 0.25 + validation * 0.1;
  return { overall: Number(overall.toFixed(4)), components: { modelAndEvidence: Number(modelAndEvidence.toFixed(4)), ocr, evidence: Number(evidence.toFixed(4)), validation: Number(validation.toFixed(4)) }, fieldCount: fields.length, unresolvedEvidenceCount: unresolvedCount };
};
