/** Next.js calls register() once when the server starts. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NODE_ENV === 'production') {
    const { startMemoryWatchdog } = await import('./lib/memory-watchdog');
    startMemoryWatchdog();
    // Public pictures to R2 (docs/operations/STORAGE_R2_BACKEND.md); a no-op
    // unless the public media bucket is configured.
    const { startMediaMirror } = await import('./lib/media/schedule');
    startMediaMirror();
  }
}
