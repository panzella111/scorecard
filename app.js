/* Scorecard: accounts → On/Off → account → which goals you're in on.
   Everything is saved on the phone (localStorage). Nothing is sent anywhere. */
(function () {
  "use strict";

  const KEY = "scorecard-v1";
  const view = document.getElementById("view");
  const titleEl = document.getElementById("title");
  const backBtn = document.getElementById("back");

  const CODE_NAMES = { AS: "Account sold", NAS: "New account sold", P: "Placement" };
  const PREMISE_NAMES = { ON: "On premise", OFF: "Off premise", ANY: "On or off" };

  // ---------- saving and loading ----------
  let db = load();

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return normalize(JSON.parse(raw));
    } catch (e) { /* fall through */ }
    return null;
  }
  function normalize(d) {
    return { accounts: d.accounts || [], goals: d.goals || [], status: d.status || {} };
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(db)); }
  function newId(prefix) {
    return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  // First run: use the owner's starter files if this copy of the app has them
  // (they live in the private data/ folder on the Mac), otherwise sample data.
  async function firstRun() {
    try {
      const [a, g] = await Promise.all([
        fetch("data/accounts.json", { cache: "no-store" }),
        fetch("data/goals.json", { cache: "no-store" })
      ]);
      if (a.ok && g.ok) {
        db = normalize({ accounts: await a.json(), goals: await g.json() });
        save();
        return;
      }
    } catch (e) { /* not available: use sample data */ }
    db = normalize(JSON.parse(JSON.stringify(window.SAMPLE_DATA)));
    db.sample = true;
    save();
  }

  // ---------- goal logic ----------
  function thisMonth() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
  }
  function isActive(g) { const m = thisMonth(); return g.start <= m && m <= g.end; }
  function endsThisMonth(g) { return g.end === thisMonth(); }
  function appliesTo(g, acc) { return g.premise === "ANY" || g.premise === acc.premise; }
  function getStatus(accId, goalId) { return (db.status[accId] || {})[goalId]; }
  function isIn(accId, g) {
    const s = getStatus(accId, g.id);
    return g.code === "P" ? (Number(s) || 0) > 0 : s === true;
  }
  function setStatus(accId, goalId, value) {
    db.status[accId] = db.status[accId] || {};
    if (value === false || value === 0 || value == null) delete db.status[accId][goalId];
    else db.status[accId][goalId] = value;
    save();
  }
  function goalsFor(acc) {
    return db.goals.filter(g => isActive(g) && appliesTo(g, acc)).sort((a, b) =>
      (b.mustMake - a.mustMake) || (endsThisMonth(b) - endsThisMonth(a)) || a.name.localeCompare(b.name));
  }
  function goalLabel(g) { return g.name + (g.premise === "ANY" ? "" : " " + g.premise); }
  function monthName(ym) {
    if (!ym) return "?";
    const [y, m] = ym.split("-").map(Number);
    return new Date(y, m - 1, 1).toLocaleString("en-US", { month: "short", year: "numeric" });
  }

  // ---------- tiny helpers ----------
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function go(hash) { location.hash = hash; }
  function screen(title, html, backTo) {
    titleEl.textContent = title;
    backBtn.classList.toggle("hidden", !backTo);
    backBtn.onclick = () => go(backTo);
    view.innerHTML = html;
    window.scrollTo(0, 0);
  }
  function findAccount(id) { return db.accounts.find(a => a.id === id); }
  function findGoal(id) { return db.goals.find(g => g.id === id); }

  // ---------- screens ----------
  function home() {
    screen("Scorecard", `
      <button class="big" data-go="#/premise">Accounts</button>
      <button class="big secondary" data-go="#/goals">Goals</button>
      <button class="plain" data-go="#/backup">Backup &amp; restore</button>
      ${db.sample ? `<p class="note">You're looking at made-up sample accounts and goals.
        Use Backup &amp; restore to load your own.</p>` : ""}
    `);
  }

  function premiseChoice() {
    const on = db.accounts.filter(a => a.premise === "ON").length;
    const off = db.accounts.length - on;
    screen("Accounts", `
      <button class="big" data-go="#/list/ON">On premise <span style="opacity:.7">(${on})</span></button>
      <button class="big" data-go="#/list/OFF">Off premise <span style="opacity:.7">(${off})</span></button>
    `, "#/");
  }

  function accountList(premise, query) {
    query = query || "";
    const accts = db.accounts.filter(a => a.premise === premise)
      .sort((a, b) => a.name.localeCompare(b.name));
    screen(PREMISE_NAMES[premise], `
      <input type="search" id="q" placeholder="Search accounts" value="${esc(query)}" autocomplete="off">
      <button class="plain" data-go="#/account-edit/new/${premise}">＋ Add account</button>
      <h2>${accts.length} accounts</h2>
      <div class="list" id="rows"></div>
    `, "#/premise");
    const rows = document.getElementById("rows");
    const q = document.getElementById("q");
    function draw() {
      const t = q.value.trim().toLowerCase();
      const shown = accts.filter(a => !t || a.name.toLowerCase().includes(t) || (a.custId || "").includes(t));
      rows.innerHTML = shown.length ? shown.map(a => {
        const gs = goalsFor(a);
        const need = gs.filter(g => !isIn(a.id, g)).length;
        const pill = !gs.length ? "" : need
          ? `<span class="pill need">Need ${need}</span>`
          : `<span class="pill done">All in</span>`;
        return `<button class="item" data-go="#/account/${esc(a.id)}">
          <div class="main"><div class="name">${esc(a.name)}</div>
          <div class="sub">#${esc(a.custId || "—")}</div></div>${pill}<span class="chev">›</span></button>`;
      }).join("") : `<div class="empty">No accounts match.</div>`;
    }
    q.addEventListener("input", () => { sessionStorage.setItem("q-" + premise, q.value); draw(); });
    draw();
  }

  function accountScreen(id) {
    const a = findAccount(id);
    if (!a) return go("#/premise");
    const gs = goalsFor(a);
    const need = gs.filter(g => !isIn(a.id, g));
    const have = gs.filter(g => isIn(a.id, g));
    screen(a.name, `
      <div class="summary">
        <div class="num">${have.length} <span class="of">of ${gs.length}</span></div>
        <div class="of">goals you're in on here · ${PREMISE_NAMES[a.premise]} · #${esc(a.custId || "—")}</div>
      </div>
      <h2>Still need (${need.length})</h2>
      ${need.length ? need.map(g => goalCard(a, g)).join("") : `<div class="empty">Nothing left. Nice work.</div>`}
      <h2>Already in (${have.length})</h2>
      ${have.length ? have.map(g => goalCard(a, g)).join("") : `<div class="empty">None yet.</div>`}
      <p class="note">Tap a goal's button to mark it in or not in. Placement goals count each one with − and ＋.</p>
      <div class="row-btns">
        <button class="plain" data-go="#/goal-edit/new">＋ Add a goal</button>
        <button class="plain" data-go="#/account-edit/${esc(a.id)}">Edit account</button>
      </div>
    `, "#/list/" + a.premise);

    view.querySelectorAll("[data-toggle]").forEach(b => b.onclick = () => {
      const g = findGoal(b.dataset.toggle);
      setStatus(a.id, g.id, !isIn(a.id, g));
      accountScreen(id); restoreScroll();
    });
    view.querySelectorAll("[data-step]").forEach(b => b.onclick = () => {
      const g = findGoal(b.dataset.goal);
      const n = Math.max(0, (Number(getStatus(a.id, g.id)) || 0) + Number(b.dataset.step));
      setStatus(a.id, g.id, n);
      accountScreen(id); restoreScroll();
    });
    const y = window.scrollY;
    function restoreScroll() { window.scrollTo(0, y); }
  }

  function goalCard(a, g) {
    const inNow = isIn(a.id, g);
    const tags = [];
    if (g.mustMake) tags.push(`<span class="pill must">Must make</span>`);
    if (endsThisMonth(g)) tags.push(`<span class="pill soon">Ends this month</span>`);
    const rule = g.rule ? "Counts: " + esc(g.rule) : "Rule not set yet";
    const control = g.code === "P"
      ? `<div class="counter">
           <button data-step="-1" data-goal="${esc(g.id)}" aria-label="One less">−</button>
           <span class="n">${Number(getStatus(a.id, g.id)) || 0}</span>
           <button data-step="1" data-goal="${esc(g.id)}" aria-label="One more">＋</button>
         </div>`
      : `<button class="toggle" data-toggle="${esc(g.id)}">${inNow ? "✓ In" : "Not in"}</button>`;
    return `<div class="goal ${inNow ? "in" : ""}">
      <div class="main">
        <div class="name">${esc(goalLabel(g))}</div>
        <div class="sub">${CODE_NAMES[g.code] || g.code} · ${rule} · until ${monthName(g.end)}</div>
        ${tags.length ? `<div class="tags">${tags.join("")}</div>` : ""}
      </div>${control}</div>`;
  }

  // One goal, every account it applies to: fill in a whole goal in one pass.
  function goalChecklist(id) {
    const g = findGoal(id);
    if (!g) return go("#/goals");
    const accts = db.accounts.filter(a => appliesTo(g, a))
      .sort((a, b) => a.name.localeCompare(b.name));
    let show = sessionStorage.getItem("goalShow") || "all";
    const tags = [];
    if (g.mustMake) tags.push(`<span class="pill must">Must make</span>`);
    if (endsThisMonth(g)) tags.push(`<span class="pill soon">Ends this month</span>`);
    screen(goalLabel(g), `
      <div class="summary">
        <div class="num" id="count"></div>
        <div class="of">${CODE_NAMES[g.code] || g.code} · ${g.rule ? "Counts: " + esc(g.rule) : "Rule not set yet"}
          · ${monthName(g.start)} – ${monthName(g.end)}</div>
        ${tags.length ? `<div class="tags" style="justify-content:center;display:flex;gap:6px;margin-top:8px">${tags.join("")}</div>` : ""}
      </div>
      <div class="seg" id="show" style="margin-top:14px">
        <button data-v="all">All</button><button data-v="need">Not in yet</button><button data-v="in">In</button>
      </div>
      <input type="search" id="q" placeholder="Search accounts" autocomplete="off" style="margin-top:10px">
      <h2 id="shown"></h2>
      <div id="rows"></div>
      <button class="plain" data-go="#/goal-edit/${esc(g.id)}">Edit this goal</button>
    `, "#/goals");
    const rows = document.getElementById("rows");
    const q = document.getElementById("q");
    function draw() {
      const t = q.value.trim().toLowerCase();
      const have = accts.filter(a => isIn(a.id, g)).length;
      document.getElementById("count").innerHTML = `${have} <span class="of">of ${accts.length} accounts in</span>`;
      view.querySelectorAll("#show button").forEach(b => b.classList.toggle("on", b.dataset.v === show));
      const list = accts.filter(a =>
        (!t || a.name.toLowerCase().includes(t) || (a.custId || "").includes(t)) &&
        (show === "all" || (show === "in") === isIn(a.id, g)));
      document.getElementById("shown").textContent = list.length + " accounts";
      rows.innerHTML = list.length ? list.map(a => `
        <div class="goal ${isIn(a.id, g) ? "in" : ""}">
          <div class="main"><div class="name">${esc(a.name)}</div>
          <div class="sub">${a.premise} · #${esc(a.custId || "—")}</div></div>
          ${controlFor(a, g)}</div>`).join("") : `<div class="empty">No accounts here.</div>`;
    }
    rows.addEventListener("click", e => {
      const b = e.target.closest("button[data-acc]");
      if (!b) return;
      const accId = b.dataset.acc;
      if (b.dataset.step) setStatus(accId, g.id, Math.max(0, (Number(getStatus(accId, g.id)) || 0) + Number(b.dataset.step)));
      else setStatus(accId, g.id, !isIn(accId, g));
      draw();
    });
    view.querySelectorAll("#show button").forEach(b => b.onclick = () => {
      show = b.dataset.v; sessionStorage.setItem("goalShow", show); draw();
    });
    q.addEventListener("input", draw);
    draw();
  }

  // The in/not-in button, or the − / ＋ counter for placement goals.
  function controlFor(a, g) {
    if (g.code === "P") {
      return `<div class="counter">
        <button data-acc="${esc(a.id)}" data-step="-1" aria-label="One less">−</button>
        <span class="n">${Number(getStatus(a.id, g.id)) || 0}</span>
        <button data-acc="${esc(a.id)}" data-step="1" aria-label="One more">＋</button></div>`;
    }
    return `<button class="toggle" data-acc="${esc(a.id)}">${isIn(a.id, g) ? "✓ In" : "Not in"}</button>`;
  }

  function accountEdit(id, premiseForNew) {
    const isNew = id === "new";
    const a = isNew ? { id: newId("a"), name: "", custId: "", premise: premiseForNew || "ON" } : findAccount(id);
    if (!a) return go("#/premise");
    let premise = a.premise;
    screen(isNew ? "New account" : "Edit account", `
      <label class="field">Account name<input type="text" id="name" value="${esc(a.name)}"></label>
      <label class="field">Customer number (optional)<input type="text" id="cust" inputmode="numeric" value="${esc(a.custId)}"></label>
      <div class="field" style="color:var(--muted);font-size:15px">Type
        <div class="seg" id="seg">
          <button data-p="ON" class="${premise === "ON" ? "on" : ""}">On premise</button>
          <button data-p="OFF" class="${premise === "OFF" ? "on" : ""}">Off premise</button>
        </div></div>
      <button class="big" id="save">${isNew ? "Add account" : "Save"}</button>
      ${isNew ? "" : `<button class="danger" id="del">Remove this account</button>`}
    `, isNew ? "#/list/" + a.premise : "#/account/" + a.id);
    view.querySelectorAll("#seg button").forEach(b => b.onclick = () => {
      premise = b.dataset.p;
      view.querySelectorAll("#seg button").forEach(x => x.classList.toggle("on", x === b));
    });
    document.getElementById("save").onclick = () => {
      const name = document.getElementById("name").value.trim();
      if (!name) return alert("Please type the account name.");
      a.name = name; a.custId = document.getElementById("cust").value.trim(); a.premise = premise;
      if (isNew) db.accounts.push(a);
      save();
      go("#/account/" + a.id);
    };
    if (!isNew) document.getElementById("del").onclick = () => {
      if (!confirm(`Remove "${a.name}"? Its goal check marks will be removed too.`)) return;
      db.accounts = db.accounts.filter(x => x.id !== a.id);
      delete db.status[a.id];
      save();
      go("#/list/" + a.premise);
    };
  }

  function goalsScreen() {
    const sorted = db.goals.slice().sort((a, b) => a.name.localeCompare(b.name) || a.premise.localeCompare(b.premise));
    const m = thisMonth();
    screen("Goals", `
      <button class="plain" data-go="#/goal-edit/new">＋ Add goal</button>
      <p class="note">Tap a goal to see every account it applies to and mark them in one pass. Goals outside their dates are hidden inside accounts.</p>
      <div class="list">${sorted.map(g => {
        const state = g.end < m ? `<span class="pill">Ended</span>` : g.start > m ? `<span class="pill">Not started</span>`
          : endsThisMonth(g) ? `<span class="pill soon">Ends this month</span>` : "";
        return `<button class="item" data-go="#/goal/${esc(g.id)}"><div class="main">
          <div class="name">${esc(goalLabel(g))}</div>
          <div class="sub">${g.code} · ${g.rule ? esc(g.rule) : "rule not set"} · ${monthName(g.start)} – ${monthName(g.end)}</div>
          </div>${state}<span class="chev">›</span></button>`;
      }).join("") || `<div class="empty">No goals yet.</div>`}</div>
    `, "#/");
  }

  function goalEdit(id) {
    const isNew = id === "new";
    const m = thisMonth();
    const g = isNew ? { id: newId("g"), name: "", premise: "ON", code: "AS", start: m, end: m, rule: "", mustMake: false } : findGoal(id);
    if (!g) return go("#/goals");
    const back = !isNew ? "#/goal/" + g.id : sessionStorage.getItem("lastAccount") ? "#/account/" + sessionStorage.getItem("lastAccount") : "#/goals";
    let premise = g.premise, code = g.code;
    const seg = (name, opts, cur) => `<div class="seg" id="${name}">${opts.map(([v, l]) =>
      `<button data-v="${v}" class="${cur === v ? "on" : ""}">${l}</button>`).join("")}</div>`;
    screen(isNew ? "New goal" : "Edit goal", `
      <label class="field">Product (as on the report)<input type="text" id="name" value="${esc(g.name)}" placeholder="e.g. Ketel One Lrg Sz"></label>
      <div class="field">Premise ${seg("prem", [["ON", "On"], ["OFF", "Off"], ["ANY", "Either"]], premise)}</div>
      <div class="field">Code ${seg("code", [["AS", "AS"], ["NAS", "NAS"], ["P", "P"]], code)}</div>
      <p class="note">AS = account sold (one per account) · NAS = first-ever sale in the account · P = placements (can be several per account)</p>
      <label class="field">What counts (the rule)<input type="text" id="rule" value="${esc(g.rule)}" placeholder="e.g. 3 bottles, 1 case"></label>
      <div class="row-btns">
        <label class="field">Starts<input type="month" id="start" value="${esc(g.start)}"></label>
        <label class="field">Ends<input type="month" id="end" value="${esc(g.end)}"></label>
      </div>
      <label class="check"><input type="checkbox" id="must" ${g.mustMake ? "checked" : ""}> Must Make goal</label>
      <button class="big" id="save">${isNew ? "Add goal" : "Save"}</button>
      ${isNew ? "" : `<button class="danger" id="del">Delete this goal</button>`}
    `, back);
    const wire = (sid, set) => view.querySelectorAll("#" + sid + " button").forEach(b => b.onclick = () => {
      set(b.dataset.v);
      view.querySelectorAll("#" + sid + " button").forEach(x => x.classList.toggle("on", x === b));
    });
    wire("prem", v => premise = v);
    wire("code", v => code = v);
    document.getElementById("save").onclick = () => {
      const name = document.getElementById("name").value.trim();
      const start = document.getElementById("start").value, end = document.getElementById("end").value;
      if (!name) return alert("Please type the product name.");
      if (!start || !end || start > end) return alert("Please check the start and end months.");
      Object.assign(g, { name, premise, code, start, end,
        rule: document.getElementById("rule").value.trim(),
        mustMake: document.getElementById("must").checked });
      if (isNew) db.goals.push(g);
      save();
      go(back);
    };
    if (!isNew) document.getElementById("del").onclick = () => {
      if (!confirm(`Delete the goal "${goalLabel(g)}"? Its check marks in every account go too.`)) return;
      db.goals = db.goals.filter(x => x.id !== g.id);
      Object.values(db.status).forEach(s => delete s[g.id]);
      save();
      go("#/goals");
    };
  }

  function backupScreen() {
    screen("Backup & restore", `
      <p class="note">Your accounts, goals and check marks are saved only on this phone.
        Save a backup now and then (for example to iCloud Drive in the Files app).</p>
      <button class="big" id="export">Save a backup</button>
      <label class="big secondary" style="text-align:center">Restore from a backup
        <input type="file" id="import" accept=".json,application/json" hidden></label>
      <p class="note">${db.accounts.length} accounts · ${db.goals.length} goals</p>
    `, "#/");
    document.getElementById("export").onclick = async () => {
      const out = { app: "scorecard", saved: new Date().toISOString(), accounts: db.accounts, goals: db.goals, status: db.status };
      const name = "scorecard-backup-" + new Date().toISOString().slice(0, 10) + ".json";
      const file = new File([JSON.stringify(out, null, 1)], name, { type: "application/json" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; }
      }
      const url = URL.createObjectURL(file);
      const link = Object.assign(document.createElement("a"), { href: url, download: name });
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    document.getElementById("import").onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const d = JSON.parse(await f.text());
        if (!Array.isArray(d.accounts) || !Array.isArray(d.goals)) throw new Error("not a backup");
        if (!confirm(`Replace what's on this phone with this backup (${d.accounts.length} accounts, ${d.goals.length} goals)?`)) return;
        db = normalize(d);
        save();
        alert("Restored.");
        go("#/");
      } catch (err) {
        alert("That file doesn't look like a Scorecard backup.");
      }
    };
  }

  // ---------- routing ----------
  function route() {
    const parts = (location.hash || "#/").slice(2).split("/");
    if (parts[0] === "account") sessionStorage.setItem("lastAccount", parts[1]);
    else if (parts[0] !== "goal-edit") sessionStorage.removeItem("lastAccount");
    switch (parts[0]) {
      case "premise": return premiseChoice();
      case "list": return accountList(parts[1] === "OFF" ? "OFF" : "ON", sessionStorage.getItem("q-" + parts[1]));
      case "account": return accountScreen(parts[1]);
      case "account-edit": return accountEdit(parts[1], parts[2]);
      case "goals": return goalsScreen();
      case "goal": return goalChecklist(parts[1]);
      case "goal-edit": return goalEdit(parts[1]);
      case "backup": return backupScreen();
      default: return home();
    }
  }
  view.addEventListener("click", e => {
    const t = e.target.closest("[data-go]");
    if (t) go(t.dataset.go);
  });
  window.addEventListener("hashchange", route);

  (async function start() {
    if (!db) await firstRun();
    route();
    if ("serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
  })();
})();
