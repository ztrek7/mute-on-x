// In-flow text outside the virtual list. Never allocate a row for a post.
const emptyFeedHint = (() => {
  let host, line, more, locations, pause;
  function update(main, text, canContinue, advance, showLocationsHere, togglePause, strict, paused) {
    if (!main || !text) {
      host?.remove();
      return;
    }
    if (!host) {
      host = document.createElement("div");
      host.setAttribute("data-mox-empty-feed", "");
      const root = host.attachShadow({mode: "open"});
      root.innerHTML =
        "<style>:host{display:block;color:inherit;background:transparent;font:14px/1.45 system-ui}div{padding:6px 12px}button{font:inherit;color:inherit;text-decoration:underline;border:0;background:transparent;padding:2px 5px;cursor:pointer}</style><div><span role=\"status\"></span> <button type=\"button\">Show all locations until reload</button><button type=\"button\">Check more posts</button><button type=\"button\"></button></div>";
      line = root.querySelector("span");
      const buttons = root.querySelectorAll("button");
      locations = buttons[0];
      pause = buttons[2];
      pause.onclick = event => { if (event.isTrusted) togglePause(); };
      locations.onclick = event => {
        if (event.isTrusted) showLocationsHere();
      };
      more = buttons[1];
      more.onclick = event => { if (event.isTrusted) advance(); };
    }
    if (line.textContent !== text) line.textContent = text;
    const title = paused ? "Resume filters" : "Show hidden posts until reload";
    if (pause.textContent !== title) pause.textContent = title;
    locations.hidden = !strict || paused;
    more.hidden = !canContinue;
    if (host.parentElement !== main) {
      const header = main.querySelector(":scope > header,:scope > [role=banner]");
      if (header)
        header.after(host);
      else
        main.prepend(host);
    }
  }
  return {update};
})();
