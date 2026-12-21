import { useEffect } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";

import ApiLoader from "./components/ApiLoader";
import PageErrorBoundary from "./components/PageErrorBoundary";
import { can, fetchMe } from "./features/authSlice";
import ProtectedRoute from "./components/ProtectedRoute";
import Layout from "./components/layout/Layout";

import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Prospects from "./pages/Prospects/Prospects";
import ProspectDetails from "./pages/ProspectDetails";
import Companies from "./pages/Companies";
import CompanyDetails from "./pages/CompanyDetails";
import UserManager from "./pages/UserManager";
import DashboardProspects from "./pages/Prospects/Dashboard";
import NotificationPage from "./pages/NotificationPage";
import UserActivityPage from "./pages/UserActivityPage";
import RawDataPage from "./pages/RawDataPage";
import Cdqa, { Cd } from "./pages/Cdqa";
import Abm from "./pages/Abm";
import { ProductivityDashboard } from "./pages/ProductivityDashboard";
import ProductivityEmployeeDetails from "./pages/ProductivityEmployeeDetails";
import ProductivityAttendance from "./pages/ProductivityAttendance";
import ProductivityTargets from "./pages/ProductivityTargets";
import ProductivityPointSettings from "./pages/ProductivityPointSettings";
import ProductivityReports from "./pages/ProductivityReports";
import ProductivityDownloadReports from "./pages/ProductivityDownloadReports";
import ProductivityApprovals from "./pages/ProductivityApprovals";
import ProductivityAdjustmentRequests from "./pages/ProductivityAdjustmentRequests";
import SmeProductivity from "./pages/SmeProductivity";
import SmeCampaignHandoffPage from "./pages/SmeCampaignHandoffPage";
import SmeTeam from "./pages/SmeTeam";
import EmailMarketingProductivity from "./pages/EmailMarketingProductivity";
import QualityConsolePage from "./pages/QualityConsolePage";
import QualityManagementPage from "./pages/QualityManagementPage";
import QualityRectificationPage from "./pages/QualityRectificationPage";
import ResearchAnalystFeedbackPage from "./pages/ResearchAnalystFeedbackPage";

const getLandingPath = (user) => {
  const isStandardUser = user?.role?.name?.toLowerCase() === "user";
  const isQualityEmployee = ["Quality Analyst", "Senior Quality Analyst"].includes(
    user?.designation,
  ) || (
    user?.designation === "Assistant Manager – Quality" &&
    can(user, "qualityManagement", "team")
  );
  const routes = [
    ...(isQualityEmployee ? [["qualityManagement", "/quality-management"]] : []),
    ...(isStandardUser ? [["productivity", "/productivity/dashboard"]] : []),
    ["dashboard", "/dashboard"],
    ["prospect", "/prospects/viewall"],
    ["company", "/companies"],
    ["qualityConsole", "/quality-console"],
    ["cdqa", "/cdqa"],
    ["cd", "/cd"],
    ["abm", "/abm"],
    ...(!isStandardUser ? [["productivity", "/productivity/dashboard"]] : []),
    ["user", "/users"],
  ];
  return routes.find(([resource, _path, action = "view"]) =>
    can(user, resource, action),
  )?.[1] || "/dashboard";
};

