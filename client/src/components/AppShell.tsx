import { useState, type ReactNode } from 'react';
import { LogOut, ShieldCheck, Moon, Sun, Accessibility } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useThemeAccessibility } from '../context/ThemeAccessibilityContext';
import { AccessibilityDrawer } from './AccessibilityDrawer';
import { AccountSecurityModal } from './AccountSecurityModal';

export interface NavTab {
  id: string;
  label: string;
}

const ROLE_CONFIG: Record<
  string,
  {
    label: string;
    pageBg: string;
    accentHex: string;
    headerTint: string;
    badgeBg: string;
    badgeText: string;
    tabActiveCls: string;
  }
> = {
  admin: {
    label: 'School Admin',
    pageBg: 'bg-slate-100',
    accentHex: '#10b981', // Emerald Green
    headerTint: 'linear-gradient(90deg, rgba(16,185,129,0.14) 0%, rgba(16,185,129,0.03) 55%, transparent 100%)',
    badgeBg: 'rgba(16, 185, 129, 0.16)',
    badgeText: '#059669',
    tabActiveCls: 'border-emerald-500 text-emerald-700',
  },
  head_teacher: {
    label: 'Head Teacher',
    pageBg: 'bg-slate-50',
    accentHex: '#9333ea', // Royal Purple
    headerTint: 'linear-gradient(90deg, rgba(147,51,234,0.14) 0%, rgba(147,51,234,0.03) 55%, transparent 100%)',
    badgeBg: 'rgba(147, 51, 234, 0.16)',
    badgeText: '#7e22ce',
    tabActiveCls: 'border-purple-500 text-purple-700',
  },
  teacher: {
    label: 'Teacher Cockpit',
    pageBg: 'bg-slate-50',
    accentHex: '#e11d48', // Crimson Red
    headerTint: 'linear-gradient(90deg, rgba(225,29,72,0.14) 0%, rgba(225,29,72,0.03) 55%, transparent 100%)',
    badgeBg: 'rgba(225, 29, 72, 0.16)',
    badgeText: '#be123c',
    tabActiveCls: 'border-rose-500 text-rose-700',
  },
  student: {
    label: 'Student Portal',
    pageBg: 'bg-[#fbfaf7]',
    accentHex: '#f59e0b', // Warm Amber / Orange
    headerTint: 'linear-gradient(90deg, rgba(245,158,11,0.16) 0%, rgba(245,158,11,0.04) 55%, transparent 100%)',
    badgeBg: 'rgba(245, 158, 11, 0.18)',
    badgeText: '#b45309',
    tabActiveCls: 'border-amber-500 text-amber-700',
  },
};

export function AppShell({
  title,
  tabs,
  activeTab,
  onSelectTab,
  children,
}: {
  title: string;
  tabs?: NavTab[];
  activeTab?: string;
  onSelectTab?: (id: string) => void;
  children: ReactNode;
}) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useThemeAccessibility();
  const [a11yOpen, setA11yOpen] = useState(false);
  const [securityOpen, setSecurityOpen] = useState(false);
  const themeRole = ROLE_CONFIG[user?.role ?? 'teacher'] ?? ROLE_CONFIG.teacher;

  return (
    <div className={`min-h-screen flex flex-col ${themeRole.pageBg}`}>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header
        className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur"
        style={{
          borderTop: `4px solid ${themeRole.accentHex}`,
          backgroundImage: themeRole.headerTint,
        }}
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/DARB-icon.png"
              alt="DARB emblem"
              className="h-10 w-10 rounded-xl object-cover shrink-0"
              style={{ border: `2px solid ${themeRole.accentHex}` }}
            />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900 tracking-tight">DARB</span>
                <span
                  className="rounded-full px-2.5 py-0.5 text-xs font-bold"
                  style={{
                    backgroundColor: themeRole.badgeBg,
                    color: theme === 'dark' ? themeRole.accentHex : themeRole.badgeText,
                    border: `1px solid ${themeRole.accentHex}`,
                  }}
                >
                  {themeRole.label}
                </span>
              </div>
              <p className="text-xs text-slate-500 hidden sm:block">{title}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
              className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-100 transition-colors"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-400" strokeWidth={1.75} />
              ) : (
                <Moon className="h-4 w-4 text-slate-700" strokeWidth={1.75} />
              )}
            </button>

            <button
              type="button"
              onClick={() => setSecurityOpen(true)}
              aria-label="Account security questions"
              title="Account Security Questions"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4 text-teal-700" strokeWidth={1.75} />
              <span className="hidden md:inline">Security</span>
            </button>

            <button
              type="button"
              onClick={() => setA11yOpen(true)}
              aria-label="Accessibility settings"
              title="Accessibility & Display"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <Accessibility className="h-4 w-4 text-teal-700" strokeWidth={1.75} aria-hidden="true" />
              <span className="hidden md:inline">Accessibility</span>
            </button>

            {user && (
              <div className="text-end hidden sm:block ms-1 me-1">
                <p className="text-sm font-medium text-slate-900">{user.displayName}</p>
                <p className="text-xs text-slate-500 tabular-nums">
                  {user.departmentName ?? user.studentCode ?? user.username}
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>

        {tabs && tabs.length > 0 && onSelectTab && (
          <nav
            aria-label="Workspace navigation"
            className="mx-auto max-w-7xl px-4 sm:px-6 flex gap-1 overflow-x-auto border-t border-slate-100"
          >
            {tabs.map((tab) => {
              const isActive = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  className={`whitespace-nowrap px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                    isActive
                      ? themeRole.tabActiveCls
                      : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        )}
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-6 outline-none">
        {children}
      </main>

      <footer className="no-print border-t border-slate-200 bg-white py-3 px-4 text-center text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-teal-700" strokeWidth={1.75} aria-hidden="true" />
          DARB · Transparent School Workflow &amp; Student-Support System
        </span>
      </footer>

      <AccessibilityDrawer open={a11yOpen} onClose={() => setA11yOpen(false)} />
      <AccountSecurityModal open={securityOpen} onClose={() => setSecurityOpen(false)} />
    </div>
  );
}
