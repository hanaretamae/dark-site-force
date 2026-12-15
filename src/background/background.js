const extension = globalThis.browser ?? chrome;
extension.commands.onCommand.addListener(command => {
  if (command === 'settings') extension.runtime.openOptionsPage();
});

// Version 1.0.0 had only one settings area. Preserve it locally on upgrade.
extension.runtime.onInstalled.addListener(async details => {
  if (details.reason !== 'update' || details.previousVersion !== '1.0.0') return;
  const previous = await extension.storage.sync.get(null);
  await extension.storage.local.set({ ...previous, syncEnabled: false });
});
