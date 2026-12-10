# Mute on X distribution

Build the current release from the checkout root with `npm run package` and check its contents with `npm run verify:package`. The unsigned ZIP and SHA-256 checksum are in `dist/`. The ZIP contains the extension runtime. Listing text and the privacy page are maintained here. [Build and test instructions](../DEVELOPING.md)

Supply the publisher’s verified contact details. Host the [privacy policy](listing/privacy.html) at a publicly accessible HTTPS URL, enter it on the Privacy tab, and review and certify the data disclosures. The policy describes muted-word submission, the optional feed filters, the ct0 cookie used for the mute and location requests as X’s CSRF header, X-only network use, and the filter and count data stored in the browser. All executable code is in the package. [Privacy fields](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy)

**Listing description**

Right-click a word on x.com, or select a phrase and right-click it. Choose **Mute on X**. If X’s **Add muted word** form opens in a new tab, review the prefilled word, scope, and duration. Click **Save** in X to confirm. Closing the form before saving cancels this mute. Your original feed stays open. When the extension can check and save the word directly, you’ll see confirmation on the feed instead.

The popup can hide repeated shares, engagement bait, withheld-answer clickbait, shouting and formatting spam, repeated lines, alert headlines, non-English posts, and posts from non-US or unverified locations. Each filter is optional and shows its own session count. Repeat shares compares article links and quoted post IDs in tab memory and keeps shares that add commentary. The location filter requests account-location labels from X. The other filters run locally.

**Single purpose and permissions**

Mute on X lets you mute a word you choose and optionally hide feed posts by account location, language, content formatting, repetition, or explicit bait patterns. The context-menu permission supplies the mute command. Storage keeps the filter switches, block counts, paced-request timestamps, and location results described in the privacy policy. Page scripts run on https://x.com/. The mute command uses the current document’s X session and CSRF cookie to send the selected term and options to X. The optional country filter also uses that session and cookie to retrieve location labels from X. The extension does not operate its own collection service.
