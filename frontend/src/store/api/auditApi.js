import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import { API_BASE_URL } from "../../services/api";

const toQueryParams = (params = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== "")
  );

const withAuthHeaders = (headers) => {
  const token = localStorage.getItem("accessToken") || localStorage.getItem("token");
  if (token) headers.set("authorization", `Bearer ${token}`);
  return headers;
};

const downloadBlob = async (response) => response.blob();

export const auditApi = createApi({
  reducerPath: "auditApi",
  baseQuery: fetchBaseQuery({
    baseUrl: API_BASE_URL,
    credentials: "include",
    prepareHeaders: withAuthHeaders
  }),
  tagTypes: [
    "FinancialAudit",
    "LegalAudit",
    "ObjectionReport",
    "Policy",
    "AIProvider",
    "AIJob",
    "User",
    "Dashboard"
  ],
  endpoints: (builder) => ({
    getFinancialAudits: builder.query({
      query: (params = {}) => ({ url: "/financial-audits", params: toQueryParams(params) }),
      providesTags: (result) => [
        ...(result?.data || result?.audits || []).map((audit) => ({ type: "FinancialAudit", id: audit.auditId })),
        { type: "FinancialAudit", id: "LIST" }
      ]
    }),
    getFinancialAuditById: builder.query({
      query: (auditId) => `/financial-audits/${auditId}`,
      providesTags: (result, error, auditId) => [{ type: "FinancialAudit", id: auditId }]
    }),
    createFinancialAudit: builder.mutation({
      query: (body) => ({ url: "/financial-audits", method: "POST", body }),
      invalidatesTags: [
        { type: "FinancialAudit", id: "LIST" },
        { type: "Dashboard", id: "STATS" }
      ]
    }),
    updateFinancialAudit: builder.mutation({
      query: ({ auditId, ...body }) => ({ url: `/financial-audits/${auditId}`, method: "PUT", body }),
      invalidatesTags: (result, error, { auditId }) => [
        { type: "FinancialAudit", id: auditId },
        { type: "FinancialAudit", id: "LIST" },
        { type: "Dashboard", id: "STATS" }
      ]
    }),
    uploadFinancialDocuments: builder.mutation({
      query: ({ auditId, formData }) => ({ url: `/financial-audits/${auditId}/documents`, method: "POST", body: formData }),
      invalidatesTags: (result, error, { auditId }) => [
        { type: "FinancialAudit", id: auditId },
        { type: "FinancialAudit", id: "LIST" },
        { type: "Dashboard", id: "STATS" }
      ]
    }),
    runFinancialOcr: builder.mutation({
      query: ({ auditId, documentId }) => ({ url: `/financial-audits/${auditId}/documents/${documentId}`, method: "POST" }),
      invalidatesTags: (result, error, { auditId }) => [
        { type: "FinancialAudit", id: auditId },
        { type: "FinancialAudit", id: "LIST" },
        { type: "Dashboard", id: "STATS" }
      ]
    }),
    saveFinancialReview: builder.mutation({
      query: ({ auditId, extractedData }) => ({
        url: `/financial-audits/${auditId}`,
        method: "PUT",
        body: { extractedData, status: "Review Completed", reviewCompleted: true }
      }),
      invalidatesTags: (result, error, { auditId }) => [
        { type: "FinancialAudit", id: auditId },
        { type: "FinancialAudit", id: "LIST" },
        { type: "Dashboard", id: "STATS" }
      ]
    }),
    runFinancialRules: builder.mutation({
      query: (auditId) => ({ url: `/financial-audits/${auditId}/run-rules`, method: "POST" }),
      invalidatesTags: (result, error, auditId) => [
        { type: "FinancialAudit", id: auditId },
        { type: "FinancialAudit", id: "LIST" },
        { type: "ObjectionReport", id: "FINANCIAL_LIST" },
        { type: "ObjectionReport", id: `Financial-${auditId}` },
        { type: "Dashboard", id: "STATS" }
      ]
    }),
    downloadFinancialPdf: builder.query({
      query: (auditId) => ({ url: `/financial-audits/${auditId}/report/pdf`, responseHandler: downloadBlob }),
      providesTags: (result, error, auditId) => [
        { type: "FinancialAudit", id: auditId },
        { type: "Dashboard", id: "STATS" }
      ],
      async onQueryStarted(auditId, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled;
          dispatch(
            auditApi.util.invalidateTags([
              { type: "FinancialAudit", id: auditId },
              { type: "FinancialAudit", id: "LIST" },
              { type: "Dashboard", id: "STATS" }
            ])
          );
        } catch {
          // The query error itself is surfaced to the caller.
        }
      }
    }),
    downloadFinancialExcel: builder.query({
      query: (auditId) => ({ url: `/financial-audits/${auditId}/report/excel`, responseHandler: downloadBlob }),
      providesTags: (result, error, auditId) => [
        { type: "FinancialAudit", id: auditId },
        { type: "Dashboard", id: "STATS" }
      ],
      async onQueryStarted(auditId, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled;
          dispatch(
            auditApi.util.invalidateTags([
              { type: "FinancialAudit", id: auditId },
              { type: "FinancialAudit", id: "LIST" },
              { type: "Dashboard", id: "STATS" }
            ])
          );
        } catch {
          // The query error itself is surfaced to the caller.
        }
      }
    }),

    getLegalAudits: builder.query({
      query: (params = {}) => ({ url: "/legal-audits", params: toQueryParams(params) }),
      providesTags: (result) => [
        ...(result?.data || result?.audits || []).map((audit) => ({ type: "LegalAudit", id: audit.auditId })),
        { type: "LegalAudit", id: "LIST" }
      ]
    }),
    getLegalAuditById: builder.query({
      query: (auditId) => `/legal-audits/${auditId}`,
      providesTags: (result, error, auditId) => [{ type: "LegalAudit", id: auditId }]
    }),
    createLegalAudit: builder.mutation({
      query: (body) => ({ url: "/legal-audits", method: "POST", body }),
      invalidatesTags: [
        { type: "LegalAudit", id: "LIST" },
        { type: "Dashboard", id: "STATS" }
      ]
    }),
    updateLegalAudit: builder.mutation({
      query: ({ auditId, ...body }) => ({ url: `/legal-audits/${auditId}`, method: "PUT", body }),
      invalidatesTags: (result, error, { auditId }) => [
        { type: "LegalAudit", id: auditId },
        { type: "LegalAudit", id: "LIST" },
        { type: "Dashboard", id: "STATS" }
      ]
    }),
    uploadLegalDocuments: builder.mutation({
      query: ({ auditId, formData }) => ({ url: `/legal-audits/${auditId}/documents`, method: "POST", body: formData }),
      invalidatesTags: (result, error, { auditId }) => [
        { type: "LegalAudit", id: auditId },
        { type: "LegalAudit", id: "LIST" },
        { type: "Dashboard", id: "STATS" }
      ]
    }),
    runLegalOcr: builder.mutation({
      query: ({ auditId, documentId }) => ({ url: `/legal-audits/${auditId}/documents/${documentId}`, method: "POST" }),
      invalidatesTags: (result, error, { auditId }) => [
        { type: "LegalAudit", id: auditId },
        { type: "LegalAudit", id: "LIST" },
        { type: "Dashboard", id: "STATS" }
      ]
    }),
    saveLegalReview: builder.mutation({
      query: ({ auditId, extractedData }) => ({
        url: `/legal-audits/${auditId}`,
        method: "PUT",
        body: { extractedData, status: "Review Completed", reviewCompleted: true }
      }),
      invalidatesTags: (result, error, { auditId }) => [
        { type: "LegalAudit", id: auditId },
        { type: "LegalAudit", id: "LIST" },
        { type: "Dashboard", id: "STATS" }
      ]
    }),
    runLegalRules: builder.mutation({
      query: (auditId) => ({ url: `/legal-audits/${auditId}/run-rules`, method: "POST" }),
      invalidatesTags: (result, error, auditId) => [
        { type: "LegalAudit", id: auditId },
        { type: "LegalAudit", id: "LIST" },
        { type: "ObjectionReport", id: "LEGAL_LIST" },
        { type: "ObjectionReport", id: `Legal-${auditId}` },
        { type: "Dashboard", id: "STATS" }
      ]
    }),
    downloadLegalPdf: builder.query({
      query: (auditId) => ({ url: `/legal-audits/${auditId}/report/pdf`, responseHandler: downloadBlob }),
      providesTags: (result, error, auditId) => [
        { type: "LegalAudit", id: auditId },
        { type: "Dashboard", id: "STATS" }
      ],
      async onQueryStarted(auditId, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled;
          dispatch(
            auditApi.util.invalidateTags([
              { type: "LegalAudit", id: auditId },
              { type: "LegalAudit", id: "LIST" },
              { type: "Dashboard", id: "STATS" }
            ])
          );
        } catch {
          // The query error itself is surfaced to the caller.
        }
      }
    }),
    downloadLegalExcel: builder.query({
      query: (auditId) => ({ url: `/legal-audits/${auditId}/report/excel`, responseHandler: downloadBlob }),
      providesTags: (result, error, auditId) => [
        { type: "LegalAudit", id: auditId },
        { type: "Dashboard", id: "STATS" }
      ],
      async onQueryStarted(auditId, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled;
          dispatch(
            auditApi.util.invalidateTags([
              { type: "LegalAudit", id: auditId },
              { type: "LegalAudit", id: "LIST" },
              { type: "Dashboard", id: "STATS" }
            ])
          );
        } catch {
          // The query error itself is surfaced to the caller.
        }
      }
    }),

    getFinancialObjectionReports: builder.query({
      query: (params = {}) => ({ url: "/audits/objection-reports", params: toQueryParams({ ...params, type: "Financial" }) }),
      providesTags: [{ type: "ObjectionReport", id: "FINANCIAL_LIST" }]
    }),
    getFinancialObjectionReportByAuditId: builder.query({
      query: (auditId) => ({ url: `/audits/objection-reports/${auditId}`, params: { type: "Financial" } }),
      providesTags: (result, error, auditId) => [{ type: "ObjectionReport", id: `Financial-${auditId}` }]
    }),
    getLegalObjectionReports: builder.query({
      query: (params = {}) => ({ url: "/audits/objection-reports", params: toQueryParams({ ...params, type: "Legal" }) }),
      providesTags: [{ type: "ObjectionReport", id: "LEGAL_LIST" }]
    }),
    getLegalObjectionReportByAuditId: builder.query({
      query: (auditId) => ({ url: `/audits/objection-reports/${auditId}`, params: { type: "Legal" } }),
      providesTags: (result, error, auditId) => [{ type: "ObjectionReport", id: `Legal-${auditId}` }]
    }),

    getPolicies: builder.query({
      query: (params = {}) => ({ url: "/policies", params: toQueryParams(params) }),
      providesTags: (result) => [
        ...(result?.data || result?.policies || []).map((policy) => ({ type: "Policy", id: policy._id })),
        { type: "Policy", id: "LIST" }
      ]
    }),
    createPolicy: builder.mutation({
      query: (body) => ({ url: "/policies", method: "POST", body }),
      invalidatesTags: [{ type: "Policy", id: "LIST" }]
    }),
    updatePolicy: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/policies/${id}`, method: "PUT", body }),
      invalidatesTags: (result, error, { id }) => [
        { type: "Policy", id },
        { type: "Policy", id: "LIST" }
      ]
    }),
    deletePolicy: builder.mutation({
      query: (id) => ({ url: `/policies/${id}`, method: "DELETE" }),
      invalidatesTags: [{ type: "Policy", id: "LIST" }]
    }),

    getAIProviders: builder.query({
      query: () => "/ai-config/providers",
      providesTags: [{ type: "AIProvider", id: "LIST" }]
    }),
    getAIJobs: builder.query({
      query: (params = {}) => ({ url: "/ai-jobs/workflows", params: toQueryParams(params) }),
      providesTags: [{ type: "AIJob", id: "LIST" }]
    }),
    getUsers: builder.query({
      query: (params = {}) => ({ url: "/users", params: toQueryParams(params) }),
      providesTags: [{ type: "User", id: "LIST" }]
    }),
    getDashboardStats: builder.query({
      query: () => "/audits/stats",
      keepUnusedDataFor: 30,
      providesTags: [{ type: "Dashboard", id: "STATS" }]
    })
  })
});

export const {
  useGetFinancialAuditsQuery,
  useGetFinancialAuditByIdQuery,
  useCreateFinancialAuditMutation,
  useUpdateFinancialAuditMutation,
  useUploadFinancialDocumentsMutation,
  useRunFinancialOcrMutation,
  useSaveFinancialReviewMutation,
  useRunFinancialRulesMutation,
  useLazyDownloadFinancialPdfQuery,
  useLazyDownloadFinancialExcelQuery,
  useGetLegalAuditsQuery,
  useGetLegalAuditByIdQuery,
  useCreateLegalAuditMutation,
  useUpdateLegalAuditMutation,
  useUploadLegalDocumentsMutation,
  useRunLegalOcrMutation,
  useSaveLegalReviewMutation,
  useRunLegalRulesMutation,
  useLazyDownloadLegalPdfQuery,
  useLazyDownloadLegalExcelQuery,
  useGetFinancialObjectionReportsQuery,
  useGetFinancialObjectionReportByAuditIdQuery,
  useGetLegalObjectionReportsQuery,
  useGetLegalObjectionReportByAuditIdQuery,
  useGetPoliciesQuery,
  useCreatePolicyMutation,
  useUpdatePolicyMutation,
  useDeletePolicyMutation,
  useGetAIProvidersQuery,
  useGetAIJobsQuery,
  useGetUsersQuery,
  useGetDashboardStatsQuery
} = auditApi;
