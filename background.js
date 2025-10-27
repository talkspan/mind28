/* Mind28 – background.js v1.0 (Corrected) */

const defaults = {
  extensionEnabled: true,
  frequency: 'every',
  intervalMinutes: 90
};

chrome.runtime.onInstalled.addListener(details => {
  if (details.reason !== 'install') return;
  chrome.storage.sync.set(defaults);
});