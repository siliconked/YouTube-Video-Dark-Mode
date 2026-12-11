const DEFAULTS = { enabled: true, darkness: 0.92, sensitivity: 0.5 };
const $ = (id) => document.getElementById(id);

function render(cfg) {
  $("enabled").checked = cfg.enabled;
  $("controls").classList.toggle("disabled", !cfg.enabled);
  $("darkness").value = cfg.darkness;
  $("darknessVal").textContent = Math.round(cfg.darkness * 100) + "%";
  $("sensitivity").value = cfg.sensitivity;
  $("sensitivityVal").textContent =
    cfg.sensitivity < 0.34 ? "Only pure white" : cfg.sensitivity > 0.66 ? "Light greys too" : "Normal";
}
const refresh = () => chrome.storage.local.get(DEFAULTS, render);
refresh();

$("enabled").addEventListener("change", (e) => chrome.storage.local.set({ enabled: e.target.checked }, refresh));
for (const id of ["darkness", "sensitivity"])
  $(id).addEventListener("input", (e) => chrome.storage.local.set({ [id]: parseFloat(e.target.value) }, refresh));
$("reset").addEventListener("click", () => chrome.storage.local.set(DEFAULTS, refresh));

// Ask the open tab how it's going
function setStatus(text, kind) {
  $("status").textContent = text;
  $("dot").className = "dot " + (kind || "");
}
function pollStatus() {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs && tabs[0];
    if (!tab || !tab.id) return setStatus("No active tab");
    chrome.tabs.sendMessage(tab.id, { type: "yvdm-status" }, (res) => {
      if (chrome.runtime.lastError || !res)
        return setStatus("Not running on this tab. Open a YouTube video, or refresh the YouTube tab after installing/updating.", "bad");
      const s = res.status;
      setStatus(s, /^Working/.test(s) ? "ok" : /Can't|not available|No video/.test(s) ? "bad" : "");
    });
  });
}
pollStatus();
setInterval(pollStatus, 700);
