// Read the post body and its byline separately from X's navigation, social
// context ("reposted"), link previews, and quoted posts.
const feedPosts = (() => {
  const bodySelector = '[data-testid="tweetText"], div[dir="auto"].whitespace-pre-wrap';
  const quoteSelector = '[data-slot="embedded-tweet-frame"],[data-testid="quoteTweet"],article,[role="link"]';
  const handlePattern = /^@([a-z0-9_]{1,15})$/i;
  const unknownLang = /^(?:en|und|zxx|mul|art|q[a-t][a-z]|x)(?:-|$)/i;
  const translationPanel = '[data-testid="translation"],[data-testid="tweetTranslation"],[data-testid="translatedTweetText"],[data-slot="post-translation"],[data-slot="translated-text"]';
  const originalControl = /^(?:show|view|see) original(?: (?:post|text|tweet))?$/i;
  const translatedLabel = /^(?:auto[- ]?)?translated (?:from (?!(?:the )?original\b)[\p{L}\p{M} .()’-]{1,50}(?: by [\p{L} ]+)?|by (?:Grok|Google|Microsoft|Bing)(?: Translate| Translator)?)[.]?$/iu;

  function hasAttribution(value) {
    // X can combine its attribution and original-text action into one label.
    const caption = value.replace(/\s*[-–—·•|]\s*(?:show|view|see) original(?: (?:post|text|tweet))?$/i, "");
    return translatedLabel.test(caption);
  }

  const visibilityEvidence = bodySelector + "," + translationPanel +
    ',[data-testid="User-Name"],[aria-label*="translat" i],[aria-label*="original" i]';

  function isTranslationLabel(value) {
    const text = value?.trim();
    return !!text && (originalControl.test(text) || hasAttribution(text));
  }

  function visibilityAffectsLanguage(el) {
    if (el.closest('svg,[data-testid="tweetPhoto"],[data-testid="card.wrapper"],[data-testid="socialContext"]')) return false;
    return el.matches(visibilityEvidence) || el.querySelector(visibilityEvidence) !== null ||
      !!el.closest('[data-testid="User-Name"]') || /translat|original/i.test(el.textContent);
  }

  function displaysTranslation(article) {
    // A native translation may replace the original or appear underneath it.
    // Ignore user-authored prose, profile names, cards and hidden templates.
    const ignored = '[data-testid="User-Name"],[data-testid="card.wrapper"],[data-testid="socialContext"],[data-testid="tweetPhoto"],[hidden],[aria-hidden="true"]';
    const excludedText = bodySelector + "," + ignored;
    for (const panel of article.querySelectorAll(translationPanel)) {
      if (panel.closest(ignored) || panel.parentElement.closest(bodySelector)) continue;
      const body = panel.matches(bodySelector + ',[data-testid="translatedTweetText"],[data-slot="translated-text"]') ? panel : panel.querySelector(bodySelector);
      if (body && !body.closest(ignored) && body.textContent.trim()) return true;
    }
    const actions = 'button,[role="button"],a';
    for (const el of article.querySelectorAll(actions + ',[aria-label]')) {
      if (el.closest(excludedText)) continue;
      if (el.matches('a[href]:not([href^="#"])') &&
          (/^\/\w+\/?$/.test(el.pathname) || el.pathname?.includes("/status/"))) continue;
      const label = el.getAttribute("aria-label")?.trim() || "";
      if (hasAttribution(label)) return true;
      if (!el.matches(actions)) continue;
      const text = el.textContent.trim().replace(/\s+/g, " ");
      if (originalControl.test(label) || originalControl.test(text) || hasAttribution(text)) return true;
    }
    // The attribution can be plain text, with the language or provider in a
    // separate inline element. Inspect its enclosing label only on a text hit.
    const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!/^(?:auto[- ]?)?translated\b/i.test(node.data.trimStart())) continue;
      const parent = node.parentElement;
      if (parent.closest(excludedText + ",a[href],script,style")) continue;
      if (hasAttribution(node.data.trim())) return true;
      for (let el = parent; el && el !== article; el = el.parentElement) {
        const text = el.textContent.trim().replace(/\s+/g, " ");
        if (text.length > 100 || el.querySelector(bodySelector)) break;
        if (hasAttribution(text)) return true;
      }
    }
    return false;
  }
  function permalink(value) {
    if (!value) return null;
    try {
      const url = new URL(value, location.origin);
      if (url.origin !== location.origin) return null;
      const match = /^\/(\w{1,15}|i\/web)\/status\/(\d{1,20})(?:\/(photo|video)\/[1-9]\d*)?\/?$/i.exec(url.pathname);
      if (!match) return null;
      const handle = match[1].toLowerCase();
      return {id:match[2], handle:handle === "i" || handle === "i/web" ? null : handle, media:match[3]};
    } catch { return null; }
  }
  function quoteRoots(article) {
    return [...article.querySelectorAll(quoteSelector)].filter(el =>
      !el.matches('[role="link"]') || el.matches('[data-slot="embedded-tweet-frame"],[data-testid="quoteTweet"]') ||
      !!el.querySelector('[data-testid="User-Name"], [data-testid="tweetText"]') ||
      [...el.querySelectorAll('span')].some(span => handlePattern.test(span.textContent.trim()))
    ).filter(el => !el.closest('[data-testid="card.wrapper"]') &&
      !(el.matches("article") && el.parentElement.closest('[data-slot="embedded-tweet-frame"]')));
  }
  // Only a single-post wrapper owns its URL. A transparent sibling link is
  // the click target in some timelines; other links can refer to other posts.
  function rowPermalinks(article) {
    const parent = article.parentElement;
    if (!parent?.matches("div,li,[role=link],[role=listitem]")) return [];
    const sibling = article.previousElementSibling || article.nextElementSibling;
    if (sibling && (parent.childElementCount !== 2 || !sibling.matches("a[href]:empty"))) return [];
    return [parent.dataset.href, sibling?.getAttribute("href")];
  }
  function author(root, within, quote, byline, postIds) {
    const primary = [], secondary = [], media = [];
    for (const value of [root.dataset.href || root.getAttribute("href"), ...(!quote ? rowPermalinks(root) : [])]) {
      const ref = permalink(value);
      if (ref) primary.push(ref);
    }
    const excluded = bodySelector + ',[data-testid="socialContext"],[data-testid="card.wrapper"],[data-testid*="birdwatch" i],[data-testid*="communityNote" i],[data-testid*="attribution" i]';
    const bylineHandles = new Set();
    for (const el of byline?.querySelectorAll("a[href]") || []) {
      const match = el.origin === location.origin && /^\/(\w{1,15})\/?$/.exec(el.pathname);
      if (match && within(el)) bylineHandles.add(match[1].toLowerCase());
    }
    let outerBody;
    for (const link of root.querySelectorAll('a[href*="/status/"]')) {
      if (!within(link) || link.closest(excluded)) continue;
      const ref = permalink(link.getAttribute("href"));
      if (!ref) continue;
      if (link.querySelector("time") || byline?.contains(link)) primary.push(ref);
      else if (ref.media) {
        // Media without a timestamp requires both a matching native byline
        // and a media target. A creator/quoted/status action link is not proof.
        const mediaBox = '[data-testid="tweetPhoto"],[data-testid="videoPlayer"],[data-testid="videoComponent"]';
        if (bylineHandles.size === 1 && bylineHandles.has(ref.handle) &&
            (link.closest(mediaBox) || link.querySelector(mediaBox + ",img,video"))) media.push(ref);
      } else {
        // Older headers use a plain link before the text instead of <time>.
        // Links in footers and credits lack that evidence of ownership.
        outerBody ??= [...root.querySelectorAll(bodySelector)].find(within);
        const inHeader = outerBody ? (link.compareDocumentPosition(outerBody) & Node.DOCUMENT_POSITION_FOLLOWING) :
          root.firstElementChild === link;
        if (inHeader && (!bylineHandles.size || bylineHandles.has(ref.handle)) &&
            !link.closest('[data-testid="videoPlayer"],[data-testid="videoComponent"]')) secondary.push(ref);
      }
    }
    const handles = new Set();
    for (const ref of primary.length ? primary : media.length ? media : secondary) {
      if (ref.handle) handles.add(ref.handle);
      postIds?.add(ref.id);
    }
    const identity = byline || (!handles.size && quote ? root : null);
    for (const node of identity?.querySelectorAll("span") || []) {
      if (!within(node) || node.closest(bodySelector)) continue;
      const name = handlePattern.exec(node.textContent.trim());
      if (name) handles.add(name[1].toLowerCase());
    }
    return handles.size === 1 ? handles.values().next().value : null;
  }
  function renderedName(container, compact) {
    if (!container.childElementCount && !/[^\x00-\x7f]/.test(container.textContent)) return container.textContent.trim();
    let text = "";
    function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) { text += node.data; return; }
      if (node.nodeType !== Node.ELEMENT_NODE ||
          node.matches('time,button,[role="button"],svg,[data-testid*="badge" i],[hidden],[aria-hidden="true"]:not(img)') ||
          (compact && node.matches("a"))) return;
      const css = getComputedStyle(node);
      if (css.display === "none" || css.visibility === "hidden" || css.opacity === "0") return;
      if (node.tagName === "IMG") {
        if (emojiCluster.test(node.alt)) text += node.alt;
        return;
      }
      for (const child of node.childNodes) walk(child);
    }
    walk(container);
    return text.trim();
  }
  function displayName(root, byline, handle, within) {
    for (const link of (byline || root).querySelectorAll("a[href]")) {
      if (!within(link) || link.origin !== location.origin ||
          !/^\/\w{1,15}\/?$/.test(link.pathname) ||
          (handle && link.pathname.split("/")[1].toLowerCase() !== handle) ||
          (!handle && !byline) ||
          link.closest(bodySelector + ',[hidden],[aria-hidden="true"],[data-testid="socialContext"],[data-testid="card.wrapper"],[role="button"]')) continue;
      const text = renderedName(link, false);
      if (text && !handlePattern.test(text)) return text;
    }
    return byline ? renderedName(byline, true) : "";
  }
  const sentences = new Intl.Segmenter(undefined, {granularity:"sentence"});
  function startsInCaps(text) {
    const prose = text.replace(/(?:https?:\/\/|www\.)[^\s]+|@[\w]+/gi, " ").trim();
    // Keep dotted initialisms and titles with the words they introduce.
    // Social posts also start follow-up sentences with lowercase letters.
    const forSegmentation = prose
      .replace(/\.{3,}/g, "…")
      .replace(/\b(?:(?:[A-Z]\.){2,}|(?:MR|MRS|MS|DR|PROF|ST|MT|FT|JR)\.)(?=[ \t]+[\p{L}&/])/gu, token => token.replaceAll(".", "·"))
      .replace(/(?<![\p{L}\p{N}])\p{Lu}\.(?=[ \t]+\p{Lu}[\p{Ll}.])/gu, token => token.replace(".", "·"))
      .replace(/\.[ \t]+(?=\p{Lowercase})/gu, ".\n");
    for (const {segment} of sentences.segment(forSegmentation)) {
      if (!/[\p{L}\p{N}]/u.test(segment)) continue;
      return /\p{Lu}/u.test(segment) && !/(?!\p{Uppercase})\p{L}/u.test(segment);
    }
    return false;
  }
  function hasRepeatedText(text) {
    const lines = new Map(), fragments = new Map();
    function thirdOccurrence(counts, unit) {
      const key = unit.normalize("NFKC").trim().toLowerCase().replace(/\s+/gu, " ").replace(/[.!?…。！？]+$/u, "").trimEnd();
      // Link targets and handles don't supply the substantive words.
      const prose = key.replace(/(?:https?:\/\/|www\.)\S+|@[\w]+|\b(?:[\w-]+\.)+[a-z]{2,}(?:[/?#]\S*)?/giu, " ");
      const words = prose.match(/\p{L}[\p{L}\p{M}]*/gu) || [];
      if (words.length < 3 || new Set(words).size < 2 || (prose.match(/\p{L}/gu) || []).length < 12) return false;
      const count = (counts.get(key) || 0) + 1;
      counts.set(key, count);
      return count === 3;
    }
    // Track the two kinds separately: a one-sentence line is one occurrence.
    for (const line of text.split(/[\r\n\u2028\u2029]+/u)) {
      if (thirdOccurrence(lines, line)) return true;
      for (const {segment} of sentences.segment(line))
        if (thirdOccurrence(fragments, segment)) return true;
    }
    return false;
  }
  // Prefer keeping time-sensitive local bulletins over matching their style.
  const bulletin = /^(?:(?:🚨|🔴|⚠️?|breaking(?: news)?|just in|news alert)[\s:!|–—-]*)*(?:(?:tornado|hurricane|tsunami|flash flood|flood|winter storm|severe thunderstorm) (?:warning|watch)|amber alert|evacuation order|boil water (?:notice|advisory)|schools? (?:closed|closures?|delayed)|(?:road|bridge) closed|donations needed (?:at|for) (?:the )?shelter)\b/iu;
  function hasAlertOpening(text) {
    const opening = text.normalize("NFKC").replace(/[\u200b\u200e\u200f\ufe0e\ufe0f]/gu, "").trimStart();
    if (bulletin.test(opening) || /^breaking:\s*(?:my|a|the) (?:personal )?record\b/i.test(opening)) return false;
    if (/^BREAKING(?: NEWS)?\s+[A-Z][a-z]/u.test(opening) &&
        !/^breaking (?:down|ground|the|a|my|bad|records?)\b/i.test(opening)) return true;
    if (opening.startsWith("🚨")) return true;
    const [first] = opening.split(/[:!|\r\n\u2028\u2029–—]|\s+-|-\s+/u, 1);
    const label = first.replace(/^(?:[🔴⚠]\s*)+/u, "").trim().replace(/\s+/gu, " ");
    return /^(?:#?\s*(?:breaking(?: news)?|just in|news alert)|#(?:breakingnews|justin|newsalert))$/iu.test(label);
  }
  // Match the whole request. Quoting bait, asking a real question or giving
  // a reason to respond should not trip a keyword buried in ordinary prose.
  function hasEngagementBait(text) {
    const ask = text.normalize("NFKC").trim().replace(/\s+/gu, " ").replace(/(?:\s*👇\p{Emoji_Modifier}?)+$/gu, "");
    if (/^(?:like (?:and|&) (?:share|repost) if you agree|follow me for the secret|(?:reply|comment) ["“]?yes["”]? to get (?:my|the|a) free (?:guide|template|ebook|course))[.!]*$/iu.test(ask)) return true;
    return /^(?:reply|comment)\s+(?:with\s+)?["'“‘]?(?:yes|agree|amen)["'”’]?(?:\s+if you agree)?[.!]*$/iu.test(ask) ||
      /^(?:like|repost|retweet|share)(?: this(?: post)?)? to prove (?:your loyalty|you(?:’|')?re (?:a true fan|loyal))[.!]*$/iu.test(ask) ||
      /^(?:want (?:the answer|the secret)\? )?(?:like|follow|repost|retweet|comment|reply)(?: (?:and |& )(?:like|follow|repost|retweet))?(?: (?:this post|below|["'“‘]?yes["'”’]?))? to (?:unlock|reveal|get) (?:the (?:answer|secret|reveal)|it)[.!]*$/iu.test(ask);
  }
  function hasWithheldPayoff(text) {
    // Both halves must account for the entire post. A named subject or
    // concrete explanation is a reason to leave ordinary promos/news alone.
    const prose = text.normalize("NFKC").trim().replace(/\s+/gu, " ")
      .replace(/\s+(?:https?:\/\/|www\.)\S+$/iu, "");
    const teaser = /^(?:you (?:won['’]t|will not) believe (?:what happened next|the answer)|want (?:the answer|to know what happened next)|what happened next will shock you|the last one will shock you)[?!.…:–—]+\s*/iu;
    const hook = teaser.exec(prose);
    if (!hook) return false;
    const gate = prose.slice(hook[0].length);
    if (/^(?:link in (?:my )?bio|read more below)[.!]*$/iu.test(gate)) return true;
    return /^(?:click (?:here|the link(?: below)?)|open the link|dm me) (?:to (?:find out|(?:unlock|reveal|get|see) the (?:answer|secret))|for the (?:answer|reveal|secret))[.!]*$/iu.test(gate);
  }
  const graphemes = new Intl.Segmenter(undefined, {granularity:"grapheme"});
  const emojiCluster = /^\p{RGI_Emoji}$/v;
  const geographicFlag = /^(?:\p{RGI_Emoji_Flag_Sequence}|\p{RGI_Emoji_Tag_Sequence})$/v;
  // Mathematical alphabets and their older Letterlike Symbols code points.
  // Only letters qualify; accents, other scripts and ordinary digits stay visible.
  const decorativeLetter = /[\p{L}&&[\u{1D400}-\u{1D7FF}\u2102\u210A-\u210E\u2110-\u2113\u2115\u2119-\u211D\u2124\u2128\u212C-\u212D\u212F-\u2131\u2133-\u2134]]/v;
  function authorNameReason(name, settings) {
    let count = 0;
    if (settings.hideNameFlag || settings.hideNameEmoji) {
      for (const {segment} of graphemes.segment(name)) {
        if (settings.hideNameFlag && segment !== "🇺🇳" && geographicFlag.test(segment)) return "hideNameFlag";
        if (settings.hideNameEmoji && emojiCluster.test(segment)) count++;
      }
      if (count >= 3) return "hideNameEmoji";
    }
    return settings.hideDecorativeName && decorativeLetter.test(name) ? "hideDecorativeName" : null;
  }
  const acronyms = /\b(?:[A-Z]\.){2,}|\b(?:AI|API|ASCII|BIOS|CEO|CPU|CSS|DNS|ESA|EU|FAQ|FBI|FEMA|GPU|GPS|HDMI|HTML|HTTP|HTTPS|IBM|IP|JSON|NASA|NATO|NWS|PDF|RAM|RGB|SDK|SQL|SSH|TCP|TLS|UK|URL|US|USA|USB|UTF|XML)\b/gu;
  function hasExcessiveFormatting(text) {
    const prose = text.replace(/(?:https?:\/\/|www\.)\S+|\b(?:[\w-]+\.)+[a-z]{2,}\/\S*/giu, " ");
    if (bulletin.test(prose.trimStart())) return false;
    // Six different tags, not a URL fragment or the same topic echoed twice.
    const tags = new Set();
    const words = prose.replace(/(?<![\p{L}\p{M}\p{N}_])([#@])([\p{L}\p{M}\p{N}_]+)/gu, (_, prefix, name) => {
      if (prefix === "#") tags.add(name.toLowerCase());
      return " ";
    });
    if (tags.size >= 6 || /[!?！？]{5}/u.test(words)) return true;
    if (/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u.test(words)) {
      let previous = "", run = 0;
      for (const {segment} of graphemes.segment(words)) {
        run = segment === previous ? run + 1 : 1;
        if (run === 5 && emojiCluster.test(segment)) return true;
        previous = segment;
      }
    }
    const letters = words.replace(acronyms, "");
    const count = (letters.match(/\p{Cased}/gu) || []).length;
    return count >= 20 && (letters.match(/\p{Uppercase}/gu) || []).length >= 0.8 * count;
  }
  function styleText(body, includeEmojiSequences) {
    if (!body.childElementCount) return body.textContent.trim();
    const quotes = new Set(quoteRoots(body));
    const skip = 'button,[role="button"],script,style,svg,[hidden],[data-testid="card.wrapper"],[data-testid="User-Name"],[data-testid="socialContext"],[data-testid="tweetPhoto"]';
    const pieces = [];
    function visit(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        pieces.push(node.data);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE || quotes.has(node) || node.matches(skip)) return;
      // A native emoji image may itself be aria-hidden. Keep only emoji alt
      // text, never media descriptions or content inside a hidden wrapper.
      if (node.tagName === "IMG") {
        const alt = node.alt.trim();
        if ((includeEmojiSequences && emojiCluster.test(alt)) || /^\p{Extended_Pictographic}[\uFE0E\uFE0F]?$/u.test(alt)) pieces.push(alt);
        return;
      }
      if (node.getAttribute("aria-hidden") === "true") return;
      const block = node.tagName === "DIV" || node.tagName === "P";
      if (block || node.tagName === "BR") pieces.push("\n");
      for (const child of node.childNodes) visit(child);
      if (block) pieces.push("\n");
    }
    visit(body);
    return pieces.join("").trim();
  }
  function bodyText(el) {
    if (!el.childElementCount) return el.textContent.trim();
    const clone = el.cloneNode(true);
    clone.querySelectorAll('button,[role="button"],script,style,[hidden],[aria-hidden="true"]').forEach(node => node.remove());
    for (const link of clone.querySelectorAll("a[href]")) {
      const label = link.textContent.trim();
      if (/^(?:https?:|www\.|@)/i.test(label) || /^(?:[\w-]+\.)+[a-z]{2,}(?:[/?#]\S*)?$/i.test(label) || link.hostname === "t.co")
        link.replaceWith(" ");
    }
    clone.querySelectorAll("br").forEach(node => node.replaceWith("\n"));
    for (const block of clone.querySelectorAll("div,p")) {
      block.before("\n");
      block.after("\n");
    }
    return clone.textContent.trim();
  }
  // Use only a specific destination already exposed in the DOM. Never resolve
  // short links over the network or infer that similar headlines are one story.
  function articleUrl(link) {
    try {
      const href = new URL(link.href);
      const url = href.hostname === "t.co" ? new URL(link.title) : href;
      if (!["https:", "http:"].includes(url.protocol) || url.username || url.password ||
          /(^|\.)(x\.com|twitter\.com|t\.co)$/i.test(url.hostname) || url.pathname === "/") return null;
      // Only remove known campaign fields. Preserve edition, order, fragments
      // and original escaping of every other parameter, including signed URLs.
      if (!/[?&](?:signature|sig|token|x-amz-signature)=/i.test(url.search)) {
        url.search = url.search.slice(1).split("&").filter(pair =>
          !/^(?:utm_(?:source|medium|campaign|term|content|id)|fbclid|gclid)=/i.test(pair)).join("&");
      }
      return url.href;
    } catch { return null; }
  }

  function shareInfo(article, quotes, quoteIds) {
    if (!quotes.length && !article.querySelector('a[href^="http"]')) return null;
    const outsideQuote = el => !quotes.some(q => q.contains(el));
    const ownBodies = [...article.querySelectorAll(bodySelector)].filter(el =>
      outsideQuote(el) && !el.parentElement.closest(bodySelector) &&
      !el.closest('[hidden],[aria-hidden="true"],[data-testid="User-Name"],[data-testid="card.wrapper"],' + translationPanel));
    const distinctQuotes = quotes.filter(q => !quotes.some(other => other !== q && other.contains(q)));
    const extras = article.querySelectorAll('[data-testid="tweet-text-show-more-link"],[data-testid="tweetPhoto"],video,a[href*="/photo/"],[data-testid^="cardPoll"],' + translationPanel);
    if (ownBodies.length > 1 || distinctQuotes.length > 1 ||
        [...extras].some(outsideQuote)) return null;
    const targets = new Set();
    if (distinctQuotes.length) {
      if (quoteIds.size !== 1) return null;
      targets.add("post:" + [...quoteIds][0]);
    }
    if (!ownBodies.length) return targets.size ? {key: [...targets][0], reactionOnly:true} : null;
    const copy = ownBodies[0].cloneNode(true);
    // Remove embedded quoted content before inspecting the author's caption.
    quoteRoots(copy).forEach(q => q.remove());
    const links = [...copy.querySelectorAll("a[href]")];
    // Modern link previews may be an external anchor around an image without
    // the classic card wrapper. A preview alone cannot establish a post ID.
    for (const card of article.querySelectorAll('[data-testid="card.wrapper"], a[href^="http"]:has(img)')) {
      if (!outsideQuote(card) || card.closest(bodySelector)) continue;
      if (card.matches("a") && !card.matches('[data-testid="card.wrapper"]') && !articleUrl(card)) continue;
      links.push(...(card.matches("a[href]") ? [card] : card.querySelectorAll("a[href]")));
    }
    for (const link of links) {
      const url = articleUrl(link);
      if (!url) return null;
      targets.add("url:" + url);
      if (copy.contains(link) && /^(?:https?:\/\/|www\.|[\w-]+(?:\.[\w-]+)+[/?#])/iu.test(link.textContent.trim()))
        link.replaceWith(" ");
    }
    if (targets.size !== 1) return null;
    const caption = styleText(copy, true).trim();
    const generic = /^(?:this|exactly|agreed|same|wow|nice|great|love (?:it|this)|so true|well said|worth (?:a )?read)[.!\s]*$/iu;
    return {key: [...targets][0], reactionOnly: !caption || generic.test(caption) || /^(?:(?:👏|🔥|👍|🙌|❤|💯)\uFE0F?\s*)+$/u.test(caption)};
  }
  function read(article, settings) {
    const {hideNonEnglish: includeBodies, hideAllCaps, broadFormatting, hideEngagementBait, hideWithheldPayoff, hideRepeatedText, hideAlertHeadlines, hideRepeatShares} = settings;
    const checkCaps = hideAllCaps && !broadFormatting;
    const checkFormatting = hideAllCaps && broadFormatting;
    const translated = includeBodies && displaysTranslation(article);
    let styleReason = null, nameReason = null;
    const quoteIds = new Set();
    const quotes = quoteRoots(article);
    const authors = [];
    let outerAuthor;
    const bodies = [];
    const postIds = new Set();
    for (const root of [article, ...quotes]) {
      const within = el => !quotes.some(q => q !== root && root.contains(q) && q.contains(el));
      const byline = [...root.querySelectorAll('[data-testid="User-Name"]')].find(within);
      const handle = author(root, within, root !== article, byline, root === article ? postIds : hideRepeatShares ? quoteIds : null);
      if (root === article && (settings.hideNameFlag || settings.hideNameEmoji || settings.hideDecorativeName)) {
        nameReason = authorNameReason(displayName(root, byline, handle, within), settings);
      }
      if (root === article) outerAuthor = handle;
      const id = settings.usOnly && linkedUserId(byline,handle);
      authors.push(id ? handle+"@"+id : handle);
      let readLanguage = includeBodies && !translated;
      let readOpening = checkCaps && root === article;
      let readStyle = (hideRepeatedText || hideAlertHeadlines || hideEngagementBait || hideWithheldPayoff || checkFormatting) && root === article;
      if (!readLanguage && !readOpening && !readStyle) continue;
      for (const el of root.querySelectorAll(bodySelector + (root !== article ? ',[dir="auto"][lang]' : ''))) {
        if (!within(el) || el.closest('[data-testid="card.wrapper"],[data-testid="User-Name"],[data-testid="socialContext"],[hidden],[aria-hidden="true"]') ||
            el.parentElement.closest(bodySelector)) continue;
        const languageBody = readLanguage && !el.closest(translationPanel);
        if (readStyle && !el.closest(translationPanel)) {
          const ownText = (hideAlertHeadlines || hideRepeatedText || hideEngagementBait || hideWithheldPayoff) ? styleText(el, checkFormatting) : "";
          const formattingText = checkFormatting ? ownText || styleText(el, true) : "";
          if (ownText || formattingText) {
            if (hideAlertHeadlines && hasAlertOpening(ownText)) styleReason = "hideAlertHeadlines";
            else if (hideEngagementBait && hasEngagementBait(ownText)) styleReason = "hideEngagementBait";
            else if (hideWithheldPayoff && hasWithheldPayoff(ownText)) styleReason = "hideWithheldPayoff";
            else if (hideRepeatedText && hasRepeatedText(ownText)) styleReason = "hideRepeatedText";
            else if (checkFormatting && hasExcessiveFormatting(formattingText)) styleReason = "hideAllCaps";
            readStyle = false;
          }
        }
        if (languageBody || readOpening) {
          const text = bodyText(el);
          if (text && languageBody) {
            bodies.push([el.lang, text]);
            readLanguage = false;
          }
          if (text && readOpening) {
            if (!styleReason && startsInCaps(text)) styleReason = "hideAllCaps";
            readOpening = false;
          }
        }
        if (!readLanguage && !readOpening && !readStyle) break;
      }
    }
    return { outerAuthor, authors: [...new Set(authors)], bodies, translated, styleReason: styleReason || nameReason,
      share: hideRepeatShares ? shareInfo(article, quotes, quoteIds) : null, id: postIds.size === 1 ? postIds.values().next().value : null };
  }
  // Only body text contributes evidence. A lone math symbol is not a language.
  const nonLatinLetter = /(?![\p{Script=Latin}\p{Script=Common}])\p{L}/u;
  const phrases = /\b(?:muchas gracias|hola (?:mundo|amigos)|qu[eé] tal|tout le monde|buenos d[ií]as|buenas noches|merci beaucoup|je suis|vielen dank|guten morgen|muito obrigad[oa]|grazie mille)\b/iu;
  function nonEnglish(bodies) {
    const candidates = new Set();
    for (const [lang, body] of bodies) {
      const text = body.replace(/(?:https?:\/\/|www\.)\S+|@[\w]+|\b(?:[\w-]+\.)+[a-z]{2,}(?:\/\S*)?/gi, " ").trim();
      if (!/\p{L}/u.test(text)) continue;
      if (phrases.test(text) && !/^(?:merci beaucoup|muchas gracias|vielen dank|grazie mille) (?:for|to)\b/iu.test(text)) return true;
      const letters = text.match(/\p{L}/gu) || [];
      const other = letters.filter(c => nonLatinLetter.test(c)).length;
      if (other >= 2 && (other === letters.length || other >= 4 && other >= letters.length / 4 ||
          /[\p{Script=Hiragana}\p{Script=Katakana}]{4}/u.test(text))) return true;
      const wordsInBody = text.match(/\p{L}+/gu) || [];
      const tagged = /^[a-z]{2,3}(?:-|$)/i.test(lang) && !unknownLang.test(lang);
      if (tagged && (wordsInBody.length >= 4 ||
          /^(?:bonjour|bonsoir|gracias|gràcies|obrigad[oa]|danke|grazie|salut|hola|merci)[!.?]*$/iu.test(text))) return true;
      const samples = new Set([text, ...text.split(/[.!?;:\n。！？]+/u)]);
      // Overlapping windows can expose a language switch without punctuation.
      const words = text.split(/\s+/);
      if (words.length >= 12) {
        for (let i = 0; i + 5 < words.length; i += 6) samples.add(words.slice(i, i + 10).join(" "));
      }
      const segments = [...samples];
      const step = Math.max(1, Math.ceil(segments.length / 32));
      for (let i = 0; i < segments.length; i += step) {
        const sample = segments[i];
        if ((sample.match(/\p{L}/gu) || []).length < 16 || sample.trim().split(/\s+/).length < 4) continue;
        candidates.add(sample);
      }
    }
    return candidates.size ? detectSamples(candidates) : false;
  }
  async function detectSamples(samples) {
    for (const sample of samples) {
      const result = await chrome.i18n.detectLanguage(sample).catch(() => null);
      if (result?.isReliable && result.languages.some(l => !unknownLang.test(l.language) && l.percentage >= 15)) return true;
    }
    return false;
  }
  function containsBodyText(el) {
    return !!(el.closest(bodySelector) || el.querySelector(bodySelector));
  }
  return { read, nonEnglish, visibilityAffectsLanguage, isTranslationLabel, containsBodyText };
})();
