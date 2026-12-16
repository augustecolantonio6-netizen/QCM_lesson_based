const status = document.getElementById("status");
status.textContent = "Thinking…";
status.hidden = false;
status.dataset.state = "thinking";

import("./popup.js").catch((error) => {
  status.textContent = error?.message || "The extension popup could not start.";
  status.dataset.state = "error";
  status.hidden = false;
});
