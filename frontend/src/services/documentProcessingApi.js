import { api } from "./api";
import { documentRequestError } from "./documentApi";

const documentPath = (document, suffix = "processing") => {
  if (!document?.accessId) throw new Error("This document does not have a secure access identifier.");
  return `/documents/${encodeURIComponent(document.accessId)}/${suffix}`;
};

export const processingRequestError = (error, fallback = "Unable to process this document.") =>
  documentRequestError(error, fallback);

export const startDocumentProcessing = async (document, { force = false } = {}) =>
  (await api.post(documentPath(document, "process"), { force, processingVersion: "v2" })).data;

export const getDocumentProcessing = async (document) =>
  (await api.get(documentPath(document))).data;

export const getDocumentProcessingResults = async (document, params = {}) =>
  (await api.get(documentPath(document, "processing/results"), { params })).data;

export const getDocumentProcessingPages = async (document, params = {}) =>
  (await api.get(documentPath(document, "processing/pages"), { params })).data;

export const getDocumentProcessingJob = async (jobId) =>
  (await api.get(`/document-processing/jobs/${encodeURIComponent(jobId)}`)).data;

export const retryDocumentProcessingJob = async (jobId) =>
  (await api.post(`/document-processing/jobs/${encodeURIComponent(jobId)}/retry`)).data;
