const emptyFinancialData = () => ({
  expenseStatementEntries: [],
  hotelDetails: [],
  fuelDetails: [],
  tollDetails: [],
  invoiceDetails: []
});

const emptyLegalData = () => ({
  contractDetails: [],
  clauseReview: [],
  licenseDetails: [],
  complianceDetails: [],
  litigationNotice: []
});

const normalize = (value) => String(value || "").replace(/\s+/g, " ").trim();

const lower = (value) => normalize(value).toLowerCase();

const findFirst = (text, patterns, fallback = "") => {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) return normalize(match[1]);
  }
  return fallback;
};

const findAmount = (text, patterns, fallback = "") => {
  const raw = findFirst(text, patterns, fallback);
  if (!raw) return "";
  return raw.replace(/[^\d.]/g, "");
};

const findDate = (text, patterns, fallback = "") => {
  const raw = findFirst(text, patterns, fallback);
  if (!raw) return "";

  const date = new Date(raw);
  if (!Number.isNaN(date.getTime())) return date.toISOString().slice(0, 10);
  return raw;
};

const includesAny = (text, terms) => terms.some((term) => lower(text).includes(term));

const yesNo = (text, presentTerms, absentTerms = []) => {
  const value = lower(text);
  if (absentTerms.some((term) => value.includes(term))) return "No";
  return presentTerms.some((term) => value.includes(term)) ? "Yes" : "No";
};

const firstLine = (text) => normalize(String(text || "").split(/\r?\n/).find((line) => normalize(line)) || "");

