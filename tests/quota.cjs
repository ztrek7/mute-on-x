const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

async function exercise(limit) {
  let receive, writes=0, total=limit?100000:5;
  const events={addListener(){}};
  const chrome={
    storage:{
      session:{
        getKeys:async()=>[],
        get:async()=>({blockedSession:{count:total,base:0}}),
        set:async()=>{writes++;throw Error("Session storage quota exceeded");}
      },
      local:{get:async()=>({blockedAllTime:total}),set:async()=>assert.fail("no lifetime inflation")}
    },
    extension:{inIncognitoContext:false},
    runtime:{getURL:p=>"chrome-extension://fixture/"+p,id:"fixture",getManifest:()=>({action:{}}),
      onMessage:{addListener:f=>receive=f},onStartup:events},
    tabs:{query:async()=>[],onCreated:events,onUpdated:events,onReplaced:events},
    action:{setBadgeText(){},setTitle(){},setBadgeBackgroundColor(){},setBadgeTextColor(){}}
  };
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,"../extension/blocked-stats.js"),"utf8"),{chrome,console});
  const sender={id:"fixture",origin:"https://x.com",frameId:0,documentId:"test",tab:{incognito:false}};
  const send=()=>new Promise(resolve=>receive({type:"posts-blocked",ids:["1"],reasons:["usOnly"]},sender,resolve));
  assert.equal(await send(),"full");
  assert.equal(await send(),"full");
  assert.equal(writes,limit?0:1);
}
Promise.all([exercise(true),exercise(false)]).then(()=>console.log("PASS counter cap, quota fallback and no repeated writes"));
