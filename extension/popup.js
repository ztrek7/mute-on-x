(async () => {
  const inputs = [...document.querySelectorAll("input")];
  const styleRule = document.getElementById("styleRule");
  function update(values) {
    for (const input of inputs) input.checked = values[input.id] === true;
    // An enabled legacy checkbox with no saved mode keeps its opening-only rule.
    const broad = values.broadFormatting ?? !values.hideAllCaps;
    styleRule.value = broad ? "formatting" : "opening";
    document.getElementById("styleHelp").textContent = broad
      ? "Checks the author’s own text for mostly uppercase writing, six distinct hashtags, five !/? marks in a row, or five identical emoji in a row."
      : "Checks only the first sentence of the author’s own post for all caps.";
    document.getElementById("countryOptions").hidden = !values.usOnly;
  }
  const keys = [...inputs.map(input => input.id), "broadFormatting"];
  const read = () => chrome.storage.local.get(keys).then(update);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && keys.some(key => key in changes)) void read();
  });
  await read();
  styleRule.disabled = false;
  styleRule.onchange = () => chrome.storage.local.set({broadFormatting: styleRule.value === "formatting"});
  for (const input of inputs) {
    input.disabled = false;
    input.onchange = () => {
      const changes = { [input.id]: input.checked };
      if (input.id === "hideAllCaps") changes.broadFormatting = styleRule.value === "formatting";
      return chrome.storage.local.set(changes);
    };
  }
})();

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  const status = document.getElementById("status");
  const restore = document.getElementById("restore");
  const next = document.getElementById("next");
  async function readStatus() {
    const text = await chrome.tabs.sendMessage(tab.id, { type: "feed-status" }, { frameId: 0 }).catch(() => null);
    const filtering = document.querySelector("input:checked:not(#hideUnverified)");
    const needsRefresh = typeof text !== "string" && filtering && (!tab.url || tab.url.startsWith("https://x.com/"));
    status.textContent = needsRefresh ? "Open or refresh your x.com tab to connect the feed filters." : text || "";
    const metrics = text && await chrome.tabs.sendMessage(tab.id, {type: "feed-metrics"}, {frameId: 0}).catch(() => null);
    const details = [];
    if (metrics && document.getElementById("usOnly").checked) {
      details.push(metrics.requests + " About requests in this document");
      if (metrics.firstUsMs != null) details.push("first US post in " + metrics.firstUsMs + " ms");
      if (metrics.lastMs != null) details.push("last request " + metrics.last + " (" + metrics.lastMs + " ms)");
    }
    document.getElementById("diagnostics").hidden = !details.length;
    document.getElementById("metrics").textContent = details.join(" · ");
    restore.hidden = !document.getElementById("usOnly").checked;
    next.hidden = !metrics?.canCheckMore;
  }
  restore.onclick = () => chrome.storage.local.set({ usOnly: false });
  next.onclick = () => chrome.tabs.sendMessage(tab.id, { type: "feed-next" }, { frameId: 0 }).catch(() => {});
  await readStatus();
  setInterval(readStatus, 500);
})();

(async () => {
  const privateWindow = chrome.extension.inIncognitoContext;
  const key = "blockedSession";
  const counters = document.querySelectorAll("[data-count]");
  function showCategories(counts = {}) {
    for (const el of counters) {
      const count = (counts[el.dataset.count] || 0).toLocaleString();
      el.textContent = count;
      el.setAttribute("aria-label", count + " blocked this session");
    }
  }
  if (privateWindow) {
    document.getElementById("sessionLabel").textContent = "This private session";
    document.getElementById("lifetimeStat").hidden = true;
    async function readPrivateCount() {
      const stats = await chrome.runtime.sendMessage({type:"private-block-stats"});
      if (!stats) return;
      document.getElementById("blockedNow").textContent = stats.count.toLocaleString();
      showCategories(stats.categories);
    }
    await readPrivateCount();
    setInterval(readPrivateCount, 1000);
    return;
  }
  async function refresh() {
    const [snapshot, lifetime] = await Promise.all([
      chrome.storage.session.get(key),
      chrome.storage.local.get("blockedAllTime")
    ]);
    const current = snapshot[key];
    showCategories(current?.categories);
    document.getElementById("blockedNow").textContent = (current?.count || 0).toLocaleString();
    const total = current ? current.base + current.count : lifetime.blockedAllTime || 0;
    document.getElementById("blockedTotal").textContent = total.toLocaleString();
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if ((area === "session" && key in changes) || (area === "local" && "blockedAllTime" in changes))
      void refresh();
  });
  await refresh();
})();
