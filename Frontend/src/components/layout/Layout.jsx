
import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { useSelector } from 'react-redux';

import Sidebar from './Sidebar';
import Header from './Header';

export default function Layout() {
  const { user } = useSelector((state) => state.auth);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarMini, setSidebarMini] = useState(true);

  return (
   <div className="app-shell min-h-screen bg-slate-50 text-slate-900 transition-colors duration-300 dark:bg-slate-950 dark:text-slate-100">
      <Sidebar
        user={user}
        isOpen={sidebarOpen}
        isMini={sidebarMini}
        onToggleMini={() => setSidebarMini((mini) => !mini)}
        onClose={() => setSidebarOpen(false)}
      />

      <div
        className={`flex min-h-screen flex-col transition-[padding] duration-300 ${
          sidebarMini ? "lg:pl-20" : "lg:pl-60"
        }`}
      >
        <Header
          user={user}
          onMenuClick={() => setSidebarOpen((open) => !open)}
        />
        {/* <Header
          user={user}
          onMenuClick={() => setSidebarOpen((open) => !open)}
        /> */}

        <main className="app-main flex-1 bg-slate-50 p-4 transition-colors duration-300 dark:bg-slate-950 sm:p-5 lg:p-7">
          <div className="mx-auto w-full max-w-none">
            <Outlet />
          </div>
        </main>
        <footer className="shrink-0 border-t border-slate-200 bg-white/70 px-4 py-4 dark:border-slate-800 dark:bg-slate-950/70 sm:px-6 lg:px-7">
          <div className="flex flex-col items-center justify-between gap-2 text-center text-xs text-slate-500 dark:text-slate-400 sm:flex-row sm:text-left">
            <p>
              Copyright © 2026{" "}
              <a
                href="https://valasys.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-slate-700 transition-colors hover:text-orange-700 dark:text-slate-200 dark:hover:text-orange-400"
              >
                Valasys Media
              </a>
              . All rights reserved.
            </p>
            <p>
              Powered by{" "}
              <span className="font-bold tracking-wide text-orange-700 dark:text-orange-400">
                MIS
              </span>
            </p>
          </div>
        </footer>
      </div>
    </div>
  );
}