export const extractFinancialData = (ocrText = "", documentType = "") => {
  const text = String(ocrText || "");
  const type = lower(documentType);
  const data = emptyFinancialData();
  const amount = findAmount(text, [
    /(?:total|amount|invoice\s+amount|claimed\s+amount|grand\s+total)\s*[:\-]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i
  ]);

  if (includesAny(`${type} ${text}`, ["hotel", "check-in", "check in"])) {
    data.hotelDetails.push({
      hotelName: findFirst(text, [/hotel\s*(?:name)?\s*[:\-]\s*([^\n]+)/i], firstLine(text) || "Hotel"),
      invoiceNumber: findFirst(text, [/(?:invoice|bill)\s*(?:no|number|#)?\s*[:\-]\s*([A-Z0-9/-]+)/i]),
      checkInDate: findDate(text, [/(?:check[\s-]?in)\s*[:\-]\s*([A-Za-z0-9,/-]+)/i]),
      checkOutDate: findDate(text, [/(?:check[\s-]?out)\s*[:\-]\s*([A-Za-z0-9,/-]+)/i]),
      numberOfNights: findFirst(text, [/(?:nights?|no\.?\s*of\s*nights)\s*[:\-]\s*(\d+)/i], "1"),
      claimedAmount: amount,
      verifiedAmount: amount,
      gstNumber: findFirst(text, [/(?:gstin|gst\s*no)\s*[:\-]?\s*([0-9A-Z]{10,15})/i])
    });
  } else if (includesAny(`${type} ${text}`, ["fuel", "petrol", "diesel"])) {
    const quantity = findFirst(text, [/(?:litres?|ltr|quantity)\s*[:\-]?\s*([\d.]+)/i]);
    const rate = findAmount(text, [/(?:rate|price)\s*[:\-]?\s*(?:rs\.?|inr|₹)?\s*([\d.]+)/i]);
    const distance = findFirst(text, [/(?:distance|km)\s*[:\-]?\s*([\d.]+)/i]);

    data.fuelDetails.push({
      billDate: findDate(text, [/(?:date|bill\s*date)\s*[:\-]\s*([A-Za-z0-9,/-]+)/i]),
      fuelQuantity: quantity,
      fuelRate: rate,
      claimedAmount: amount,
      distanceKm: distance,
      mileage: quantity && distance ? String((Number(distance) / Math.max(Number(quantity), 1)).toFixed(2)) : ""
    });
  } else if (includesAny(`${type} ${text}`, ["toll", "fastag", "plaza"])) {
    data.tollDetails.push({
      tollDate: findDate(text, [/(?:date|toll\s*date)\s*[:\-]\s*([A-Za-z0-9,/-]+)/i]),
      plazaName: findFirst(text, [/(?:plaza|toll\s*plaza)\s*[:\-]\s*([^\n]+)/i], firstLine(text) || "Toll plaza"),
      claimedAmount: amount,
      verifiedAmount: amount
    });
  } else if (includesAny(`${type} ${text}`, ["invoice", "gstin", "vendor", "bill"])) {
    data.invoiceDetails.push({
      vendorName: findFirst(text, [/(?:vendor|supplier|billed\s*by)\s*[:\-]\s*([^\n]+)/i], firstLine(text) || "Vendor"),
      invoiceNumber: findFirst(text, [/(?:invoice|bill)\s*(?:no|number|#)?\s*[:\-]\s*([A-Z0-9/-]+)/i]),
      invoiceDate: findDate(text, [/(?:invoice\s*date|date)\s*[:\-]\s*([A-Za-z0-9,/-]+)/i]),
      gstin: findFirst(text, [/(?:gstin|gst\s*no)\s*[:\-]?\s*([0-9A-Z]{10,15})/i]),
      claimedAmount: amount,
      verifiedAmount: amount
    });
  } else {
    data.expenseStatementEntries.push({
      date: findDate(text, [/(?:date)\s*[:\-]\s*([A-Za-z0-9,/-]+)/i]),
      day: findFirst(text, [/(?:day)\s*[:\-]\s*(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)/i]),
      station: findFirst(text, [/(?:station|location|city)\s*[:\-]\s*([^\n]+)/i]),
      description: findFirst(text, [/(?:description|purpose)\s*[:\-]\s*([^\n]+)/i], firstLine(text) || "Extracted expense entry"),
      mode: findFirst(text, [/(?:mode|type)\s*[:\-]\s*(DA|FA|Fuel|Toll|Hotel|Invoice|Other)/i], "Other"),
      claimedAmount: amount,
      remarks: "Deterministic mock extraction from OCR text."
    });
  }

  return data;
};

export const extractLegalData = (ocrText = "", documentType = "") => {
  const text = String(ocrText || "");
  const type = lower(documentType);
  const data = emptyLegalData();

  if (includesAny(`${type} ${text}`, ["contract", "agreement", "party", "jurisdiction"])) {
    data.contractDetails.push({
      partyNames: findFirst(text, [/(?:between|parties|party\s*names)\s*[:\-]?\s*([^\n]+)/i], firstLine(text) || "Contract parties"),
      contractDate: findDate(text, [/(?:contract\s*date|agreement\s*date|date)\s*[:\-]\s*([A-Za-z0-9,/-]+)/i]),
      expiryDate: findDate(text, [/(?:expiry|expires|valid\s*until)\s*[:\-]\s*([A-Za-z0-9,/-]+)/i]),
      renewalDate: findDate(text, [/(?:renewal\s*date|renewal)\s*[:\-]\s*([A-Za-z0-9,/-]+)/i]),
      contractAmount: findAmount(text, [/(?:contract\s*amount|value|amount)\s*[:\-]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i]),
      jurisdiction: findFirst(text, [/(?:jurisdiction|governing\s*law)\s*[:\-]\s*([^\n]+)/i]),
      signatureFound: yesNo(text, ["signature", "signed"], ["unsigned", "signature missing"]),
      stampFound: yesNo(text, ["stamp", "stamped"], ["stamp missing", "unstamped"])
    });

    data.clauseReview.push({
      penaltyClausePresent: yesNo(text, ["penalty clause", "liquidated damages", "penalty"]),
      terminationClausePresent: yesNo(text, ["termination clause", "terminate", "termination"]),
      confidentialityClausePresent: yesNo(text, ["confidentiality", "non-disclosure", "nda"]),
      dataPrivacyClausePresent: yesNo(text, ["data privacy", "dpdp", "personal data", "privacy"]),
      disputeResolutionClausePresent: yesNo(text, ["dispute resolution", "arbitration", "mediation"])
    });
  } else if (includesAny(`${type} ${text}`, ["license", "licence", "issuing authority"])) {
    data.licenseDetails.push({
      licenseNumber: findFirst(text, [/(?:license|licence)\s*(?:no|number|#)?\s*[:\-]\s*([A-Z0-9/-]+)/i]),
      issueDate: findDate(text, [/(?:issue\s*date|issued\s*on)\s*[:\-]\s*([A-Za-z0-9,/-]+)/i]),
      expiryDate: findDate(text, [/(?:expiry|expires|valid\s*until)\s*[:\-]\s*([A-Za-z0-9,/-]+)/i]),
      issuingAuthority: findFirst(text, [/(?:issuing\s*authority|authority)\s*[:\-]\s*([^\n]+)/i]),
      renewalRequired: yesNo(text, ["renewal required", "renewal due", "expires"])
    });
  } else if (includesAny(`${type} ${text}`, ["compliance", "due date", "proof"])) {
    data.complianceDetails.push({
      complianceName: findFirst(text, [/(?:compliance|requirement)\s*[:\-]\s*([^\n]+)/i], firstLine(text) || "Compliance"),
      dueDate: findDate(text, [/(?:due\s*date|deadline)\s*[:\-]\s*([A-Za-z0-9,/-]+)/i]),
      completionDate: findDate(text, [/(?:completion\s*date|completed\s*on)\s*[:\-]\s*([A-Za-z0-9,/-]+)/i]),
      proofAvailable: yesNo(text, ["proof available", "proof attached", "evidence attached"]),
      status: findFirst(text, [/(?:status)\s*[:\-]\s*([^\n]+)/i], "Extracted")
    });
  } else if (includesAny(`${type} ${text}`, ["notice", "court", "hearing", "case number", "litigation"])) {
    data.litigationNotice.push({
      caseNumber: findFirst(text, [/(?:case\s*(?:no|number|#))\s*[:\-]\s*([A-Z0-9/-]+)/i]),
      courtName: findFirst(text, [/(?:court)\s*[:\-]\s*([^\n]+)/i]),
      noticeDate: findDate(text, [/(?:notice\s*date|date)\s*[:\-]\s*([A-Za-z0-9,/-]+)/i]),
      nextHearingDate: findDate(text, [/(?:next\s*hearing|hearing\s*date)\s*[:\-]\s*([A-Za-z0-9,/-]+)/i]),
      lawyerName: findFirst(text, [/(?:lawyer|advocate|counsel)\s*[:\-]\s*([^\n]+)/i]),
      currentStatus: findFirst(text, [/(?:status)\s*[:\-]\s*([^\n]+)/i], "Extracted")
    });
  } else {
    data.complianceDetails.push({
      complianceName: firstLine(text) || "Legal document review",
      dueDate: "",
      completionDate: "",
      proofAvailable: yesNo(text, ["proof", "evidence", "attached"]),
      status: "Extracted by deterministic mock parser"
    });
  }

  return data;
};
