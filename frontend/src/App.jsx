import { Navigate, Route, Routes } from "react-router-dom";
import { DashboardLayout } from "./components/layout/DashboardLayout";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AgentWorkflowPage } from "./pages/AgentWorkflowPage";
import { AIProvidersPage } from "./pages/AIProvidersPage";
import { AuditListPage } from "./pages/AuditListPage";
import { DashboardPage } from "./pages/DashboardPage";
import { FinancialAuditDetailsPage } from "./pages/FinancialAuditDetailsPage";
import { FinancialObjectionReportDetailPage } from "./pages/FinancialObjectionReportDetailPage";
import { FinancialObjectionReportsPage } from "./pages/FinancialObjectionReportsPage";
import { LegalAuditDetailsPage } from "./pages/LegalAuditDetailsPage";
import { LoginPage } from "./pages/LoginPage";
import { NewAuditPage } from "./pages/NewAuditPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { ObjectionableDataPage } from "./pages/ObjectionableDataPage";
import { RulesDocumentsPage } from "./pages/RulesDocumentsPage";
import { UsersPage } from "./pages/UsersPage";

function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<DashboardLayout />}>
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/financial/new" element={<NewAuditPage type="Financial" />} />
          <Route path="/financial/reports" element={<AuditListPage type="Financial" />} />
          <Route path="/financial/reports/:auditId" element={<FinancialAuditDetailsPage />} />
          <Route path="/financial/objectionable-data" element={<FinancialObjectionReportsPage />} />
          <Route path="/financial/objectionable-data/:auditId" element={<FinancialObjectionReportDetailPage />} />
          <Route path="/financial/objection-reports" element={<FinancialObjectionReportsPage />} />
          <Route path="/financial/objection-reports/:auditId" element={<FinancialObjectionReportDetailPage />} />
          <Route path="/legal/new" element={<NewAuditPage type="Legal" />} />
          <Route path="/legal/reports" element={<AuditListPage type="Legal" />} />
          <Route path="/legal/reports/:auditId" element={<LegalAuditDetailsPage />} />
          <Route path="/legal/objectionable-data" element={<ObjectionableDataPage type="Legal" />} />
          <Route path="/legal/objectionable-data/:auditId" element={<ObjectionableDataPage type="Legal" />} />
          <Route path="/legal/objection-reports" element={<ObjectionableDataPage type="Legal" />} />
          <Route path="/legal/objection-reports/:auditId" element={<ObjectionableDataPage type="Legal" />} />
          <Route path="/rules/financial" element={<RulesDocumentsPage category="financialRules" />} />
          <Route path="/rules/legal" element={<RulesDocumentsPage category="legalRules" />} />
          <Route path="/rules/policy-framework" element={<RulesDocumentsPage category="policyFramework" />} />
          <Route path="/rules/document-types" element={<RulesDocumentsPage category="documentTypes" />} />
          <Route path="/agent-workflow" element={<AgentWorkflowPage />} />
          <Route path="/ai-providers" element={<AIProvidersPage />} />
          <Route path="/users" element={<UsersPage />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export default App;
