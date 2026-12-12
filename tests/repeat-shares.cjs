const assert = require("node:assert/strict");

module.exports = async function ({source, observer, until}) {
  const toggle = (key, on) => observer.locator("#" + key).setChecked(on);
  const quote = id => '<div data-slot="embedded-tweet-frame" data-href="/other/status/' + id +
    '"><div data-testid="tweetText">The original announcement</div></div>';
  const post = (id, caption, extra = "") => '<article id="p' + id + '" data-testid="tweet"><a href="/user/status/' + id +
    '"><time>Today</time></a><div data-testid="tweetText">' + caption + '</div>' + extra + '</article>';
  const link = (url, label = url) => '<a href="' + url + '">' + label + '</a>';
  const url = "https://example.org/articles/pilot";
  const shared = link(url);
  const rows = [
    post(101, "A pilot with a separate quota", quote(99)),
    post(102, "Agreed!", quote(99)),
    post(103, "Requires 12.6+", quote(99)),
    post(104, "Agreed!", quote(98)),
    post(105, shared), post(106, "Worth a read! " + shared), post(107, "Fixed on Linux. " + shared),
    post(108, link("https://t.co/short")), post(109, link("https://t.co/short")),
    post(110, shared + " " + link(url + "?edition=2")),
    post(111, "Nice", quote(99) + '<div data-testid="tweetPhoto"></div>'),
    post(112, "BREAKING: A new version", quote(99)),
    post(113, link(url + "?edition=2")),
    post(114, "The original story"), post(115, "Exactly", quote(114))
  ];
  const mount = html => source.evaluate(html => { document.body.innerHTML = "<main>" + html + "</main>"; }, html);
  await mount(rows.join(""));
  const hidden = () => source.locator("main > article").evaluateAll(nodes => nodes.filter(n => !n.getClientRects().length).map(n => n.id).join(","));
  const stat = key => observer.locator('[data-count="' + key + '"]').textContent();
  assert.equal(await observer.locator("#hideRepeatShares").isChecked(), false);
  assert.equal(await hidden(), "");
  await toggle("hideRepeatShares", true);
  await until(async () => await hidden() === "p102,p106,p115" && await stat("hideRepeatShares") === "3", "three repeat shares counted");
  await toggle("hideAlertHeadlines", true);
  await until(async () => await hidden() === "p102,p106,p112,p115" && await stat("hideAlertHeadlines") === "1", "headline is separate");
  // The first share can scroll away; its replacement receives a stable decision.
  await source.locator("#p101").evaluate(el => el.remove());
  await source.locator("#p102 [data-testid=tweetText]").first().evaluate(el => {el.textContent = "Works on Fedora.";});
  await until(async () => await hidden() === "p106,p112,p115", "substantive edit restored");
  await mount(rows.join(""));
  await until(async () => await hidden() === "p102,p106,p112,p115" && await stat("hideRepeatShares") === "3", "remount deduped");
  await toggle("hideRepeatShares", false);
  await until(async () => await hidden() === "p112", "repeat toggle restores matching rows");
  await mount(post(102,"Agreed!",quote(99)));
  await toggle("hideRepeatShares", true);
  await until(async () => await hidden() === "" && await observer.locator("#blockedNow").textContent() === "4", "fresh repeat history after toggle");
  const mountLinkCards = async () => {
    const card = '<a href="https://example.org/story"><img alt="Article cover"></a>';
    await mount(post(150, "Worth a read!", card) + post(151, "Great", card));
  };
  await mountLinkCards();
  await until(async () => await hidden() === "p151", "modern article card deduped");
  const other = await source.context().newPage();
  try {
    await other.goto("https://x.com/home");
    await other.evaluate(html => { document.body.innerHTML = "<main>" + html + "</main>"; }, post(171, shared) + post(172, shared));
    await until(async () => await other.locator("#p171").isVisible() && await other.locator("#p172").isHidden(), "each tab keeps its own first copy");
  } finally { await other.close(); }
  await mount(post(160, shared) + post(161, shared));
  await until(async () => await source.locator("#p161").isHidden(), "article repeats before navigation");
  await source.locator("#p160").evaluate(el => el.remove());
  await source.evaluate(() => history.pushState({}, "", "/explore"));
  await until(async () => await hidden() === "", "navigation restores first share");
  // Let Brave size the actual toolbar popup. A regular tab with a preset
  // viewport misses the shrink-to-fit behavior of chrome.action.openPopup().
  await observer.evaluate(() => chrome.storage.local.set({usOnly:true, hideUnverified:true}));
  await source.bringToFront();
  await observer.evaluate(() => chrome.action.openPopup());
  await until(() => observer.evaluate(() => {
    const popup = chrome.extension.getViews({type:"popup"})[0];
    if (!popup || popup.innerWidth < 350) return false;
    const doc = popup.document;
    if (doc.querySelector("#pause").getBoundingClientRect().bottom > popup.innerHeight) return false;
    if (!doc.querySelector("#hideUnverified:not(:disabled)") || doc.querySelector("#countryOptions").hidden) return false;
    if (doc.documentElement.scrollWidth > popup.innerWidth) return false;
    return [...doc.querySelectorAll(".rule > span:not(.number)")].filter(label=>label.checkVisibility()).every(label => {
      const range = doc.createRange();
      range.selectNodeContents(label.firstChild);
      return range.getClientRects().length === 1;
    });
  }), "toolbar popup gives each filter label a full line without horizontal scrolling");
  console.log("PASS repeat shares, originals, meaningful commentary, conservative URLs, restoration, category counts and toolbar popup width");
};
