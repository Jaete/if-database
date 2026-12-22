export async function register() {
  // Opt-in (Render only): local dev shares the production database.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    if (process.env.ALERT_DISPATCH_ENABLED !== '1') return;
    const { startAlertDispatcher } =
      await import('./services/alertDispatcher.service');
    const { registerDiscordAlertAdapter } =
      await import('./lib/alertChannels/discord');
    registerDiscordAlertAdapter();
    const { registerAlertAdapter } =
      await import('./lib/alertChannels/registry');
    const { obsidianAdapter } = await import('./lib/alertChannels/obsidian');
    registerAlertAdapter(obsidianAdapter);
    startAlertDispatcher();
  }
}
