document.getElementById("open-study").addEventListener("click", async () => {
  await chrome.tabs.create({ url: chrome.runtime.getURL("study.html") });
  window.close();
});
