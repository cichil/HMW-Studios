import { app, BrowserWindow, shell } from 'electron';
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, statSync } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { autoUpdater } from 'electron-updater';
import {
  GITHUB_LATEST_RELEASE_API_URL,
  GITHUB_RELEASES_PAGE_URL,
  isNewerVersion,
  normalizeVersionTag,
  pickWindowsReleaseDownloadUrl,
  type AppUpdateStateDto,
  type GithubReleaseLike
} from '@shared/appUpdaterHelpers';

const STARTUP_CHECK_DELAY_MS = 6_000;
const PERIODIC_CHECK_INTERVAL_MS = 15 * 60 * 1000; // Cek otomatis setiap 15 menit selama aplikasi terbuka
const MIN_VALID_SETUP_EXE_BYTES = 15 * 1024 * 1024; // Minimal 15 MB guard agar file korup/HTML error tidak pernah dieksekusi

function extractReleaseNotesText(notes: unknown): string | undefined {
  if (!notes) return undefined;
  if (typeof notes === 'string') return notes.trim().slice(0, 2000) || undefined;
  if (Array.isArray(notes)) {
    const joined = notes
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object' && 'note' in item) {
          return String((item as { note?: unknown }).note ?? '');
        }
        return '';
      })
      .filter(Boolean)
      .join('\n\n');
    return joined.trim().slice(0, 2000) || undefined;
  }
  return undefined;
}

export class AutoUpdaterService {
  private state: AppUpdateStateDto;
  private initialized = false;
  private startupTimer: ReturnType<typeof setTimeout> | null = null;
  private periodicTimer: ReturnType<typeof setInterval> | null = null;
  private standaloneSetupUrl: string | null = null;
  private standaloneInstallerPath: string | null = null;
  private standaloneDownloadingPromise: Promise<AppUpdateStateDto> | null = null;
  private quittingForStandaloneInstall = false;

  constructor() {
    const canAutoInstall = this.detectCanAutoInstall();
    this.state = {
      phase: 'idle',
      currentVersion: this.getCurrentVersion(),
      releaseUrl: GITHUB_RELEASES_PAGE_URL,
      canAutoInstall
    };
  }

  private getCurrentVersion(): string {
    try {
      return app.getVersion() || '4.0.6';
    } catch {
      return '4.0.6';
    }
  }

  /**
   * True jika aplikasi terpasang melalui NSIS Installer resmi (`Uninstall HMW Studio.exe` + `app-update.yml`).
   */
  private detectIsNsisInstalled(): boolean {
    try {
      if (!app.isPackaged || process.platform !== 'win32') return false;
      const updateConfigPath = join(process.resourcesPath, 'app-update.yml');
      if (!existsSync(updateConfigPath)) return false;
      const exeDir = dirname(app.getPath('exe'));
      return (
        existsSync(join(exeDir, 'Uninstall HMW Studio.exe')) ||
        existsSync(join(exeDir, 'Uninstall.exe'))
      );
    } catch {
      return false;
    }
  }

  /**
   * Semua build terpaket Windows (`NSIS` maupun `Portable / win-unpacked`) mendukung
   * auto-download di latar belakang & silent auto-install!
   */
  private detectCanAutoInstall(): boolean {
    try {
      return Boolean(app.isPackaged && process.platform === 'win32');
    } catch {
      return false;
    }
  }

  private updateState(patch: Partial<AppUpdateStateDto>): AppUpdateStateDto {
    this.state = {
      ...this.state,
      ...patch,
      currentVersion: this.getCurrentVersion(),
      canAutoInstall: this.detectCanAutoInstall()
    };
    this.broadcastState();
    return this.state;
  }

