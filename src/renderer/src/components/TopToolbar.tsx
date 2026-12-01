import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  Command,
  FileUp,
  FolderKanban,
  FolderOpen,
  Globe,
  Loader2,
  Maximize2,
  Pencil,
  Plus,
  SaveAll,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
  Unplug
} from 'lucide-react';
import type { ThemeId } from '@shared/types';
import { useIdeStore } from '../store/useIdeStore';
import { DynamicIsland } from './DynamicIsland';
import { HmwLogo } from './HmwLogo';

export const TopToolbar: React.FC = () => {
  const {
    theme,
    setTheme,
    projects,
    activeProjectId,
    switchingProjectId,
    projectSwitchingStatus,
    localTreeLoading,
    setProjectModalOpen,
    openSavedProject,
    openProjectFromFile,
    quickSaveActiveProject,
    openWorkspaceFolder,
    workspacePath,
    connections,
    selectedConnectionId,
    remoteLoading,
    remoteLoadingLabel,
    remoteConnectionStatus,
    selectConnection,
    openConnectionModal,
    setSyncModalOpen,
    focusRemoteBrowser,
    saveAllTabs,
    tabs,
    previewOpen,
    togglePreviewPane,
    bottomPanelOpen,
    setBottomPanel,
    activeSidebar,
    setActiveSidebar,
    setPaletteMode,
    setAuditModalOpen,
    setSecurityScannerModalOpen,
    docsModalOpen,
    setDocsModalOpen
  } = useIdeStore();

  const [openMenu, setOpenMenu] = useState<'none' | 'projects' | 'remote'>('none');
  const [projFilter, setProjFilter] = useState('');
  const leftMenusRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (openMenu === 'none') return;
    const onDocClick = (e: MouseEvent): void => {
      if (leftMenusRef.current && !leftMenusRef.current.contains(e.target as Node)) {
        setOpenMenu('none');
      }
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpenMenu('none');
    };
    window.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  const hasDirtyTabs = tabs.some((t) => t.content !== t.savedContent);
  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;
  const activeConn = connections.find((c) => c.id === selectedConnectionId) ?? null;

  const filteredProjects = projFilter.trim()
    ? projects.filter((p) => {
        const linked = connections.find((c) => c.id === p.connectionId);
        const hay = `${p.name} ${p.notes ?? ''} ${p.workspacePath ?? ''} ${linked?.name ?? ''}`.toLowerCase();
        return hay.includes(projFilter.trim().toLowerCase());
      })
    : projects;

  return (
    <header className="top-toolbar">
      {/* LEFT GROUP: Brand Lockup & 1-Click Project / Remote Switchers */}
      <div className="toolbar-group" ref={leftMenusRef}>
        <div className="brand-cluster" title="HMW Studio">
          <HmwLogo size={28} />
          <div className="brand-wordmark">
            <span>HMW</span>
            <span className="brand-wordmark-accent">Studio</span>
          </div>
        </div>

        {/* 1-CLICK PROJECT SWITCHER DROPDOWN */}
        <div style={{ position: 'relative' }}>
          <button
            type="button"
            className={`btn ${activeProject || openMenu === 'projects' ? 'btn-accent' : ''}`}
            style={{ padding: '4px 9px' }}
            onClick={() => {
              setProjFilter('');
              setOpenMenu((cur) => (cur === 'projects' ? 'none' : 'projects'));
            }}
            title={
              projectSwitchingStatus || '1-Klik Ganti Proyek, Buat Proyek Baru, atau Kelola Daftar Proyek'
            }
          >
            {projectSwitchingStatus || localTreeLoading ? (
              <Loader2 size={14} className="hmw-spin" />
            ) : (
              <FolderKanban size={14} />
            )}
            <span
              style={{
                maxWidth: 135,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
            >
              {projectSwitchingStatus
                ? 'Memuat Proyek...'
                : activeProject
                  ? activeProject.name
                  : `Proyek (${projects.length})`}
            </span>
            <ChevronDown size={12} style={{ opacity: 0.85 }} />
          </button>

          {openMenu === 'projects' && (
            <div
              style={{
                position: 'absolute',
                top: 'calc(100% + 6px)',
                left: 0,
                width: 340,
                maxWidth: '90vw',
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-strong)',
                borderRadius: 10,
                boxShadow: '0 16px 38px rgba(0, 0, 0, 0.5)',
                padding: 8,
                zIndex: 1300,
                display: 'flex',
                flexDirection: 'column',
                gap: 6
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '2px 4px',
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--text-muted)'
                }}
              >
                <span>PILIH / GANTI PROYEK ({projects.length})</span>
                <button
                  type="button"
                  className="btn btn-accent"
                  style={{ padding: '2px 8px', fontSize: 11 }}
                  onClick={() => {
                    setOpenMenu('none');
                    setProjectModalOpen(true, 'new-project');
                  }}
                >
                  <Plus size={12} />
                  <span>Proyek Baru</span>
                </button>
              </div>

              {projects.length >= 4 && (
                <input
                  autoFocus
                  value={projFilter}
                  onChange={(e) => setProjFilter(e.target.value)}
                  placeholder="Cari nama proyek, folder, atau server..."
                  style={{ width: '100%', fontSize: 11.5, padding: '5px 8px' }}
                />
              )}

              <div
                className="sidebar-scroll"
                style={{
                  maxHeight: 250,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3
                }}
              >
                {filteredProjects.length === 0 ? (
                  <div
                    style={{
                      padding: '12px 8px',
                      textAlign: 'center',
                      fontSize: 11.5,
                      color: 'var(--text-muted)'
                    }}
                  >
                    {projects.length === 0
                      ? 'Belum ada proyek tersimpan. Klik "+ Proyek Baru" di atas.'
                      : 'Tidak ada proyek yang cocok.'}
                  </div>
                ) : (
                  filteredProjects.map((proj) => {
                    const isCurr = proj.id === activeProjectId;
                    const isOpeningThis = switchingProjectId === proj.id;
                    const linkedSrv = connections.find((c) => c.id === proj.connectionId);
                    const folderShort = proj.workspacePath
                      ? proj.workspacePath.split(/[/\\]/).filter(Boolean).pop() || proj.workspacePath
                      : null;
                    return (
                      <button
                        key={proj.id}
                        type="button"
                        className="menu-dropdown-item"
                        style={{
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          gap: 2,
                          padding: '7px 9px',
                          borderRadius: 7,
                          background: isCurr ? 'var(--accent-soft)' : 'transparent',
                          border: isCurr
                            ? '1px solid rgba(249, 115, 22, 0.45)'
                            : '1px solid transparent'
                        }}
                        onClick={() => {
                          setOpenMenu('none');
                          void openSavedProject(proj.id);
                        }}
                      >
                        <div
                          style={{
                            width: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 6
                          }}
                        >
                          <span
                            style={{
                              fontWeight: 700,
                              fontSize: 12.5,
                              color: 'var(--text-primary)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            {proj.name}
                          </span>
                          {isOpeningThis ? (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                fontSize: 10,
                                fontWeight: 700,
                                color: '#38bdf8',
                                flexShrink: 0
                              }}
                            >
                              <Loader2 size={11.5} className="hmw-spin" />
                              Membuka...
                            </span>
                          ) : isCurr ? (
                            <span
                              style={{
                                fontSize: 9.5,
                                fontWeight: 800,
                                padding: '1px 6px',
                                borderRadius: 999,
                                background: 'var(--accent)',
                                color: '#fff',
                                flexShrink: 0
                              }}
                            >
                              AKTIF
                            </span>
                          ) : null}
                        </div>
                        <div
                          style={{
                            fontSize: 10.5,
                            color: 'var(--text-secondary)',
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: '2px 8px'
                          }}
                        >
                          {folderShort && <span>📁 {folderShort}</span>}
                          {linkedSrv && (
                            <span style={{ color: '#7dd3fc' }}>
                              ☁ {linkedSrv.name}
                              {proj.remoteSubPath ? `:/${proj.remoteSubPath}` : ''}
                            </span>
                          )}
                          {!folderShort && !linkedSrv && <span>Proyek Kosong</span>}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <div style={{ height: 1, background: 'var(--border-subtle)', margin: '2px 0' }} />

              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => {
                    setOpenMenu('none');
                    void quickSaveActiveProject();
                  }}
                  disabled={!workspacePath && !selectedConnectionId && tabs.length === 0}
                >
                  <Bookmark size={13} color="var(--accent)" />
                  <span>
                    {activeProject
                      ? `Simpan Perubahan "${activeProject.name}" (Ctrl+Alt+S)`
                      : 'Simpan Sesi Saat Ini sebagai Proyek (Ctrl+Alt+S)'}
                  </span>
                </button>
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => {
                    setOpenMenu('none');
                    void openWorkspaceFolder();
                  }}
                >
                  <FolderOpen size={13} color="#38bdf8" />
                  <span>Buka / Ganti Folder Lokal...</span>
                </button>
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => {
                    setOpenMenu('none');
                    void openProjectFromFile();
                  }}
                >
                  <FileUp size={13} color="#34d399" />
                  <span>Buka File Proyek (.hmwproj)...</span>
                </button>
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => {
                    setOpenMenu('none');
                    setProjectModalOpen(true, 'save-current');
                  }}
                >
                  <FolderKanban size={13} />
                  <span>Kelola Proyek &amp; Paket Tim (.hmwpack)...</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 1-CLICK REMOTE SERVER / SFTP SWITCHER DROPDOWN */}
        <div style={{ position: 'relative' }}>
          <button
            type="button"
            className={`btn ${openMenu === 'remote' ? 'btn-accent' : ''}`}
            style={{
              padding: '4px 9px',
              borderColor:
                activeConn && openMenu !== 'remote'
                  ? remoteConnectionStatus === 'error'
                    ? 'rgba(251, 113, 133, 0.55)'
                    : 'rgba(56, 189, 248, 0.45)'
                  : undefined
            }}
            onClick={() => setOpenMenu((cur) => (cur === 'remote' ? 'none' : 'remote'))}
            title={remoteLoadingLabel || '1-Klik Pilih / Buka Server SFTP & Remote Browser'}
          >
            {remoteLoading ? (
              <Loader2 size={14} className="hmw-spin" color={openMenu === 'remote' ? '#fff' : '#38bdf8'} />
            ) : (
              <Server
                size={14}
                color={
                  openMenu === 'remote'
                    ? '#ffffff'
                    : activeConn
                      ? remoteConnectionStatus === 'error'
                        ? '#fb7185'
                        : remoteConnectionStatus === 'connected'
                          ? '#4ade80'
                          : '#38bdf8'
                      : 'var(--text-secondary)'
                }
              />
            )}
            <span
              style={{
                maxWidth: 125,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
            >
              {remoteLoading && activeConn
                ? `${activeConn.name}...`
                : activeConn
                  ? activeConn.name
                  : `SFTP (${connections.length})`}
            </span>
            <ChevronDown size={12} style={{ opacity: 0.85 }} />
          </button>

          {openMenu === 'remote' && (
            <div
              style={{
                position: 'absolute',
                top: 'calc(100% + 6px)',
                left: 0,
                width: 325,
                maxWidth: '90vw',
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-strong)',
                borderRadius: 10,
                boxShadow: '0 16px 38px rgba(0, 0, 0, 0.5)',
                padding: 8,
                zIndex: 1300,
                display: 'flex',
                flexDirection: 'column',
                gap: 6
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '2px 4px',
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--text-muted)'
                }}
              >
                <span>REMOTE BROWSER / SFTP ({connections.length})</span>
                <button
                  type="button"
                  className="btn btn-accent"
                  style={{ padding: '2px 8px', fontSize: 11 }}
                  onClick={() => {
                    setOpenMenu('none');
                    openConnectionModal(null);
                  }}
                >
                  <Plus size={12} />
                  <span>Tambah SFTP</span>
                </button>
              </div>

              <div
                className="sidebar-scroll"
                style={{
                  maxHeight: 230,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2
                }}
              >
                {connections.length === 0 ? (
                  <div
                    style={{
                      padding: '12px 8px',
                      textAlign: 'center',
                      fontSize: 11.5,
                      color: 'var(--text-muted)'
                    }}
                  >
                    Belum ada server SFTP/FTPS. Klik <strong>+ Tambah SFTP</strong> di atas.
                  </div>
                ) : (
                  connections.map((conn) => {
                    const isSel = conn.id === selectedConnectionId;
                    return (
                      <button
                        key={conn.id}
                        type="button"
                        className="menu-dropdown-item"
                        style={{
                          justifyContent: 'space-between',
                          padding: '7px 9px',
                          borderRadius: 7,
                          background: isSel ? 'rgba(56, 189, 248, 0.14)' : 'transparent',
                          border: isSel
                            ? '1px solid rgba(56, 189, 248, 0.45)'
                            : '1px solid transparent'
                        }}
                        onClick={() => {
                          setOpenMenu('none');
                          void focusRemoteBrowser({ connectionId: conn.id });
                        }}
                      >
                        <div style={{ minWidth: 0, textAlign: 'left' }}>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 5,
                              fontWeight: 700,
                              fontSize: 12,
                              color: 'var(--text-primary)'
                            }}
                          >
                            <span
                              style={{
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              {conn.name}
                            </span>
                            <span
                              style={{
                                fontSize: 9.5,
                                padding: '0 4px',
                                borderRadius: 4,
                                background: 'var(--bg-app)',
                                color: '#7dd3fc'
                              }}
                            >
                              {conn.protocol.toUpperCase()}
                            </span>
                            {conn.isProduction && (
                              <span
                                style={{
                                  fontSize: 9,
                                  fontWeight: 800,
                                  padding: '0 4px',
                                  borderRadius: 4,
                                  background: 'rgba(239, 68, 68, 0.2)',
                                  color: '#fca5a5'
                                }}
                              >
                                PROD
                              </span>
                            )}
                          </div>
                          <div
                            style={{
                              fontSize: 10.5,
                              color: 'var(--text-muted)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            {conn.host ? `${conn.host}:${conn.port}` : ''} {conn.remotePath}
                          </div>
                        </div>
                        {isSel && <Check size={14} color="#38bdf8" style={{ flexShrink: 0 }} />}
                      </button>
                    );
                  })
                )}
              </div>

              <div style={{ height: 1, background: 'var(--border-subtle)', margin: '2px 0' }} />

              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <button
                  type="button"
                  className="menu-dropdown-item"
                  onClick={() => {
                    setOpenMenu('none');
                    void focusRemoteBrowser({ fullHeight: true });
                  }}
                >
                  <Maximize2 size={13} color="#38bdf8" />
                  <span>Buka Remote Browser Layar Penuh</span>
                </button>
                {activeConn && (
                  <>
                    <button
                      type="button"
                      className="menu-dropdown-item"
                      onClick={() => {
                        setOpenMenu('none');
                        openConnectionModal(activeConn);
                      }}
                    >
                      <Pencil size={13} color="var(--accent)" />
                      <span>Edit Server &quot;{activeConn.name}&quot;...</span>
                    </button>
                    <button
                      type="button"
                      className="menu-dropdown-item"
                      onClick={() => {
                        setOpenMenu('none');
                        setSyncModalOpen(true);
                      }}
                    >
                      <ArrowLeftRight size={13} color="#34d399" />
                      <span>Sinkronisasi Lokal ↔ Server (Synchronizer)...</span>
                    </button>
                    <button
                      type="button"
                      className="menu-dropdown-item"
                      onClick={() => {
                        setOpenMenu('none');
                        void selectConnection(null);
                      }}
                    >
                      <Unplug size={13} color="#fb7185" />
                      <span>Lepas Server Aktif</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        <button
          className="btn"
          style={{ padding: '4px 9px' }}
          onClick={() => void openWorkspaceFolder()}
          title="Buka / Ganti Folder Proyek Lokal"
        >
          <FolderOpen size={14} />
          <span>
            <span className="toolbar-label-wide">Buka </span>Folder
          </span>
        </button>

        <button
          className="btn"
          style={{ padding: '4px 8px' }}
          disabled={!hasDirtyTabs}
          onClick={() => void saveAllTabs()}
          title="Simpan Semua Perubahan File (Ctrl+Shift+S)"
        >
          <SaveAll size={14} />
          <span className="toolbar-label-wide">Simpan Semua</span>
        </button>
      </div>

      {/* CENTER GROUP: HMW Dynamic Island */}
      <DynamicIsland />

      {/* RIGHT GROUP: Commands, Gemini AI, Preview, Terminal & Theme */}
      <div className="toolbar-group" style={{ flexShrink: 0 }}>
        <button
          className="btn btn-ghost"
          style={{ padding: '4px 7px' }}
          onClick={() => setSecurityScannerModalOpen(true)}
          title="Enterprise Security, PHP 8 Compatibility & Broken-Include Scanner"
        >
          <ShieldAlert size={14} color="#f87171" />
        </button>

        <button
          className="btn btn-ghost"
          style={{ padding: '4px 7px' }}
          onClick={() => setAuditModalOpen(true)}
          title="Enterprise Audit Trail & 1-Click SQL Undo"
        >
          <ShieldCheck size={14} color="#34d399" />
        </button>

        <button
          className="btn btn-ghost"
          style={{ padding: '4px 7px' }}
          onClick={() => setPaletteMode('commands')}
          title="Command Palette & Rubles (Ctrl+Shift+P)"
        >
          <Command size={14} />
        </button>

        <button
          className={`btn ${docsModalOpen ? 'btn-accent' : 'btn-ghost'}`}
          style={{ padding: '4px 8px' }}
          onClick={() => setDocsModalOpen(!docsModalOpen)}
          title="Dokumentasi & Panduan Lengkap Fitur HMW Studio (F1)"
        >
          <BookOpen size={14} color={docsModalOpen ? '#ffffff' : '#38bdf8'} />
          <span className="toolbar-label-wide">Dokumentasi</span>
        </button>

        <button
          className={`btn ${activeSidebar === 'ai' ? 'btn-accent' : 'btn-ai'}`}
          style={{ padding: '4px 9px' }}
          onClick={() => setActiveSidebar('ai')}
          title="Buka Google Gemini AI Studio: Chat, CRUD Wisanggeni, Audit Keamanan & Docs (Ctrl+Shift+A)"
        >
          <Sparkles size={14} color={activeSidebar === 'ai' ? '#fff' : '#c084fc'} />
          <span>Gemini AI</span>
        </button>

        <button
          className={`btn ${previewOpen ? 'btn-accent' : ''}`}
          style={{ padding: '4px 9px' }}
          onClick={() => void togglePreviewPane()}
          title="Toggle Live Web Preview Server"
        >
          <Globe size={14} />
          <span>Preview</span>
        </button>

        <button
          className={`btn ${bottomPanelOpen ? 'btn-accent' : ''}`}
          style={{ padding: '4px 7px' }}
          onClick={() => setBottomPanel(!bottomPanelOpen, 'terminal')}
          title="Buka / Tutup Panel Terminal & SSH (Ctrl+`)"
        >
          <TerminalSquare size={14} />
        </button>

        <select
          value={theme}
          onChange={(e) => setTheme(e.target.value as ThemeId)}
          title="Tema Visual HMW Studio"
          style={{
            padding: '4px 8px',
            flexShrink: 0,
            backgroundColor: 'var(--bg-app)',
            color: 'var(--text-primary)'
          }}
        >
          <option value="aptana-dark">HMW Dark</option>
          <option value="modern-dark">Midnight Blue</option>
          <option value="modern-light">Clean Light</option>
        </select>
      </div>
    </header>
  );
};
