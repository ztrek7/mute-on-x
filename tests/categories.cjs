const assert = require("node:assert/strict");

module.exports = async function ({source, observer, until}) {
  const flags = ["hideEngagementBait", "hideAllCaps", "hideWithheldPayoff"];
  const repeated = "These details keep coming back.";
  const flagsEmoji = '<img alt="🏳️‍🌈" aria-hidden="true">'.repeat(5);
  const cases = [
    ["command", "Reply YES"],
    ["loyalty", "Repost to prove your loyalty."],
    ["gate", "Want the answer? Reply YES to unlock it."],
    ["both", "REPLY YES!!!!!"],
    ["click", "You won’t believe what happened next. Click the link for the answer. https://example.com/news"],
    ["dm", "Want the answer? DM me to find out."],
    ["concrete", "Want the answer? The meeting starts at six. Click here for the agenda."],
    ["ordinaryDM", "DM me for our opening hours."],
    ["question", "Did the repair work? Reply yes or no so we can close the ticket."],
    ["promo", "Our new book is out. Follow us for event dates."],
    ["rsvp", "Reply YES to confirm your appointment."],
    ["reported", "The post said “repost to prove your loyalty”."],
    ["upper", "These: TWENTY CHARACTERS OF SHOUTING HERE"],
    ["short", "BIG NEWS! Details follow."],
    ["exact", "ABCDEFGHIJKLMNOPqrst"],
    ["below", "ABCDEFGHIJKLMNO pqrst"],
    ["acronyms", "NASA HTTP HTTPS JSON CPU GPU TCP SSH USB"],
    ["url", "Read https://example.org/WATCHTHISNOW!!!!! @ABCDEFGHIJKLMNOP #BIGNEWS"],
    ["alert", "TORNADO WARNING FOR HOWARD COUNTY UNTIL NOON"],
    ["tags", "Today #one #two #three #four #five #six"],
    ["few", "#one #two #three #four #five"],
    ["marks", "Really?!?!?"],
    ["emoji", "🎉🎉🎉🎉🎉"],
    ["separate", "🎉🎉🎉🎉 🎉"],
    ["image", flagsEmoji],
    ["repeat", [repeated, repeated, repeated].join("<br>")],
    ["quote", 'Context follows.<div data-testid="quoteTweet"><div data-testid="tweetText">REPLY YES!!!!!</div></div>'],
  ];
  await source.evaluate(cases => {
    document.body.innerHTML = "<main>" + cases.map(([id, text], i) =>
      '<article id="' + id + '" data-testid="tweet"><a href="/tester/status/' + (200+i) +
      '"><time>Today</time></a><div data-testid="tweetText">' + text + '</div></article>').join("") + "</main>";
  }, cases);
  const hidden = () => source.locator("main > article").evaluateAll(rows => rows.filter(row => !row.getClientRects().length).map(row => row.id));
  const expect = (...ids) => until(async () => JSON.stringify((await hidden()).sort()) === JSON.stringify([...ids].sort()), "hidden: " + ids.join(", "));
  const toggle = (flag, on) => observer.locator("#" + flag).setChecked(on);
  for (const flag of flags) assert.equal(await observer.locator("#" + flag).isChecked(), false);
  await expect();
  const bait = ["command","loyalty","gate","both"];
  const clicks = ["click","dm"];
  const format = ["both","upper","exact","tags","marks","emoji","image"];
  await toggle(flags[0], true); await expect(...bait);
  await toggle(flags[1], true); await expect(...new Set([...bait,...format]));
  await toggle(flags[2], true); await expect(...new Set([...bait,...format,...clicks]));
  await until(async () => await observer.locator("#blockedNow").textContent() === String(new Set([...bait,...format,...clicks]).size), "overlap counted once");
  await toggle(flags[0], false); await expect(...format,...clicks);
  await toggle(flags[1], false); await expect(...clicks);
  await toggle(flags[2], false); await expect();

  await toggle("hideRepeatedText", true); await expect("repeat");
  await toggle("hideRepeatedText", false); await expect();
  // Simulate a saved preference from before formatting modes existed.
  await observer.evaluate(async () => {
    await chrome.storage.local.set({hideAllCaps:true});
    await chrome.storage.local.remove("broadFormatting");
  });
  await observer.reload();
  assert.equal(await observer.locator("#styleRule").inputValue(), "opening");
  assert.equal(await observer.locator("#hideAllCaps").isChecked(), true);
  await until(async () => (await hidden()).includes("short") && !(await hidden()).includes("tags"), "legacy rule still scoped to the opening");
  await observer.locator("#styleRule").selectOption("formatting"); await expect(...format);
  await observer.reload(); assert.equal(await observer.locator("#styleRule").inputValue(), "formatting");
  await source.locator("#image img").first().evaluate(img => img.alt="🙂");
  await expect(...format.filter(id => id !== "image"));
  await toggle(flags[1], false); await expect();
  // Exercise all three categories alongside both existing filters with the
  // fixture's Canadian and US authors; every network response stays local.
  await source.goto("https://x.com/fixture/feed");
  await source.bringToFront();
  await source.evaluate(() => {
    const main = document.querySelector("main");
    for (const row of [...main.children]) {
      if (!["us", "nonus", "mixed"].includes(row.id)) row.remove();
    }
    for (const [id, body] of [["ask","Reply YES"], ["loud","Wow?!?!?"], ["link","Want the answer? DM me to find out."]]) {
      const row = document.getElementById("us").cloneNode(true);
      row.id = id;
      row.querySelector('[data-testid="tweetText"]').textContent = body;
      main.append(row);
    }
  });
  for (const flag of flags) await toggle(flag, true);
  await expect("ask", "loud", "link");
  await toggle("hideNonEnglish", true); await expect("ask", "loud", "link", "mixed");
  await toggle("usOnly", true); await expect("ask", "loud", "link", "mixed", "nonus");
  for (const flag of flags) await toggle(flag, false);
  await expect("mixed","nonus");
  await toggle("hideNonEnglish", false); await expect("nonus");
  await toggle("usOnly", false); await expect();
  // A timeline can reveal a group without changing any article's own text.
  await source.evaluate(() => {
    const post = (id, text) => '<article id="' + id + '"><div dir="auto" class="whitespace-pre-wrap"><span>' +
      text + '</span></div></article>';
    document.body.innerHTML = '<main>' + post("ready", "JUST IN: An update.") +
      '<section aria-hidden="true">' +
      post("headline", "BREAKING: Nvidia awards CFO Colette Kress $20.25 million in compensation for serving just 11 days as interim CEO, during which the company lost &gt;$1 trillion in value.") +
      post("command", "Reply YES") + post("format", "Really?!?!?") +
      post("teaser", "Want the answer? DM me to find out.") +
      post("plain", "They are breaking ground on Monday.") + '</section></main>';
  });
  for (const key of ["hideAlertHeadlines", ...flags]) await toggle(key, true);
  const hiddenArticles = () => source.locator("main article").evaluateAll(rows =>
    rows.filter(row => !row.getClientRects().length).map(row => row.id).sort().join(","));
  await until(async () => await hiddenArticles() === "ready", "initial scan skips the hidden group");
  await source.locator("main section").evaluate(group => group.removeAttribute("aria-hidden"));
  await until(async () => await hiddenArticles() === "command,format,headline,ready,teaser", "revealed group rechecked");
  await toggle("hideAlertHeadlines", false);
  await until(async () => await hiddenArticles() === "command,format,teaser", "headlines restored independently");
  for (const key of flags) await toggle(key, false);
  await until(async () => await hiddenArticles() === "", "revealed group restored");
  console.log("PASS Polymarket headline and independent category filters after a timeline group is revealed");
  console.log("PASS independent language and location with all three categories");
  console.log("PASS opt-in categories, thresholds, exemptions, legacy mode, restored rows and distinct blocked counts");
};
