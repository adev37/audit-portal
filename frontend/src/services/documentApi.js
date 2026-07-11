import { api } from "./api";

const endpoint = (document, operation) => {
  if (!document?.accessId) throw new Error("This document does not have a secure access identifier.");
  return `/documents/${encodeURIComponent(document.accessId)}/${operation}`;
};

export const documentRequestError = (error, fallback = "Unable to access this document.") => {
  const status = error?.response?.status;
  if (status === 401) return "Your session has expired. Sign in again to access this document.";
  if (status === 403) return "You are not authorized to access this document.";
  if (status === 404) return "The document file could not be found.";
  return error?.response?.data?.message || error?.message || fallback;
};

export const fetchDocumentBlob = async (document, operation = "content") => {
  const response = await api.get(endpoint(document, operation), { responseType: "blob" });
  return response.data;
};

export const downloadDocument = async (document) => {
  const blob = await fetchDocumentBlob(document, "download");
  if (typeof window.URL?.createObjectURL !== "function") {
    throw new Error("This browser does not support secure Blob downloads.");
  }
  const objectUrl = window.URL.createObjectURL(blob);
  const link = window.document.createElement("a");
  link.href = objectUrl;
  link.download = document.originalFileName || document.fileName || "document";
  window.document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(objectUrl);
};
