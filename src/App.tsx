import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, Film, Gauge, Keyboard } from 'lucide-react';
import type { ExportFileEntry, StudioTab } from './components/ControlPanel.tsx';
import { BirthdayWorkspace } from './modules/birthday/BirthdayWorkspace.tsx';
import { KeyboardWorkspace } from './modules/keyboard/KeyboardWorkspace.tsx';
import { ProgressWorkspace } from './modules/progress/ProgressWorkspace.tsx';

type ActiveModuleId = 'keyboard' | 'birthday' | 'progress';

const MODULE_STORAGE_KEY = 'tiktok-studio:active-module:v1';

function loadSavedModule(): ActiveModuleId {
  try {
    const raw = localStorage.getItem(MODULE_STORAGE_KEY);
    if (raw === 'birthday' || raw === 'keyboard' || raw === 'progress') return raw;
  } catch {
    // ignore
  }
  return 'keyboard';
}

export const App: React.FC = () => {
  const [activeModule, setActiveModule] = useState<ActiveModuleId>(() => loadSavedModule());
  const [keyboardTab, setKeyboardTab] = useState<StudioTab>('sequence');
  const [birthdayTab, setBirthdayTab] = useState<StudioTab>('sequence');
  const [progressTab, setProgressTab] = useState<StudioTab>('sequence');

  const [serverOnline, setServerOnline] = useState<boolean>(false);
  const [recentExports, setRecentExports] = useState<ExportFileEntry[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem(MODULE_STORAGE_KEY, activeModule);
    } catch {
      // ignore
    }
  }, [activeModule]);

  const refreshServerStatus = useCallback(async () => {
    try {
      const [hRes, eRes] = await Promise.all([fetch('/api/health'), fetch('/api/exports')]);
      if (hRes.ok) {
        const h = (await hRes.json()) as { ok: boolean };
        setServerOnline(Boolean(h.ok));
      } else {
        setServerOnline(false);
      }
      if (eRes.ok) {
        const e = (await eRes.json()) as { files: ExportFileEntry[] };
        setRecentExports(e.files ?? []);
      }
    } catch {
      setServerOnline(false);
    }
  }, []);

  useEffect(() => {
    void refreshServerStatus();
    const timer = window.setInterval(() => {
      void refreshServerStatus();
    }, 6000);
    return () => window.clearInterval(timer);
  }, [refreshServerStatus]);

  const handleHeaderExportClick = () => {
    if (activeModule === 'keyboard') {
      setKeyboardTab('export');
    } else if (activeModule === 'birthday') {
      setBirthdayTab('export');
    } else {
      setProgressTab('export');
    }
  };

  return (
    <div className="studio-shell">
      <header className="studio-header">
        <div className="brand-group">
          <div className="brand-badge">T</div>
          <div className="brand-title">TikTok 特效素材生成器</div>
        </div>

        <nav className="module-switcher" aria-label="特效模块切换">
          <button
            type="button"
            className={`module-switcher-btn ${activeModule === 'keyboard' ? 'active' : ''}`}
            onClick={() => setActiveModule('keyboard')}
          >
            <Keyboard size={14} />
            <span>悬浮键盘</span>
          </button>
          <button
            type="button"
            className={`module-switcher-btn ${activeModule === 'birthday' ? 'active' : ''}`}
            onClick={() => setActiveModule('birthday')}
          >
            <Calendar size={14} />
            <span>生日选择</span>
          </button>
          <button
            type="button"
            className={`module-switcher-btn ${activeModule === 'progress' ? 'active' : ''}`}
            onClick={() => setActiveModule('progress')}
          >
            <Gauge size={14} />
            <span>进度条</span>
          </button>
        </nav>

        <div className="header-status-group">
          <div className="pill-badge">
            <span className={`pill-dot ${serverOnline ? '' : 'offline'}`} />
            <span>{serverOnline ? '就绪' : '未连接'}</span>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleHeaderExportClick}
          >
            <Film size={14} /> 导出素材
          </button>
        </div>
      </header>

      {activeModule === 'keyboard' ? (
        <KeyboardWorkspace
          activeTab={keyboardTab}
          onTabChange={setKeyboardTab}
          serverOnline={serverOnline}
          recentExports={recentExports}
          onRefreshServerStatus={refreshServerStatus}
        />
      ) : activeModule === 'birthday' ? (
        <BirthdayWorkspace
          activeTab={birthdayTab}
          onTabChange={setBirthdayTab}
          serverOnline={serverOnline}
          recentExports={recentExports}
          onRefreshServerStatus={refreshServerStatus}
        />
      ) : (
        <ProgressWorkspace
          activeTab={progressTab}
          onTabChange={setProgressTab}
          serverOnline={serverOnline}
          recentExports={recentExports}
          onRefreshServerStatus={refreshServerStatus}
        />
      )}
    </div>
  );
};

export default App;
