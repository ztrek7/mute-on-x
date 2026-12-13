const assert = require("node:assert/strict");
module.exports = async ({source,observer,until,visits},scenario) => {
  const settings = values => observer.evaluate(v => chrome.storage.local.set(v),values);
  const mount = html => source.evaluate(v => document.querySelector("main").innerHTML=v,html);
  const row = (id,text,user="sam",name="Sam",extra="",lang="en") =>
    `<article data-testid="tweet" class="p${id}"><div data-testid="User-Name"><a href="/${user}">${name}</a></div>
    <a href="/${user}/status/${id}"><time>1m</time></a><div data-testid="tweetText" lang="${lang}">${text}</div>${extra}</article>`;
  const visible = () => source.locator("main article:visible").evaluateAll(a=>a.map(n=>n.className.slice(1)).join(","));
  const expect = async ids => {
    await until(async()=>await visible()===ids,"expected "+ids+", initially "+await visible(),5000);
    await source.waitForTimeout(100);
    assert.equal(await visible(),ids);
  };
  const link = '<a href="https://example.org/news">example.org/news</a>';
  await source.goto("https://x.com/home");
  await source.bringToFront();
  if (scenario === "visibility") {
    // Inactive timelines can stay mounted alongside the current one.
    const concealed = '<section hidden>' + row(901,"A quiet afternoon.","local") + '</section>' +
      '<section style="display:none">' + row(902,"A morning update.","town") + '</section>';
    await mount(concealed + row(903,"Reply YES","sam"));
    await settings({hideEngagementBait:true,usOnly:true});
    await until(() => source.locator(".p903").isHidden(),"visible prompt filtered");
    await source.waitForTimeout(400);
    assert.deepEqual(visits.map(v=>v.name), [], "hidden timelines need no country lookups");
    const hint = source.locator("[data-mox-empty-feed]");
    assert.ok(await hint.isVisible(), "empty feed recovery ignores hidden timelines");
    await source.locator("section[hidden]").evaluate(el=>el.hidden=false);
    await until(() => visits.length===1,"revealing a post starts its country check");
    assert.equal(visits[0].name,"local");
    await expect("901");
    await until(() => hint.isHidden(),"recovery dismissed on reveal");

    await settings({hideEngagementBait:false});
    await mount(row(906,"Local update.","maple").replace("<article",'<article aria-hidden="true"'));
    await source.waitForTimeout(1600);
    assert.deepEqual(visits.map(v=>v.name),["local"]);
    await source.locator(".p906").evaluate(el=>el.removeAttribute("aria-hidden"));
    await until(() => visits.length===2,"country check after aria-hidden removal");
    assert.equal(visits[1].name,"maple");
    await expect("");
    await until(async()=>await observer.locator("#blockedNow").textContent()==="2","confirmed country counted");

    await settings({usOnly:false,hideEngagementBait:true});
    await mount(row(904,"Reply YES").replace("<article",'<article aria-hidden="true"')+row(905,"A new post."));
    await source.waitForTimeout(200);
    assert.equal(await observer.locator("#blockedNow").textContent(),"2");
    await source.locator(".p904").evaluate(el=>el.removeAttribute("aria-hidden"));
    await expect("905");
    await until(async()=>await observer.locator("#blockedNow").textContent()==="3","revealed prompt counted once");
    // A display:contents parent has no box even when its children are shown.
    await mount('<section style="display:contents">'+row(907,"Reply YES")+'</section>'+row(908,"The finale."));
    await expect("908");
    await source.locator(".p908").evaluate(el=>el.append(" Again."));
    await expect("908");
    console.log("PASS inactive timelines, country checks, empty recovery and revealed rows");
    return;
  }
  if (scenario === "profile") {
    await settings({hideAlertHeadlines:true,hideNameFlag:true,hideRepeatedText:true,hideEngagementBait:true,
      hideWithheldPayoff:true,hideAllCaps:true,broadFormatting:true,hideRepeatShares:true});
    await source.addStyleTag({content:"article{height:80px;overflow:hidden}"});
    for(const n of [24,80]) {
      const cells = Array.from({length:n},(_,i)=>'<div data-testid="cellInnerDiv" style="position:absolute;width:100%;transform:translateY('+80*i+'px)"></div>');
      await mount('<section style="position:relative;height:'+80*n+'px">'+cells.join("")+'</section>');
      const html=Array.from({length:30},(_,k)=>cells.map((_,i)=>row(100000*n+k*n+i,
        (k+i)%3?"A report from the community meeting today.":"BREAKING: important news","sam",(k+i)%3===1?"Helen 🇨🇦":"Sam")));
      const result=await source.evaluate(async batches=>{
        const rows=[...document.querySelectorAll("section>div")],times=[],edits=[];
        let errors=0,gap=0;
        const frame=()=>new Promise(r=>requestAnimationFrame(r));
        for(const [k,batch] of batches.entries()){
          scrollTo(0,k*200%(rows.length*32));
          rows.forEach((r,i)=>r.innerHTML=batch[i]);
          const start=performance.now();
          await Promise.resolve();await Promise.resolve();await Promise.resolve();
          times.push(performance.now()-start);
          await frame();
          let bottom;
          rows.forEach((r,i)=>{
            const shown=r.checkVisibility();
            if(shown!==((k+i)%3===2))errors++;
            if(shown){const rect=r.getBoundingClientRect();if(bottom!=null)gap=Math.max(gap,Math.abs(rect.top-bottom));bottom=rect.bottom}
          });
          rows[0].querySelector("time").textContent=String(k);
          const t=performance.now();
          await Promise.resolve();await Promise.resolve();await Promise.resolve();
          edits.push(performance.now()-t);
        }
        const stats=a=>[a.sort((a,b)=>a-b)[15],a[28]].map(x=>+x.toFixed(2));
        return {n:rows.length,errors,gap,replace:stats(times),timestamp:stats(edits)};
      },html);
      console.log("profile ms median/p95",result);
      assert.equal(result.errors,0);
      assert.ok(result.gap<1);
    }
    return;
  }
  if(scenario==="controls")return controls({observer,source,settings,mount,row,expect,until,visits});
  await settings({hideNonEnglish:true,hideRepeatShares:true,hideAlertHeadlines:true});
  await mount(row(1,"東京 "+link)+row(2,link));
  await expect("2");
  assert.equal(await observer.locator('[data-count=hideRepeatShares]').textContent(),"0");
  const french = "Nous avons traversé la montagne pour retrouver les amis qui nous attendaient depuis plusieurs jours dans leur village.";
  await mount(row(101,french+' '+link.replaceAll("/news","/second"))+row(102,link.replaceAll("/news","/second")));
  await expect("102");
  assert.equal(await observer.locator('[data-count=hideRepeatShares]').textContent(),"0","no provisional count during language detection");
  await mount(row(3,"News","sam","山田")+row(4,"An angle of π radians")+row(5,"Hello there","sam","Sam","","fr")+
    row(6,"News","sam","Sam",'<div data-testid="quoteTweet"><div data-testid="User-Name"><a href="/kim">山田</a></div></div>'));
  await expect("3,4,5,6");
  await mount(row(7,"Merci beaucoup for the ride")+row(8,"東京")+row(9,"Buenos días"));
  await expect("7");
  await settings({hideNonEnglish:false,hideRepeatShares:false});
  await mount(row(10,link)+row(11,link)+row(12,"I disagree. "+link));
  await settings({hideRepeatShares:true});
  await expect("10,12");
  await source.locator(".p10 [data-testid=tweetText]").evaluate(el=>el.prepend("BREAKING: "));
  await expect("11,12");
  await source.evaluate(()=>history.pushState({},"","/search?q=a"));
  await mount(row(15,link));
  await source.evaluate(()=>history.pushState({},"","/search?q=b"));
  await mount(row(16,link)+row(17,link.replace("/news","/news?utm_source=x"))+row(18,link.replace("/news","/news?edition=2")));
  await expect("16,18");
  await mount(row(19,link)+row(20,"Plain"));
  await expect("20");
  await source.evaluate(()=>history.pushState({},"","/search?q=c"));
  await expect("19,20");
  await mount('<div role="tab" aria-selected="true">Following</div>'+row(23,link)+row(24,link));
  await expect("23");
  await source.evaluate(v=>{
    document.querySelector('[role="tab"]').textContent="For you";
    document.querySelectorAll("article").forEach(n=>n.remove());
    document.querySelector("main").insertAdjacentHTML("beforeend",v);
  },row(25,link));
  await expect("25");
  await mount(row(21,"Original")+row(21,"Original")+row(22,"Great","sam","Sam",'<div data-testid="quoteTweet" data-href="/sam/status/21"></div>'));
  await expect("21");
  await source.locator(".p21").first().evaluate(el=>el.remove());
  await expect("21");
  await settings({hideRepeatShares:false,hideEngagementBait:true,hideWithheldPayoff:true,hideNameFlag:true,hideAllCaps:true,broadFormatting:true});
  const bad=["BREAKING! Read now","BREAKING | Results","BREAKING City approves plans","Comment YES 👇","Reply YES to get my free guide",
    "Like and share if you agree","Follow me for the secret","What happened next will shock you! Link in bio","The last one will shock you. Read more below."];
  const good=["Breaking down today's news","Just in time for lunch","🚨 Tornado warning until 6","SCHOOL CLOSED DUE TO WEATHER TODAY",
    "Please reply YES if you can volunteer","I hate “Reply YES” posts","DM me for the agenda","Breaking: my personal record","🚨 Donations needed at shelter"];
  await mount(bad.map((t,i)=>row(30+i,t)).join("")+good.map((t,i)=>row(50+i,t)).join("")+row(60,"Hi","sam",'Sam<span style="display:none">🇺🇸</span>'));
  await expect("50,51,52,53,54,55,56,57,58,60");
  await source.locator(".p60 span").evaluate(el=>el.style.display="inline");
  await expect("50,51,52,53,54,55,56,57,58");
  await source.locator(".p60 span").evaluate(el=>el.style.display="none");
  await expect("50,51,52,53,54,55,56,57,58,60");
  const priorRepeats = await observer.locator("[data-count=hideRepeatShares]").textContent();
  await mount(row(81,link,"maple")+row(82,link,"local"));
  await settings({hideRepeatShares:true,usOnly:true});
  await until(()=>visits.some(v=>v.name==="maple"),"location lookup");
  await expect("82");
  assert.equal(await observer.locator("[data-count=hideRepeatShares]").textContent(),priorRepeats,"unresolved country did not count a provisional repeat");
  assert.equal(await observer.locator('[data-count=usOnly]').textContent(),"1");
  console.log("PASS share eligibility, query changes, remounts, tracking, simultaneous copies, names, body evidence, headlines and bait");
};