export default function App() {
  const dispatch = useDispatch();
  const { initialized, user } = useSelector((state) => state.auth);

  useEffect(() => {
    dispatch(fetchMe());
  }, [dispatch]);

  if (!initialized) {
    return (
      <>
        <ApiLoader />
        <div className="flex min-h-screen items-center justify-center">
          Checking your session...
        </div>
      </>
    );
  }

  return (
    <>
      <ApiLoader />
      <Routes>
      {/* Login */}
      <Route
        path="/login"
        element={user ? <Navigate to={getLandingPath(user)} replace /> : <Login />}
      />

      {/* Shared layout */}
      <Route
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<Navigate to={getLandingPath(user)} replace />} />

        {/* Dashboard access is controlled by its permission. */}
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute resource="dashboard">
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route path="/notifications" element={<NotificationPage />} />
        {/* Permission-protected pages */}
        <Route
          path="/prospects/viewall"
          element={
            <ProtectedRoute resource="prospect">
              <PageErrorBoundary>
                <Prospects />
              </PageErrorBoundary>
            </ProtectedRoute>
          }
        />
        <Route
          path="/prospects/:prospectId"
          element={
            <ProtectedRoute resource="prospect">
              <ProspectDetails />
            </ProtectedRoute>
          }
        />
        <Route
          path="/prospects/raw"
          element={
            <ProtectedRoute resource="prospect">
              <RawDataPage resource="prospect" />
            </ProtectedRoute>
          }
        />

    <Route
    path="/user-activities"
    element={
      <ProtectedRoute resource="user">
        <UserActivityPage />
      </ProtectedRoute>
    }
  />

        <Route
          path="/prospects/dashbaord"
          element={
            <ProtectedRoute resource="prospect">
              <DashboardProspects />
            </ProtectedRoute>
          }
        />

        <Route
          path="/companies"
          element={
            <ProtectedRoute resource="company">
              <Companies />
            </ProtectedRoute>
          }
        />
        <Route
          path="/companies/:companyId"
          element={
            <ProtectedRoute resource="company">
              <CompanyDetails />
            </ProtectedRoute>
          }
        />
        <Route
          path="/companies/raw"
          element={
            <ProtectedRoute resource="company">
              <RawDataPage resource="company" />
            </ProtectedRoute>
          }
        />
        <Route
          path="/cdqa"
          element={
            <ProtectedRoute resource="cdqa">
              <Cdqa />
            </ProtectedRoute>
          }
        />
        <Route
          path="/cd"
          element={
            <ProtectedRoute resource="cd">
              <Cd />
            </ProtectedRoute>
          }
        />
        <Route
          path="/quality-console"
          element={
            <ProtectedRoute resource="qualityConsole">
              <QualityConsolePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/quality-management"
          element={
            <ProtectedRoute
              resource="qualityManagement"
              designations={[
                "Assistant Manager – Quality",
                "Quality Analyst",
                "Senior Quality Analyst",
              ]}
              teamPermissionDesignation="Assistant Manager – Quality"
              allowedRoles={["Admin"]}
            >
              <QualityManagementPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/quality-management/:tab"
          element={
            <ProtectedRoute
              resource="qualityManagement"
              designations={[
                "Assistant Manager – Quality",
                "Quality Analyst",
                "Senior Quality Analyst",
              ]}
              teamPermissionDesignation="Assistant Manager – Quality"
              allowedRoles={["Admin"]}
            >
              <QualityManagementPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/ra-feedback"
          element={
            <ProtectedRoute
              departments={["Operation"]}
            >
              <ResearchAnalystFeedbackPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/quality-rectification"
          element={
            <ProtectedRoute
              designations={[
                "Assistant Manager – Quality",
                "Quality Analyst",
                "Senior Quality Analyst",
              ]}
              departments={["Operation"]}
              allowedRoles={["Admin"]}
            >
              <QualityRectificationPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/abm"
          element={
            <ProtectedRoute resource="abm">
              <Abm />
            </ProtectedRoute>
          }
        />
        <Route
          path="/productivity/dashboard"
          element={
            <ProtectedRoute resource="productivity">
              <ProductivityDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/productivity/employee/:employeeId"
          element={
            <ProtectedRoute resource="productivity">
              <ProductivityEmployeeDetails />
            </ProtectedRoute>
          }
        />
        <Route
          path="/productivity/attendance"
          element={
            <ProtectedRoute resource="productivity">
              <ProductivityAttendance />
            </ProtectedRoute>
          }
        />
        <Route
          path="/productivity/targets"
          element={
            <ProtectedRoute resource="productivity">
              <ProductivityTargets />
            </ProtectedRoute>
          }
        />
        <Route
          path="/productivity/point-settings"
          element={
            <ProtectedRoute resource="productivity">
              <ProductivityPointSettings />
            </ProtectedRoute>
          }
        />
        <Route
          path="/productivity/email-marketing"
          element={
            <ProtectedRoute resource="productivity">
              <EmailMarketingProductivity />
            </ProtectedRoute>
          }
        />
        <Route
          path="/productivity/adjustments"
          element={
            <ProtectedRoute>
              <ProductivityAdjustmentRequests />
            </ProtectedRoute>
          }
        />
        <Route
          path="/productivity/sme"
          element={
            <ProtectedRoute resource="productivity">
              <SmeProductivity />
            </ProtectedRoute>
          }
        />
        <Route
          path="/productivity/sme/campaign-handoffs"
          element={
            <ProtectedRoute
              resource="productivity"
              designations={["Subject Matter Expert (SME)"]}
            >
              <SmeCampaignHandoffPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/productivity/sme/team"
          element={
            <ProtectedRoute resource="productivity">
              <SmeTeam />
            </ProtectedRoute>
          }
        />
        <Route
          path="/productivity/reviews"
          element={
            <ProtectedRoute resource="productivity">
              <ProductivityApprovals />
            </ProtectedRoute>
          }
        />
        <Route
          path="/productivity/reports/monthly"
          element={
            <ProtectedRoute resource="productivity">
              <ProductivityReports />
            </ProtectedRoute>
          }
        />
        <Route
          path="/productivity/reports/employees"
          element={
            <ProtectedRoute resource="productivity">
              <ProductivityReports mode="yearly" />
            </ProtectedRoute>
          }
        />
        <Route
          path="/productivity/reports/kpi"
          element={
            <ProtectedRoute resource="productivity">
              <ProductivityDownloadReports reportType="kpi" />
            </ProtectedRoute>
          }
        />
        <Route
          path="/productivity/reports/incentive"
          element={
            <ProtectedRoute resource="productivity">
              <ProductivityDownloadReports reportType="incentive" />
            </ProtectedRoute>
          }
        />
        <Route
          path="/productivity/reports/download"
          element={
            <ProtectedRoute resource="productivity">
              <ProductivityDownloadReports reportType="productivity" />
            </ProtectedRoute>
          }
        />

        <Route
          path="/users"
          element={
            <ProtectedRoute resource="user">
              <UserManager />
            </ProtectedRoute>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
