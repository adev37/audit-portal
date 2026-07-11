import { api } from "./api";

const root = (document) => {
  if (!document?.accessId) throw new Error("This document does not have a secure access identifier.");
  return `/documents/${encodeURIComponent(document.accessId)}`;
};
export const extractionRequestError = (error, fallback = "Unable to extract this document.") => error?.response?.data?.message || error?.message || fallback;
export const classifyDocument = async (document, options = {}) => (await api.post(`${root(document)}/classify`, options)).data;
export const startDocumentExtraction = async (document, options = {}) => (await api.post(`${root(document)}/extract`, options)).data;
export const getDocumentExtraction = async (document) => (await api.get(`${root(document)}/extraction`)).data;
export const listDocumentExtractions = async (document, params = {}) => (await api.get(`${root(document)}/extraction/results`, { params })).data;
export const getExtractionJob = async (jobId) => (await api.get(`/document-extraction/jobs/${encodeURIComponent(jobId)}`)).data;
export const retryExtractionJob = async (jobId) => (await api.post(`/document-extraction/jobs/${encodeURIComponent(jobId)}/retry`)).data;
export const correctExtractionField = async (resultId, body) => (await api.post(`/document-extraction/results/${encodeURIComponent(resultId)}/corrections`, body)).data;
export const listExtractionCorrections = async (resultId) => (await api.get(`/document-extraction/results/${encodeURIComponent(resultId)}/corrections`)).data;

