/** Next.js calls register() once when the server starts. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NODE_ENV === 'production') {
    const { startMemoryWatchdog } = await import('./lib/memory-watchdog');
    startMemoryWatchdog();
  }
}
