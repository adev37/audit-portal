import mongoose from "mongoose";

const documentExtractionFieldCorrectionSchema = new mongoose.Schema(
  {
    extractionResultId: { type: mongoose.Schema.Types.ObjectId, ref: "DocumentExtractionResult", required: true, index: true },
    documentId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    fieldPath: { type: String, required: true, trim: true },
    action: { type: String, enum: ["correct_value", "mark_verified", "mark_not_present", "mark_unreadable", "mark_not_applicable", "add_custom_field", "remove_custom_field", "remove_line_item"], required: true },
    originalOcrValue: { type: mongoose.Schema.Types.Mixed, default: null },
    originalAiValue: { type: mongoose.Schema.Types.Mixed, default: null },
    correctedValue: { type: mongoose.Schema.Types.Mixed, default: null },
    correctionReason: { type: String, default: "", trim: true, maxlength: 1000 },
    sourceEvidence: { type: [mongoose.Schema.Types.Mixed], default: [] },
    verificationStatus: { type: String, enum: ["corrected", "verified", "not_present", "unreadable", "not_applicable", "removed"], required: true },
    baseRevision: { type: Number, required: true, min: 0 },
    resultRevision: { type: Number, required: true, min: 1 },
    correctedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    correctedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

documentExtractionFieldCorrectionSchema.index({ extractionResultId: 1, fieldPath: 1, createdAt: -1 });

export const DocumentExtractionFieldCorrection = mongoose.model("DocumentExtractionFieldCorrection", documentExtractionFieldCorrectionSchema);