  private broadcastState(): void {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        try {
          win.webContents.send('updater:stateChanged', this.state);
        } catch {
          // ignore closed window
        }
      }
    }
  }

  init(): void {
    if (this.initialized) return;
    this.initialized = true;

    if (this.detectIsNsisInstalled()) {
      // Otomatis unduh di latar belakang begitu versi baru terdeteksi di GitHub Releases,
      // serta otomatis pasang saat aplikasi ditutup!
      autoUpdater.autoDownload = true;
      autoUpdater.autoInstallOnAppQuit = true;
      autoUpdater.allowPrerelease = false;
      autoUpdater.disableWebInstaller = true;

      autoUpdater.on('checking-for-update', () => {
        this.updateState({
          phase: 'checking',
          errorMessage: undefined
        });
      });

      autoUpdater.on('update-available', (info) => {
        const latestVer = normalizeVersionTag(info.version);
        this.updateState({
          phase: 'downloading',
          latestVersion: latestVer,
          releaseName: info.releaseName || `HMW Studio v${latestVer}`,
          releaseNotes: extractReleaseNotesText(info.releaseNotes),
          releaseUrl: `https://github.com/cichil/HMW-Studios/releases/tag/v${latestVer}`,
          downloadPercent: 0,
          errorMessage: undefined,
          checkedAt: new Date().toISOString()
        });
      });

      autoUpdater.on('update-not-available', (info) => {
        this.updateState({
          phase: 'up-to-date',
          latestVersion: normalizeVersionTag(info?.version || this.getCurrentVersion()),
          errorMessage: undefined,
          checkedAt: new Date().toISOString()
        });
      });

      autoUpdater.on('download-progress', (prog) => {
        this.updateState({
          phase: 'downloading',
          downloadPercent: Math.min(100, Math.max(0, Math.round(prog.percent || 0))),
          bytesPerSecond: prog.bytesPerSecond,
          transferredBytes: prog.transferred,
          totalBytes: prog.total,
          errorMessage: undefined
        });
      });

      autoUpdater.on('update-downloaded', (info) => {
        const latestVer = normalizeVersionTag(info.version);
        this.updateState({
          phase: 'downloaded',
          latestVersion: latestVer,
          releaseName: info.releaseName || `HMW Studio v${latestVer}`,
          releaseNotes: extractReleaseNotesText(info.releaseNotes),
          downloadPercent: 100,
          errorMessage: undefined
        });
      });

      autoUpdater.on('error', (err) => {
        const msg = err instanceof Error ? err.message : String(err);
        this.updateState({
          phase: 'error',
          errorMessage: msg
        });
      });
    } else if (this.detectCanAutoInstall()) {
      // Untuk build Portable / win-unpacked: pasang otomatis installer yang sudah terunduh saat aplikasi ditutup
      app.on('will-quit', () => {
        if (
          !this.quittingForStandaloneInstall &&
          this.state.phase === 'downloaded' &&
          this.standaloneInstallerPath &&
          existsSync(this.standaloneInstallerPath)
        ) {
          this.quittingForStandaloneInstall = true;
          try {
            const child = spawn(this.standaloneInstallerPath, ['--updated', '/S'], {
              detached: true,
              stdio: 'ignore'
            });
            child.on('error', () => {});
            child.unref();
          } catch {
            // ignore
          }
        }
      });
    }

    // Cek otomatis saat aplikasi dibuka (6 detik) + cek berkala setiap 15 menit selama IDE berjalan!
    if (app.isPackaged) {
      this.startupTimer = setTimeout(() => {
        void this.checkForUpdates(true);
      }, STARTUP_CHECK_DELAY_MS);

      this.periodicTimer = setInterval(() => {
        if (this.state.phase !== 'downloading' && this.state.phase !== 'downloaded') {
          void this.checkForUpdates(true);
        }
      }, PERIODIC_CHECK_INTERVAL_MS);
      this.periodicTimer.unref?.();
    }
  }

  dispose(): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.periodicTimer) {
      clearInterval(this.periodicTimer);
      this.periodicTimer = null;
    }
  }

  getState(): AppUpdateStateDto {
    return this.state;
  }

  private async downloadStandaloneSetupExe(
    setupUrl: string,
    version: string
  ): Promise<AppUpdateStateDto> {
    if (this.standaloneDownloadingPromise) {
      return this.standaloneDownloadingPromise;
    }

    const runDownload = (async (): Promise<AppUpdateStateDto> => {
      try {
        const cacheDir = join(app.getPath('temp'), 'hmw-studio-updater');
        await mkdir(cacheDir, { recursive: true });
        const finalPath = join(cacheDir, `HMW-Studio-Setup-${version}-x64.exe`);
        const partPath = `${finalPath}.part`;

        if (existsSync(finalPath)) {
          const st = statSync(finalPath);
          if (st.size >= MIN_VALID_SETUP_EXE_BYTES) {
            this.standaloneInstallerPath = finalPath;
            return this.updateState({
              phase: 'downloaded',
              latestVersion: version,
              downloadPercent: 100,
              transferredBytes: st.size,
              totalBytes: st.size,
              errorMessage: undefined
            });
          }
        }

        await rm(partPath, { force: true }).catch(() => {});

        this.updateState({
          phase: 'downloading',
          latestVersion: version,
          downloadPercent: 0,
          errorMessage: undefined
        });

        const res = await fetch(setupUrl, {
          headers: {
            'User-Agent': `HMW-Studio/${this.getCurrentVersion()}`
          }
        });
        if (!res.ok || !res.body) {
          throw new Error(`HTTP ${res.status}`);
        }

        const totalBytes = Number(res.headers.get('content-length') || 0);
        let transferred = 0;
        let lastBroadcastMs = 0;
        const startedMs = Date.now();

        const nodeReadable = Readable.fromWeb(res.body as unknown as WebReadableStream);
        nodeReadable.on('data', (chunk: Buffer) => {
          transferred += chunk.length;
          const now = Date.now();
          if (now - lastBroadcastMs >= 200 || (totalBytes > 0 && transferred >= totalBytes)) {
            lastBroadcastMs = now;
            const elapsedSec = Math.max(0.2, (now - startedMs) / 1000);
            const pct =
              totalBytes > 0
                ? Math.min(99, Math.round((transferred / totalBytes) * 100))
                : 50;
            this.updateState({
              phase: 'downloading',
              downloadPercent: pct,
              transferredBytes: transferred,
              totalBytes: totalBytes || undefined,
              bytesPerSecond: Math.round(transferred / elapsedSec),
              errorMessage: undefined
            });
          }
        });

        const fileStream = createWriteStream(partPath);
        await pipeline(nodeReadable, fileStream);

        if (transferred < MIN_VALID_SETUP_EXE_BYTES || (totalBytes > 0 && transferred !== totalBytes)) {
          await rm(partPath, { force: true }).catch(() => {});
          throw new Error('Ukuran file installer tidak lengkap.');
        }

        await rm(finalPath, { force: true }).catch(() => {});
        await rename(partPath, finalPath);
        this.standaloneInstallerPath = finalPath;

        return this.updateState({
          phase: 'downloaded',
          latestVersion: version,
          downloadPercent: 100,
          transferredBytes: transferred,
          totalBytes: totalBytes || transferred,
          errorMessage: undefined
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return this.updateState({
          phase: 'available',
          errorMessage: `Unduh otomatis tertunda (${msg}). Klik tombol Unduh untuk mencoba lagi.`
        });
      } finally {
        this.standaloneDownloadingPromise = null;
      }
    })();

    this.standaloneDownloadingPromise = runDownload;
    return runDownload;
  }

  private async checkViaGithubReleasesApi(silent: boolean): Promise<AppUpdateStateDto> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(GITHUB_LATEST_RELEASE_API_URL, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `HMW-Studio/${this.getCurrentVersion()}`
        },
        signal: controller.signal
      });

      if (res.status === 404) {
        return this.updateState({
          phase: silent ? 'idle' : 'up-to-date',
          latestVersion: this.getCurrentVersion(),
          releaseUrl: GITHUB_RELEASES_PAGE_URL,
          errorMessage: undefined,
          checkedAt: new Date().toISOString()
        });
      }

      if (!res.ok) {
        throw new Error(`GitHub API HTTP ${res.status}`);
      }

      const data = (await res.json()) as GithubReleaseLike;
      const latestVer = normalizeVersionTag(data.tag_name || data.name || '');
      const currentVer = this.getCurrentVersion();
      const downloadUrl = pickWindowsReleaseDownloadUrl(data);
      const setupExeAsset = (data.assets ?? []).find(
        (a) =>
          typeof a.name === 'string' &&
          /setup.*\.exe$/i.test(a.name) &&
          typeof a.browser_download_url === 'string'
      );

      if (latestVer && isNewerVersion(currentVer, latestVer)) {
        this.standaloneSetupUrl = setupExeAsset?.browser_download_url ?? null;
        const availableState = this.updateState({
          phase: 'available',
          latestVersion: latestVer,
          releaseName: data.name || `HMW Studio v${latestVer}`,
          releaseNotes: (data.body || '').trim().slice(0, 2000) || undefined,
          releaseUrl: downloadUrl,
          errorMessage: undefined,
          checkedAt: new Date().toISOString()
        });

        // Langsung unduh otomatis di latar belakang pada build Windows terpaket!
        if (this.detectCanAutoInstall() && this.standaloneSetupUrl) {
          void this.downloadStandaloneSetupExe(this.standaloneSetupUrl, latestVer);
        }

        return availableState;
      }

      return this.updateState({
        phase: silent ? 'idle' : 'up-to-date',
        latestVersion: latestVer || currentVer,
        releaseUrl: data.html_url || GITHUB_RELEASES_PAGE_URL,
        errorMessage: undefined,
        checkedAt: new Date().toISOString()
      });
    } catch (err) {
      if (silent) {
        return this.updateState({ phase: 'idle', errorMessage: undefined });
      }
      const msg = err instanceof Error ? err.message : String(err);
      return this.updateState({
        phase: 'error',
        errorMessage: `Gagal mengecek pembaruan di GitHub: ${msg}`,
        checkedAt: new Date().toISOString()
      });
    } finally {
      clearTimeout(timeout);
    }
  }

  async checkForUpdates(silent = false): Promise<AppUpdateStateDto> {
    if (this.state.phase === 'downloading' || this.state.phase === 'downloaded') {
      return this.state;
    }

    if (!silent) {
      this.updateState({ phase: 'checking', errorMessage: undefined });
    }

    if (this.detectIsNsisInstalled()) {
      try {
        // Dengan `autoUpdater.autoDownload = true`, `checkForUpdates()` otomatis memulai unduhan latar belakang bila versi baru tersedia
        const result = await autoUpdater.checkForUpdates();
        const remoteVer = normalizeVersionTag(result?.updateInfo?.version || '');
        if (remoteVer && isNewerVersion(this.getCurrentVersion(), remoteVer)) {
          const postCheckPhase = this.getState().phase;
          if (postCheckPhase !== 'downloading' && postCheckPhase !== 'downloaded') {
            return this.updateState({
              phase: 'downloading',
              latestVersion: remoteVer,
              releaseName: result?.updateInfo?.releaseName || `HMW Studio v${remoteVer}`,
              releaseNotes: extractReleaseNotesText(result?.updateInfo?.releaseNotes),
              releaseUrl: `https://github.com/cichil/HMW-Studios/releases/tag/v${remoteVer}`,
              downloadPercent: 0,
              errorMessage: undefined,
              checkedAt: new Date().toISOString()
            });
          }
          return this.state;
        }
        return this.updateState({
          phase: silent ? 'idle' : 'up-to-date',
          latestVersion: remoteVer || this.getCurrentVersion(),
          errorMessage: undefined,
          checkedAt: new Date().toISOString()
        });
      } catch {
        return this.checkViaGithubReleasesApi(silent);
      }
    }

    return this.checkViaGithubReleasesApi(silent);
  }

  async downloadUpdate(): Promise<AppUpdateStateDto> {
    if (this.state.phase === 'downloaded') {
      return this.state;
    }

    if (this.detectIsNsisInstalled()) {
      this.updateState({
        phase: 'downloading',
        downloadPercent: 0,
        errorMessage: undefined
      });
      try {
        await autoUpdater.downloadUpdate();
        return this.state;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return this.updateState({
          phase: 'error',
          errorMessage: `Gagal mengunduh pembaruan: ${msg}`
        });
      }
    }

    if (this.detectCanAutoInstall() && this.standaloneSetupUrl && this.state.latestVersion) {
      return this.downloadStandaloneSetupExe(this.standaloneSetupUrl, this.state.latestVersion);
    }

    const targetUrl = this.state.releaseUrl || GITHUB_RELEASES_PAGE_URL;
    await shell.openExternal(targetUrl);
    return this.state;
  }

  quitAndInstall(): void {
    if (this.state.phase !== 'downloaded') return;

    if (this.detectIsNsisInstalled()) {
      // Silent NSIS install (`/S`) + otomatis buka kembali HMW Studio setelah terpasang!
      autoUpdater.quitAndInstall(true, true);
      return;
    }

    if (
      this.detectCanAutoInstall() &&
      this.standaloneInstallerPath &&
      existsSync(this.standaloneInstallerPath)
    ) {
      this.quittingForStandaloneInstall = true;
      const child = spawn(this.standaloneInstallerPath, ['--updated', '/S', '--force-run'], {
        detached: true,
        stdio: 'ignore'
      });
      child.on('error', () => {});
      child.unref();
      app.quit();
    }
  }

  async openReleasePage(): Promise<void> {
    await shell.openExternal(this.state.releaseUrl || GITHUB_RELEASES_PAGE_URL);
  }
}
