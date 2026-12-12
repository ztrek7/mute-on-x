// The worker serializes updates so simultaneous tabs share one session count.
(() => {
  const isPrivate = chrome.extension.inIncognitoContext;
  const categories = new Set(["usOnly", "hideUnverified", "hideNonEnglish", "hideAllCaps", "hideAlertHeadlines",
    "hideRepeatedText", "hideEngagementBait", "hideWithheldPayoff", "hideRepeatShares",
    "hideNameFlag", "hideNameEmoji", "hideDecorativeName"]);
  let privateCategories = {}, full = false;
  let queue = Promise.resolve();
  let savedTotal, lastBadgeCount, database;

  function recordPrivate(ids, reasons) {
    // IndexedDB in the off-the-record profile survives worker suspension and
    // is discarded by the browser when that profile's last window closes.
    database ??= new Promise((resolve, reject) => {
      const open = indexedDB.open("private-blocked-posts", 2);
      open.onupgradeneeded = event => {
        const posts = event.oldVersion ? open.transaction.objectStore("posts") : open.result.createObjectStore("posts");
        posts.createIndex("reason", "reason");
      };
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => { database = undefined; reject(open.error); };
    });
    return database.then(db => new Promise((resolve, reject) => {
      const tx = db.transaction("posts", ids.length ? "readwrite" : "readonly");
      const posts = tx.objectStore("posts");
      ids.forEach((id, index) => {
        const add = posts.add({reason: reasons[index]}, id);
        add.onerror = event => {
          if (add.error.name === "ConstraintError") event.preventDefault();
        };
      });
      const counts = [...categories].map(key => [key, posts.index("reason").count(key)]);
      const count = posts.count();
      tx.oncomplete = () => {
        privateCategories = Object.fromEntries(counts.map(([key, req]) => [key, req.result]));
        resolve(count.result);
      };
      tx.onabort = () => reject(tx.error);
    }));
  }

  async function recordRegular(ids, reasons) {
    const batches = new Map();
    for (const [index, id] of ids.entries()) {
      const bucket = "blockedSession:" + id.slice(-2);
      if (!batches.has(bucket)) batches.set(bucket, []);
      batches.get(bucket).push([id, reasons[index]]);
    }
    const session = chrome.storage.session;
    const stored = await session.get(["blockedSession", ...batches.keys()]);
    if (savedTotal === undefined)
      savedTotal = (await chrome.storage.local.get("blockedAllTime")).blockedAllTime || 0;
    const state = stored.blockedSession || {base:savedTotal, count:0};
    // Leave room for location and other session records. Stop counting
    // instead of evicting IDs, which could count a remount twice.
    state.categories ??= {};
    const originalCount = state.count;
    const updates = {};
    for (const [bucket, incoming] of batches) {
      const seen = new Set(stored[bucket] ? stored[bucket].split(" ") : []);
      const before = seen.size;
      for (const [id, reason] of incoming) {
        if (seen.has(id)) continue;
        if (state.count + seen.size - before >= 100000) { full = true; break; }
        seen.add(id);
        if (categories.has(reason)) state.categories[reason] = (state.categories[reason] || 0) + 1;
      }
      if (seen.size === before) continue;
      state.count += seen.size - before;
      updates[bucket] = [...seen].join(" ");
    }
    if (Object.keys(updates).length) {
      try {
        await session.set({...updates, blockedSession:state});
      } catch (error) {
        if (!/quota|exceed/i.test(error.message)) throw error;
        full = true;
        return originalCount;
      }
    }
    // If the worker stopped between writes, recover the aggregate on startup.
    const total = state.base + state.count;
    if (savedTotal !== total) {
      await chrome.storage.local.set({blockedAllTime:total});
      savedTotal = total;
    }
    return state.count;
  }

  async function draw(tabId, count) {
    try {
      await Promise.all([
        chrome.action.setBadgeText({tabId, text:count > 999 ? "999+" : String(count)}),
        chrome.action.setTitle({tabId, title:"Mute on X · " + count.toLocaleString() + " blocked this session"})
      ]);
    } catch { /* The tab may close during a redraw. */ }
  }

  function record(ids, reasons = []) {
    const next = queue.then(async () => {
      const count = await (isPrivate ? recordPrivate(ids, reasons) : recordRegular(ids, reasons));
      if (lastBadgeCount !== count) {
        lastBadgeCount = count;
        const tabs = await chrome.tabs.query({});
        await Promise.all(tabs.filter(tab => tab.incognito === isPrivate).map(tab => draw(tab.id, count)));
      }
      return count;
    });
    queue = next.catch(() => {});
    return next;
  }

  function refreshTab(tab) {
    if (tab.incognito !== isPrivate) return;
    // Wait for the initial count or a concurrent batch before painting.
    void queue.then(() => {
      if (lastBadgeCount !== undefined) return draw(tab.id, lastBadgeCount);
    });
  }
  chrome.tabs.onCreated.addListener(refreshTab);
  chrome.tabs.onUpdated.addListener((id, changes, tab) => {
    if (changes.status) refreshTab(tab);
  });
  chrome.tabs.onReplaced.addListener(id => {
    void chrome.tabs.get(id).then(refreshTab, () => {});
  });

  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (sender.id === chrome.runtime.id && sender.url === chrome.runtime.getURL("filters.html")) {
      if (msg?.type === "stats-capacity") { reply({full}); return; }
      if (msg?.type === "clear-history") {
        const clear = queue.then(async () => {
          await clearLocationHistory();
          if (isPrivate) {
            const db = await database;
            if (db) await new Promise((resolve,reject) => {
              const tx = db.transaction("posts","readwrite");
              tx.objectStore("posts").clear();
              tx.oncomplete = resolve;
              tx.onabort = () => reject(tx.error);
            });
            privateCategories = {};
          } else {
            const keys = await chrome.storage.session.getKeys();
            await chrome.storage.session.remove(keys.filter(k => /^blockedSession(?::\d{1,2})?$/.test(k)));
            await chrome.storage.local.remove("blockedAllTime");
            savedTotal = 0;
          }
          full = false;
          lastBadgeCount = 0;
          const tabs = (await chrome.tabs.query({})).filter(t => t.incognito === isPrivate);
          await Promise.all(tabs.map(tab => Promise.all([
            draw(tab.id,0),
            chrome.tabs.sendMessage(tab.id,{type:"feed-cleared"},{frameId:0}).catch(()=>{})
          ])));
        });
        queue = clear.catch(()=>{});
        clear.then(()=>reply(true),()=>reply(false));
        return true;
      }
    }
    if ((msg?.type === "private-block-count" || msg?.type === "private-block-stats") && isPrivate && sender.id === chrome.runtime.id &&
        sender.url === chrome.runtime.getURL("filters.html")) {
      queue.then(() => reply(msg.type === "private-block-stats"
        ? {count:lastBadgeCount ?? 0, categories:privateCategories} : lastBadgeCount ?? 0));
      return true;
    }
    if (msg?.type !== "posts-blocked" || sender.id !== chrome.runtime.id || sender.origin !== "https://x.com" ||
        sender.frameId !== 0 || !sender.documentId || !sender.tab || sender.tab.incognito !== isPrivate ||
        !Array.isArray(msg.ids) || !msg.ids.length || msg.ids.length > 200 ||
        !msg.ids.every(id => typeof id === "string" && /^\d{1,20}$/.test(id))) return;
    if (msg.reasons !== undefined && (!Array.isArray(msg.reasons) || msg.reasons.length !== msg.ids.length ||
        !msg.reasons.every(reason => categories.has(reason)))) return;
    if (full) { reply("full"); return; }
    record(msg.ids, msg.reasons).then(() => reply(full ? "full" : true), () => reply(false));
    return true;
  });
  if (!isPrivate) {
    // A shared default is briefly visible between a navigation and its tab
    // override. Keep it neutral, including when upgrading from 1.5.0.
    void chrome.action.setBadgeText({text:""});
    void chrome.action.setTitle({title:chrome.runtime.getManifest().action.default_title});
    void chrome.action.setBadgeBackgroundColor({color:"#155D59"});
    void chrome.action.setBadgeTextColor({color:"#FFFFFF"});
    void chrome.storage.session.getKeys().then(keys => {
      const legacy = keys.filter(key => key === "blockedPrivateSession" || key.startsWith("blockedPrivateSession:"));
      if (legacy.length) return chrome.storage.session.remove(legacy);
    }).catch(console.error);
  }
  chrome.runtime.onStartup.addListener(() => { void record([]).catch(console.error); });
  void record([]).catch(console.error);
})();
