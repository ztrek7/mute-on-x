# Mute on X distribution

Use [the build and verification instructions](../DEVELOPING.md#package) to generate the unsigned ZIP and SHA-256 sidecar. The [privacy notice](listing/privacy.html) describes the 2.0.0 release. The [hosted policy](https://www.hoosiergeekworks.com/apps/mute-on-x/privacy) also covers users of the previous release. Review the [store privacy fields](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy) whenever data handling changes.

## Listing description

Right-click a word or select a phrase on x.com and choose Mute on X. Review the word, scope and duration in the new X tab. Choose Save in X to confirm, or close the tab to cancel. Your original feed stays open.

Choose which posts to hide. Filter repeat shares, engagement bait, clickbait, repeated lines, alert headlines, excessive formatting, non-English text and selected display-name styles. Keep posts from trusted handles. Pause filtering in one tab, see why posts were hidden or clear counts and cached results in Details.

All filters start off. Feed checks run locally unless you enable country checks, which send author handles to X using your signed-in session. Country labels can be missing or inaccurate. Filters may hide real news or alerts. Prefilling a mute also exposes the selected term to X before you save.

Mute on X is open source under the MIT License. Read the source at https://github.com/ztrek7/mute-on-x and see https://www.hoosiergeekworks.com/apps/mute-on-x for verification instructions.

## Single purpose and permissions

Mute on X helps you control what you see on X by reviewing selected words for muting and applying optional feed filters. Context menus provide the review command. Storage keeps preferences, trusted handles, counts, request limits and optional cached location results. Page scripts on https://x.com/ capture your selection, prefill the form, read posts and apply the filters. Optional country checks use your existing X session and the ct0 cookie as a CSRF header to request account labels from X. No remote executable code, advertising or developer-operated collection service is used.
