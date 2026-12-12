// A context menu selection only opens X's review screen. Never submit a
// form, change its scope or duration, or call the private keyword API.
function reviewMutedWord(term) {
  if (term.length > 140) return {error: "Choose a word or phrase of 140 characters or fewer."};
  if (/[\u0000-\u001f\u007f]/u.test(term)) return {error: "Choose plain text on a single line."};
  return {nativeTerm: term};
}
