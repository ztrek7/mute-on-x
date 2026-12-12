const assert = require("node:assert/strict");

module.exports = async function ({source, observer, until}) {
  const keys = ["hideNameFlag", "hideNameEmoji", "hideDecorativeName"];
  for (const key of keys) assert.equal(await observer.locator("#" + key).isChecked(), false);
  await source.goto("https://x.com/shared-feed");
  await source.evaluate(() => {
    const data = [
      ["plain", "José · Łukasz · 山田"],
      ["flag", "Sam 🇨🇦"],
      ["images", 'Sam <img alt="👩🏿‍💻"><img aria-hidden="true" alt="🎸"><img alt="☕">'],
      ["two", "Sam 👨‍👩‍👧‍👦👍🏽"],
      ["otherFlag", "Sam 🏳️‍🌈🇺🇳"],
      ["modern", "𝗦𝗮𝗺"],
      ["compact", "𝓢𝓪𝓶"],
      ["several", "Sam 🇺🇸☕🎸"],
      ["hidden", 'Sam<span hidden>🇺🇸🎸☕</span>'],
      ["unrelated", "Sam"],
      ["late", 'Sam <img alt="">']
    ];
    document.querySelector("main").innerHTML = data.map(([id, name], i) => {
      const link = '<a href="/sam">' + name + '</a>';
      const byline = id === "modern" ? link : '<div data-testid="User-Name">' +
        (id === "compact" ? '<span>' + name + '</span>' : link) +
        '<a href="/sam"><span>@sam</span></a></div>';
      const extras = id === "unrelated" ? '<div data-testid="socialContext">𝓢𝓪𝓶 🇺🇸🎸☕ reposted</div>' +
        '<div data-testid="quoteTweet"><div data-testid="User-Name"><a href="/quoted">𝓢𝓪𝓶 🇺🇸🎸☕</a></div></div>' : '';
      return '<article id="' + id + '" data-testid="tweet">' + byline +
        '<a href="/sam/status/' + (1000+i) + '"><time>1m</time></a>' +
        '<div data-testid="tweetText">𝓢𝓪𝓶 🇺🇸🎸☕</div>' + extras + '</article>';
    }).join("");
  });
  const hidden = () => source.locator("main > article").evaluateAll(rows =>
    rows.filter(el => !el.checkVisibility()).map(el => el.id).sort());
  const expect = (...ids) => until(async () => (await hidden()).join() === ids.sort().join(),
    "hidden rows should be " + ids.join(", "));
  const toggle = (i, enabled) => observer.locator("#" + keys[i]).setChecked(enabled);
  await expect();
  await toggle(0, true); await expect("flag", "several");
  await toggle(1, true); await expect("flag", "several", "images");
  await toggle(2, true); await expect("flag", "several", "images", "modern", "compact");
  await until(async () => (await observer.locator("#blockedNow").textContent()) === "5", "distinct post count");
  for (const [i, n] of [2, 1, 2].entries()) {
    assert.equal(await observer.locator('[data-count="' + keys[i] + '"]').textContent(), String(n));
  }
  await source.locator("#late img").evaluate(img => img.alt = "🇨🇦");
  await expect("flag", "several", "images", "modern", "compact", "late");
  await source.locator("#late img").evaluate(img => img.alt = "");
  await toggle(0, false); await expect("several", "images", "modern", "compact");
  await toggle(1, false); await expect("modern", "compact");
  await toggle(2, false); await expect();
  console.log("PASS author filter toggles, rendered emoji, ordinary names, outer author, overlap counts and restoration");
};
