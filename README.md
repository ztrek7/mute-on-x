# Mute on X

**[Download Mute on X 2.0.1 for Brave or Chromium](https://github.com/ztrek7/mute-on-x/releases/download/v2.0.1/mute-on-x-2.0.1.zip)**

1. Download the ZIP and unzip it into a folder you’ll keep.
2. Open `brave://extensions` in Brave or `chrome://extensions` in Chromium. Turn on **Developer mode**.
3. Click **Load unpacked** and select the extracted folder containing `manifest.json`.
4. Refresh your open x.com tabs. To update an unpacked installation, replace the files in the same folder, click **Reload** on the extension card, and refresh each open X tab so it runs the updated filters and counter.

[Chrome Web Store](https://chromewebstore.google.com/detail/mute-on-x/chjcjoomddkgdidcneefljkmbjcjmbee) · [Privacy](https://www.hoosiergeekworks.com/apps/mute-on-x/privacy) · [Support](https://www.hoosiergeekworks.com/apps/mute-on-x/support)

Check the installed version in the browser’s extension manager. Store updates may arrive later than GitHub releases. Avoid enabling multiple copies at once.

## Using version 2.0.1

- Open **Feed filters** from the extension icon. New installations start with all filters off. Existing preferences carry over, including the opening-only rule for previously enabled all-caps filtering. The checkboxes hide posts locally. They never mute an account or change your X settings.
- For local-only feed filtering leave **Non-US accounts** off. The country filter is independent of language and sends author handles to X when enabled.
- **Pause tab** shows all loaded posts until you resume or reload. When filters empty the feed, use **Show hidden posts until reload** and **Resume filters** in the feed. The status explains which rules were involved. **Show all locations until reload** temporarily suspends just country checks. Resume those from the popup. These actions leave saved preferences and other tabs alone.
- Add an exact @handle under **Trusted accounts** to keep posts by that author, including their quotes, even in strict mode. The outer author controls this exception, not a reposter or a quoted account. Handles can change owners. Remove old entries if you no longer recognize them. Up to 250 handles are stored locally, shared across tabs and any allowed private windows.
- To mute a word on your X account, right-click a word or selected phrase and choose **Mute on X — review and save…**. The extension opens X’s Add muted word screen in a new active tab. Check the term, where it applies and for how long. Only choose **Save** in X if you agree. Closing before Save cancels. A missing form, sign-in prompt or expired capture may require manual entry. The extension never submits the form, retries a save or verifies your account settings. Use [X’s muted-word settings](https://x.com/settings/muted_keywords) to review changes. See [X’s guide](https://help.x.com/en/using-x/advanced-x-mute-options).

## What gets hidden

**Repeat shares** keeps the first eligible source and later commentary. Simple reactions and bare links can be hidden when their exact article URL or quoted status was already seen. Known campaign parameters such as utm_source are ignored for ordinary links. Edition parameters and fragments stay distinct. Opaque short links are never resolved over the network. Simultaneous copies of one status can collapse to one row without counting a second post. Repeated plain text across different posts is outside this rule. The tab remembers up to 1,024 source keys across scrolling and remounts. Route, search, selected timeline tab or viewer changes, disabling the rule and reloading reset that history.

**Engagement bait** covers explicit requests such as “Comment YES 👇” and “Like and share if you agree”. **Click or DM for the answer** catches a vague teaser followed by a gate. Concrete news, ordinary requests and substantive commentary usually stay. **Alert-style headlines** checks opening sirens, BREAKING and JUST IN labels. There are exceptions for some weather alerts, closures and other local bulletins. Genuine news can still be hidden. Leave this rule off if you rely on alerts.

**Repeated lines** looks for three occurrences of a sentence or line containing at least three words, two different words and twelve letters, excluding handles and links from the minimums. **Excessive formatting** checks for at least 80% uppercase over at least 20 cased letters after exclusions, six distinct tags, five consecutive exclamation or question marks, or five identical consecutive emoji. Its narrower mode only checks the opening sentence. These style rules inspect the outer post.

**Author** can hide a geographic flag, three or more emoji, or decorative mathematical lettering in the posting author’s display name. A joined family counts once. These are visual preferences and can hide legitimate organizations.

**Non-English text** checks the bodies of posts and their quotes, native translation indicators and the browser language detector. Names, isolated math symbols and short language tags alone do not determine language. A translated post can be hidden even if it now reads in English. Short messages, mixed passages and hidden originals remain uncertain. A delayed detector result can change a visible row.

**Non-US accounts** hides a row when X’s About label places its author or a quoted author outside the US. Missing, uncertain and pending results stay visible unless **Also hide unverified locations** is enabled. Strict mode can temporarily empty a cold feed. US labels and aliases match. Other recognized countries or territories, including Puerto Rico, are classified separately. A broad region can be unknown. [X infers this label from aggregate IP addresses](https://help.x.com/en/managing-your-account/how-to-change-country-settings). It does not establish citizenship or a particular post’s location.

Country checks use a read-only GET to X’s web-client About operation with the existing session, limited to x.com or api.x.com. These routes may change or be denied. The [profile location](https://docs.x.com/x-api/fundamentals/data-dictionary) is free text. The [public Mutes endpoints](https://docs.x.com/x-api/users/mutes/introduction) cover accounts. Review [X’s automation rules](https://help.x.com/en/rules-and-policies/x-automation) before using web-client lookups. Rate limits do not guarantee authorization.

Posts in hidden timelines are skipped until they appear. This keeps them out of country checks and the count of visible posts used for empty-feed recovery.

The initial demand window covers 16 nearby checks. Reading gestures or **Check more posts** renew it. One lookup is reserved at a time, at least 1.5 seconds apart, with 96 reservations per rolling hour in each regular or private partition. Denials and changed responses pause checks. Rate limiting pauses them for at least 15 minutes or a longer visible server deadline. A missing label normally lasts ten minutes in session memory and a transient failure two minutes. Known results can be reused for 30 minutes by handle or 24 hours with matching numeric identity. Anonymous viewers use document-scoped results. See the [privacy notice](distribution/listing/privacy.html).

## Counts and history

The badge shows up to 999+ and the popup shows the exact session total. A status counts once per session, across tabs, credited to the first rule that hid it. Quotes count toward the enclosing post. A completed missing-label result counts in strict mode. Temporary failures, pending checks and unidentified statuses do not count. Filtering continues if counting pauses at the regular 100,000-post limit or on storage failure. A browser restart starts a new session. **Details** has the regular lifetime count, diagnostics, optional session-only location results and a confirmation for **Clear history and cache**. Clearing retains trusted accounts, switches, lookup pacing and X mutes. Active feeds can populate fresh entries.

## Source and verification

See [Development](DEVELOPING.md) for isolated tests and packaging. Each release includes a ZIP and a SHA-256 checksum. The runtime is licensed under the [MIT License](LICENSE).
