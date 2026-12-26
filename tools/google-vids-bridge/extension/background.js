/* global chrome */
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({url: chrome.runtime.getURL('controller.html')});
});

// Automatically reopen Controller after self-reload so auto-connect resumes with 0 clicks
chrome.runtime.onInstalled.addListener(async () => {
  try {
    const url = chrome.runtime.getURL('controller.html');
    const existing = await chrome.tabs.query({ url });
    if (!existing.length) {
      await chrome.tabs.create({ url, active: false });
    }
  } catch {}
});