async function controls({observer,source,settings,mount,row,expect,until,visits}) {
  await source.evaluate(()=>document.body.insertAdjacentHTML("afterbegin",'<nav><a data-testid="AppTabBar_Profile_Link" href="/viewer">Profile</a></nav>'));
  await observer.setViewportSize({width:360,height:600});
  await source.bringToFront();
  const click = selector => observer.locator(selector).click();
  const read = () => observer.evaluate(()=>chrome.storage.local.get(null));
  await mount(row(700,"BREAKING: Read now","town")+row(701,"Comment YES 👇","bob"));
  await expect("700,701");
  await settings({hideEngagementBait:true,hideAlertHeadlines:true});
  await expect("");
  const hint = source.locator("[data-mox-empty-feed]");
  await until(async()=> (await hint.textContent() || await hint.getByRole("status").textContent()).includes("Hidden by"),"reasons in empty feed");
  await hint.getByRole("button",{name:"Show hidden posts"}).click();
  await expect("700,701");
  assert.equal((await read()).hideEngagementBait,true);
  await hint.getByRole("button",{name:"Resume filters"}).click();
  await expect("");
  await until(async()=>await observer.locator("#pause").textContent()==="Pause tab" && await observer.locator("#pause").isEnabled(),"connected pause");
  await click("#pause");
  await expect("700,701");
  await click("#pause");
  await expect("");
  await click("#trusted > summary");
  await observer.locator("#handle").fill("@Town");
  await observer.locator("#handle").press("Enter");
  await expect("700");
  assert.deepEqual((await read()).trustedAccounts,["town"]);
  await observer.locator("#handle").fill("bad handle");
  await click("#add");
  assert.ok(await observer.locator("#error").textContent());
  assert.equal(visits.length,0);
  await observer.getByRole("button",{name:"Remove @town"}).click();
  await expect("");
  assert.deepEqual((await read()).trustedAccounts,[]);
  await settings({trustedAccounts:["town"],usOnly:true,hideUnverified:true});
  await mount(row(700,"BREAKING: Read now","town")+row(704,"News","maple"));
  await expect("700");
  await until(async()=> (await read()).feedVerifiedLocations,"country cache");
  assert.deepEqual(visits.map(v=>v.name),["maple"]);
  assert.equal(await observer.evaluate(()=>document.documentElement.scrollWidth),360);
  await click("#restore");
  await expect("700,704");
  assert.equal((await read()).usOnly,true);
  await click("#restore");
  await expect("700");
  await click("#restore");
  await expect("700,704");
  await click("#details > summary");
  await click("#clear");
  await click("#cancel");
  assert.ok((await read()).blockedAllTime);
  await click("#clear");
  await click("#erase");
  await until(async()=> (await observer.locator("#outcome").textContent()).includes("cleared"),"clear finished");
  const data=await read();
  assert.equal(data.blockedAllTime,undefined);
  assert.equal(data.feedVerifiedLocations,undefined);
  assert.equal(data.feedRequestTimes.length,1);
  assert.deepEqual(data.trustedAccounts,["town"]);
  assert.equal(data.usOnly,true);
  assert.equal(await observer.locator("#blockedNow").textContent(),"0");
  const session=await observer.evaluate(()=>chrome.storage.session.get(null));
  assert.ok(!Object.keys(session).some(k=>k.startsWith("blockedSession")));
  assert.equal(session.feedLocationCache?.entries,undefined);
  console.log("PASS trust list, keyboard, empty recovery, temporary pause, local-only, cancellation, scoped clear and retained pacing");
}
