import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './theme/ThemeContext';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { CandidateProvider } from './auth/CandidateContext';
import { RoleGuard } from './components/RoleGuard';
import { CandidateGuard } from './components/CandidateGuard';
import { StartScreen } from './pages/StartScreen';
import { OwnerLoginPage } from './pages/OwnerLoginPage';
import { OwnerPortalLayout } from './pages/OwnerPortalLayout';
import { OwnerOverviewPage } from './pages/owner/OwnerOverviewPage';
import { BatchesAndCodesPage } from './pages/owner/BatchesAndCodesPage';
import { UploadersPage } from './pages/owner/UploadersPage';
import { ContentPage } from './pages/owner/ContentPage';
import { ResultsWallEditorPage } from './pages/owner/ResultsWallEditorPage';
import { FeedbackCardsEditorPage } from './pages/owner/FeedbackCardsEditorPage';
import { DeletionRequestsPage } from './pages/owner/DeletionRequestsPage';
import { AuditLogPage } from './pages/owner/AuditLogPage';
import { OwnerAssignmentsPage } from './pages/owner/OwnerAssignmentsPage';
import { OwnerAssignmentReviewPage } from './pages/owner/OwnerAssignmentReviewPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { CandidateEntryPage } from './pages/candidate/CandidateEntryPage';
import { CandidateLayout } from './pages/candidate/CandidateLayout';
import { CandidateDashboardPage } from './pages/candidate/CandidateDashboardPage';
import { RecordingsPage } from './pages/candidate/RecordingsPage';
import { AssignmentsPage } from './pages/candidate/AssignmentsPage';
import { AboutAndLakshyaPage } from './pages/candidate/AboutAndLakshyaPage';
import { ResultsAndFeedbackPage } from './pages/candidate/ResultsAndFeedbackPage';
import { CandidateSettingsPage } from './pages/candidate/CandidateSettingsPage';
import { CurrentAffairsPage } from './pages/candidate/CurrentAffairsPage';
import { NotificationsPage } from './pages/candidate/NotificationsPage';
import { VideosManagerPage } from './pages/owner/VideosManagerPage';
import { CurrentAffairsEditorPage } from './pages/owner/CurrentAffairsEditorPage';
import { OwnerSettingsPage } from './pages/owner/OwnerSettingsPage';

// Lazy-load heavier modules (Leaflet, pdfjs-dist, practice runner) for faster mobile FCP
const StudentsPage = lazy(() =>
  import('./pages/owner/StudentsPage').then((m) => ({ default: m.StudentsPage }))
);
const OwnerPracticeTestsPage = lazy(() =>
  import('./pages/owner/OwnerPracticeTestsPage').then((m) => ({
    default: m.OwnerPracticeTestsPage,
  }))
);
const StudyMaterialPage = lazy(() =>
  import('./pages/candidate/StudyMaterialPage').then((m) => ({
    default: m.StudyMaterialPage,
  }))
);
const AssignmentDetailPage = lazy(() =>
  import('./pages/candidate/AssignmentDetailPage').then((m) => ({
    default: m.AssignmentDetailPage,
  }))
);
const PracticeTestsPage = lazy(() =>
  import('./pages/candidate/PracticeTestsPage').then((m) => ({
    default: m.PracticeTestsPage,
  }))
);
const PracticeTestRunnerPage = lazy(() =>
  import('./pages/candidate/PracticeTestRunnerPage').then((m) => ({
    default: m.PracticeTestRunnerPage,
  }))
);

const PageLoader: React.FC = () => (
  <div className="py-12 text-center text-xs text-tva-muted">Loading…</div>
);

const ReviewerGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { staff } = useAuth();
  if (
    staff?.role === 'owner' ||
    staff?.role === 'mentor' ||
    (staff?.role === 'uploader' && staff.can_review_submissions)
  ) {
    return <>{children}</>;
  }
  return <Navigate to="/owner/dashboard" replace />;
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <AuthProvider>
        <CandidateProvider>
          <BrowserRouter>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/" element={<StartScreen />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />

                {/* Candidate Flow & Area */}
                <Route path="/candidate" element={<CandidateEntryPage />} />
                <Route
                  path="/candidate"
                  element={
                    <CandidateGuard>
                      <CandidateLayout />
                    </CandidateGuard>
                  }
                >
                  <Route path="dashboard" element={<CandidateDashboardPage />} />
                  <Route path="recordings" element={<RecordingsPage />} />
                  <Route path="materials" element={<StudyMaterialPage />} />
                  <Route path="assignments" element={<AssignmentsPage />} />
                  <Route path="assignments/:id" element={<AssignmentDetailPage />} />
                  <Route path="practice" element={<PracticeTestsPage />} />
                  <Route path="practice/:id" element={<PracticeTestRunnerPage />} />
                  <Route path="current-affairs" element={<CurrentAffairsPage />} />
                  <Route path="notifications" element={<NotificationsPage />} />
                  <Route path="about" element={<AboutAndLakshyaPage />} />
                  <Route path="results" element={<ResultsAndFeedbackPage />} />
                  <Route path="settings" element={<CandidateSettingsPage />} />
                </Route>

                {/* Owner, Mentor & Uploader Portal */}
                <Route path="/owner" element={<OwnerLoginPage />} />
                <Route
                  path="/owner"
                  element={
                    <RoleGuard allowedRoles={['owner', 'mentor', 'uploader']}>
                      <OwnerPortalLayout />
                    </RoleGuard>
                  }
                >
                  <Route path="dashboard" element={<OwnerOverviewPage />} />
                  <Route path="content" element={<ContentPage />} />
                  <Route path="current-affairs" element={<CurrentAffairsEditorPage />} />
                  <Route path="practice" element={<OwnerPracticeTestsPage />} />
                  <Route
                    path="videos"
                    element={
                      <RoleGuard allowedRoles={['owner']}>
                        <VideosManagerPage />
                      </RoleGuard>
                    }
                  />
                  <Route
                    path="settings"
                    element={
                      <RoleGuard allowedRoles={['owner']}>
                        <OwnerSettingsPage />
                      </RoleGuard>
                    }
                  />
                  <Route
                    path="assignments"
                    element={
                      <ReviewerGuard>
                        <OwnerAssignmentsPage />
                      </ReviewerGuard>
                    }
                  />
                  <Route
                    path="assignments/:id"
                    element={
                      <ReviewerGuard>
                        <OwnerAssignmentReviewPage />
                      </ReviewerGuard>
                    }
                  />
                  <Route
                    path="batches"
                    element={
                      <RoleGuard allowedRoles={['owner']}>
                        <BatchesAndCodesPage />
                      </RoleGuard>
                    }
                  />
                  <Route
                    path="students"
                    element={
                      <RoleGuard allowedRoles={['owner']}>
                        <StudentsPage />
                      </RoleGuard>
                    }
                  />
                  <Route
                    path="results"
                    element={
                      <RoleGuard allowedRoles={['owner']}>
                        <ResultsWallEditorPage />
                      </RoleGuard>
                    }
                  />
                  <Route
                    path="feedback"
                    element={
                      <RoleGuard allowedRoles={['owner']}>
                        <FeedbackCardsEditorPage />
                      </RoleGuard>
                    }
                  />
                  <Route
                    path="uploaders"
                    element={
                      <RoleGuard allowedRoles={['owner']}>
                        <UploadersPage />
                      </RoleGuard>
                    }
                  />
                  <Route
                    path="deletions"
                    element={
                      <RoleGuard allowedRoles={['owner']}>
                        <DeletionRequestsPage />
                      </RoleGuard>
                    }
                  />
                  <Route
                    path="audit"
                    element={
                      <RoleGuard allowedRoles={['owner']}>
                        <AuditLogPage />
                      </RoleGuard>
                    }
                  />
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </CandidateProvider>
      </AuthProvider>
    </ThemeProvider>
  );
};

export default App;
