const byId = id => document.getElementById(id);
function updateText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}
const privateWindow = chrome.extension.inIncognitoContext;
byId("build").textContent = chrome.runtime.getManifest().version_name;
if (privateWindow) {
  byId("cacheOption").hidden = true;
  byId("scope").textContent = "Clear private counts, counted IDs, repeat history and private location results. Regular data, preferences, trusted accounts, request limits and X mutes stay unchanged.";
}
for (const rule of document.querySelectorAll(".rule")) {
  const line = document.createElement("p");
  line.textContent = rule.title;
  byId("explanations").append(line);
}
byId("clear").onclick = () => {
  byId("confirm").hidden = false;
  byId("clear").hidden = true;
  byId("outcome").textContent = "";
  byId("cancel").focus();
};
byId("cancel").onclick = () => {
  byId("confirm").hidden = true;
  byId("clear").hidden = false;
  byId("clear").focus();
};
byId("erase").onclick = async () => {
  byId("erase").disabled = byId("cancel").disabled = true;
  const ok = await chrome.runtime.sendMessage({type:"clear-history"}).catch(()=>false);
  byId("erase").disabled = byId("cancel").disabled = false;
  byId("cancel").click();
  byId("outcome").textContent = ok ? "History and cache cleared." : "Couldn’t finish clearing. Try again.";
};

(async () => {
  const field = byId("handle");
  const list = byId("accounts");
  const read = async () => (await chrome.storage.local.get("trustedAccounts")).trustedAccounts || [];
  async function render() {
    const handles = await read();
    byId("trustedCount").textContent = String(handles.length);
    list.replaceChildren();
    for (const handle of handles) {
      const li = document.createElement("li");
      li.textContent = "@" + handle;
      const remove = document.createElement("button");
      remove.textContent = "Remove";
      remove.setAttribute("aria-label","Remove @" + handle);
      remove.onclick = async () => {
        await chrome.storage.local.set({trustedAccounts:(await read()).filter(h => h !== handle)});
        field.focus();
      };
      li.append(remove);
      list.append(li);
    }
  }
  byId("add").onclick = async () => {
    const handle = field.value.trim().replace(/^@/,"").toLowerCase();
    const handles = await read();
    const error = !/^[a-z0-9_]{1,15}$/.test(handle) ? "Enter an X handle, for example @localnews." :
      handles.includes(handle) ? "Already trusted." : handles.length >= 250 ? "Remove an account before adding another." : "";
    byId("error").textContent = error;
    if (!error) {
      await chrome.storage.local.set({trustedAccounts:[...handles,handle].sort()});
      field.value = "";
    }
    field.focus();
  };
  field.onkeydown = event => { if (event.key === "Enter" && !event.isComposing) byId("add").click(); };
  chrome.storage.onChanged.addListener((changes,area) => {
    if (area === "local" && changes.trustedAccounts) void render();
  });
  await render();
})();

(async () => {
  const inputs = [...document.querySelectorAll('input[type="checkbox"]')];
  const styleRule = document.getElementById("styleRule");
  function update(values) {
    for (const input of inputs) input.checked = values[input.id] === true;
    // An enabled legacy checkbox with no saved mode keeps its opening-only rule.
    const broad = values.broadFormatting ?? !values.hideAllCaps;
    styleRule.value = broad ? "formatting" : "opening";
    document.getElementById("styleHelp").textContent = broad
      ? "Checks the author’s own text for mostly uppercase writing, six distinct hashtags, five !/? marks in a row, or five identical emoji in a row."
      : "Checks only the first sentence of the author’s own post for all caps.";
    byId("countryOptions").hidden = byId("countryNote").hidden = !values.usOnly;
    byId("local").hidden = !!values.usOnly;
    byId("formatOptions").hidden = !values.hideAllCaps;
    const count = document.querySelectorAll("#author input:checked").length;
    byId("authorCount").textContent = count ? count + " active" : "Off";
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
  const send = type => chrome.tabs.sendMessage(tab.id,{type},{frameId:0}).catch(()=>null);
  const pause = byId("pause");
  async function readStatus() {
    const text = await send("feed-status");
    const filtering = document.querySelector(".rule input:checked:not(#hideUnverified)");
    const needsRefresh = typeof text !== "string" && filtering && (!tab.url || tab.url.startsWith("https://x.com/"));
    updateText(status, needsRefresh ? "Open or refresh your x.com tab to connect the feed filters." : text || "");
    const metrics = typeof text === "string" && await send("feed-metrics");
    pause.disabled = !metrics || !(filtering || metrics.pausedHere);
    updateText(pause, metrics?.pausedHere ? "Resume" : "Pause tab");
    const details = [];
    if (metrics && document.getElementById("usOnly").checked) {
      details.push(metrics.requests + " About requests in this document");
      if (metrics.firstUsMs != null) details.push("first US post in " + metrics.firstUsMs + " ms");
      if (metrics.lastMs != null) details.push("last request " + metrics.last + " (" + metrics.lastMs + " ms)");
    }
    document.getElementById("diagnostics").hidden = !details.length;
    updateText(byId("metrics"),details.join(" · "));
    restore.hidden = !metrics || !byId("usOnly").checked || metrics.pausedHere;
    updateText(restore,metrics?.showingLocationsHere ? "Resume location checks" : "Show all locations until reload");
    next.hidden = !metrics?.canCheckMore;
  }
  pause.onclick = async () => { await send("feed-toggle"); await readStatus(); };
  restore.onclick = async () => { await send("feed-show-locations"); await readStatus(); };
  next.onclick = () => chrome.tabs.sendMessage(tab.id, { type: "feed-next" }, { frameId: 0 }).catch(() => {});
  await readStatus();
  setInterval(readStatus, 500);
})();

(async () => {
  if ((await chrome.runtime.sendMessage({type:"stats-capacity"}).catch(()=>null))?.full)
    byId("outcome").textContent = "Counting paused at the storage limit. Clear history to resume.";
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
