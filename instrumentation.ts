export async function register() {
  if (
    process.env.NEXT_RUNTIME === 'nodejs' &&
    process.env.RECOVER_IN_WEB === 'true' &&
    process.env.NEXT_PHASE !== 'phase-production-build'
  ) {
    const { runWorker } = await import('./lib/worker')
    runWorker()
  }
}
