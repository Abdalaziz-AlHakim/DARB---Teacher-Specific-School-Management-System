import { BrowserRouter, Navigate, Route, Routes, useParams, Link } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { ThemeAccessibilityProvider } from './context/ThemeAccessibilityContext';
import { LoginPage } from './pages/LoginPage';
import { TeacherPortal } from './pages/TeacherPortal';
import { HeadTeacherPortal } from './pages/HeadTeacherPortal';
import { StudentPortal } from './pages/StudentPortal';
import { AdminPortal } from './pages/AdminPortal';
import { AssessmentGradingPage } from './pages/AssessmentGradingPage';
import { FirstLoginPasswordScreen } from './components/FirstLoginPasswordModal';
import { RosterGrid } from './components/RosterGrid';
import { AppShell } from './components/AppShell';
import { SkeletonShimmer } from './components/States';

function SectionAttendanceRoute() {
  const { id, date, period } = useParams<{ id: string; date: string; period: string }>();
  const { user } = useAuth();
  const home = user?.role === 'head_teacher' ? '/department' : '/teacher';
  const sectionId = Number(id);
  const periodNo = Number(period);

  if (!sectionId || !date || !periodNo) {
    return <Navigate to={home} replace />;
  }

  return (
    <AppShell
      title="Session Attendance Roster"
      tabs={[]}
      activeTab=""
      onSelectTab={() => undefined}
    >
      <div className="space-y-4">
        <Link
          to={home}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:underline"
        >
          ← Back to Dashboard
        </Link>
        <RosterGrid sectionId={sectionId} date={date} periodNo={periodNo} />
      </div>
    </AppShell>
  );
}

function RoleRouter() {
  const { user, booting, markPasswordChanged } = useAuth();

  if (booting) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <SkeletonShimmer rows={3} />
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  if (user.mustChangePassword) {
    return <FirstLoginPasswordScreen onCompleted={markPasswordChanged} />;
  }

  const homeByRole = {
    admin: '/admin',
    head_teacher: '/department',
    teacher: '/teacher',
    student: '/me',
  }[user.role];

  return (
    <Routes>
      {user.role === 'teacher' && <Route path="/teacher" element={<TeacherPortal />} />}
      {user.role === 'teacher' && (
        <Route path="/sections/:sectionId/assessments/:assessmentId/grades" element={<AssessmentGradingPage />} />
      )}
      {user.role === 'head_teacher' && <Route path="/department" element={<HeadTeacherPortal />} />}
      {(user.role === 'teacher' || user.role === 'head_teacher') && (
        <Route path="/sections/:id/attendance/:date/:period" element={<SectionAttendanceRoute />} />
      )}
      {user.role === 'student' && <Route path="/me" element={<StudentPortal />} />}
      {user.role === 'admin' && <Route path="/admin" element={<AdminPortal />} />}
      <Route path="*" element={<Navigate to={homeByRole} replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ThemeAccessibilityProvider>
      <BrowserRouter>
        <AuthProvider>
          <RoleRouter />
        </AuthProvider>
      </BrowserRouter>
    </ThemeAccessibilityProvider>
  );
}
