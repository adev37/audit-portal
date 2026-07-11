export const logDocumentOperation = ({ req, auditId, documentId, operation, code = "DOCUMENT_OPERATION_OK" }) => {
  const entry = {
    event: "document_operation",
    requestId: req?.requestId || "",
    userId: req?.user?._id ? String(req.user._id) : "",
    auditId: auditId || "",
    documentId: documentId ? String(documentId) : "",
    operation,
    code
  };

  console.info(JSON.stringify(entry));
};
