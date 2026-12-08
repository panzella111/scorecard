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
  // Placement goals can list sizes, and optionally varieties (e.g. Blanco, Repo).
  // Each ticked variety + size is one placement.
  function hasOptions(g) { return g.code === "P" && Array.isArray(g.sizes) && g.sizes.length > 0; }
  function optionGroups(g) {
    const groups = (g.varieties && g.varieties.length) ? g.varieties : [""];
    return groups.map(v => ({ label: v, opts: g.sizes.map(s => ({ size: s, key: (v ? v + " " : "") + s })) }));
  }
  function placementCount(accId, g) {
    const s = getStatus(accId, g.id);
    if (hasOptions(g) && s && typeof s === "object") {
      const valid = new Set(optionGroups(g).flatMap(gr => gr.opts.map(o => o.key)));
      return Object.keys(s).filter(k => s[k] && valid.has(k)).length;
    }
    return Number(s) || 0;  // a plain count (or one kept from before sizes were added)
  }
  function isIn(accId, g) {
    return g.code === "P" ? placementCount(accId, g) > 0 : getStatus(accId, g.id) === true;
  }
  function setStatus(accId, goalId, value) {
    db.status[accId] = db.status[accId] || {};
    const empty = value === false || value === 0 || value == null ||
      (typeof value === "object" && !Object.keys(value).length);
    if (empty) delete db.status[accId][goalId];
    else db.status[accId][goalId] = value;
    save();
  }
  // How far along a goal is across all accounts: placements for P goals, accounts for the rest.
  function goalProgress(g) {
    const accts = db.accounts.filter(a => appliesTo(g, a));
    const inAccts = accts.filter(a => isIn(a.id, g)).length;
    const current = g.code === "P" ? accts.reduce((n, a) => n + placementCount(a.id, g), 0) : inAccts;
    const target = Number(g.target) > 0 ? Number(g.target) : null;
    return { current, target, inAccts, accounts: accts.length, left: target ? Math.max(0, target - current) : null };
  }
  function toGo(p) { return p.left === 0 ? "Goal met ✓" : p.left + " to go"; }

  // Handles every in/out button, −/＋ counter and size chip.
  function applyControl(b) {
    const accId = b.dataset.acc, g = findGoal(b.dataset.goal);
    if (!g) return;
    if (b.dataset.opt) {
      const cur = getStatus(accId, g.id);
      const s = cur && typeof cur === "object" ? Object.assign({}, cur) : {};
      if (s[b.dataset.opt]) delete s[b.dataset.opt]; else s[b.dataset.opt] = true;
      setStatus(accId, g.id, s);
    } else if (b.dataset.step) {
      setStatus(accId, g.id, Math.max(0, placementCount(accId, g) + Number(b.dataset.step)));
    } else {
      setStatus(accId, g.id, !isIn(accId, g));
    }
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
  let onControl = null;  // what tapping an in/out button, counter or size chip does on this screen
  function screen(title, html, backTo) {
    onControl = null;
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
        <div class="num" id="acc-count">${have.length} <span class="of">of ${gs.length}</span></div>
        <div class="of">goals you're in on here · ${PREMISE_NAMES[a.premise]} · #${esc(a.custId || "—")}</div>
      </div>
      <h2>Still need (${need.length})</h2>
      ${need.length ? need.map(g => goalCard(a, g)).join("") : `<div class="empty">Nothing left. Nice work.</div>`}
      <h2>Already in (${have.length})</h2>
      ${have.length ? have.map(g => goalCard(a, g)).join("") : `<div class="empty">None yet.</div>`}
      <p class="note">Tap a goal's button to mark it in or not in. Placement goals: tick each size, or use − and ＋.</p>
      <div class="row-btns">
        <button class="plain" data-go="#/goal-edit/new">＋ Add a goal</button>
        <button class="plain" data-go="#/account-edit/${esc(a.id)}">Edit account</button>
      </div>
    `, "#/list/" + a.premise);

    // Update the tapped card in place, so it doesn't jump while you tick several sizes.
    onControl = b => {
      applyControl(b);
      const card = b.closest("[data-card]");
      card.outerHTML = goalCard(a, findGoal(card.dataset.card));
      const n = gs.filter(g => isIn(a.id, g)).length;
      document.getElementById("acc-count").innerHTML = `${n} <span class="of">of ${gs.length}</span>`;
    };
  }

  function goalCard(a, g) {
    const inNow = isIn(a.id, g);
    const tags = [];
    if (g.mustMake) tags.push(`<span class="pill must">Must make</span>`);
    if (endsThisMonth(g)) tags.push(`<span class="pill soon">Ends this month</span>`);
    const rule = g.rule ? "Counts: " + esc(g.rule) : "Rule not set yet";
    return `<div class="goal ${inNow ? "in" : ""}" data-card="${esc(g.id)}">
      <div class="main">
        <div class="name">${esc(goalLabel(g))}</div>
        <div class="sub">${CODE_NAMES[g.code] || g.code} · ${rule} · until ${monthName(g.end)}</div>
        ${tags.length ? `<div class="tags">${tags.join("")}</div>` : ""}
      </div>${controlFor(a, g)}${chipsFor(a, g)}</div>`;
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
    const row = a => `
        <div class="goal ${isIn(a.id, g) ? "in" : ""}" data-row="${esc(a.id)}">
          <div class="main"><div class="name">${esc(a.name)}</div>
          <div class="sub">${a.premise} · #${esc(a.custId || "—")}</div></div>
          ${controlFor(a, g)}${chipsFor(a, g)}</div>`;
    function drawCount() {
      // Placement goals are measured in placements; the others in accounts.
      const p = goalProgress(g);
      const unit = g.code === "P" ? (p.target || p.current) === 1 ? "placement" : "placements" : "accounts";
      const big = p.target ? `${p.current} <span class="of">of ${p.target} ${unit}</span>`
        : g.code === "P" ? `${p.current} <span class="of">${unit}</span>`
        : `${p.current} <span class="of">of ${p.accounts} accounts in</span>`;
      const small = [p.target ? toGo(p) : "", g.code === "P" ? `across ${p.inAccts} of ${p.accounts} accounts`
        : p.target ? `out of ${p.accounts} accounts` : ""].filter(Boolean).join(" · ");
      const el = document.getElementById("count");
      el.classList.toggle("met", p.left === 0);
      el.innerHTML = big + (small ? `<div class="of" style="font-size:15px;font-weight:400">${small}</div>` : "");
    }
    function draw() {
      const t = q.value.trim().toLowerCase();
      drawCount();
      view.querySelectorAll("#show button").forEach(b => b.classList.toggle("on", b.dataset.v === show));
      const list = accts.filter(a =>
        (!t || a.name.toLowerCase().includes(t) || (a.custId || "").includes(t)) &&
        (show === "all" || (show === "in") === isIn(a.id, g)));
      document.getElementById("shown").textContent = list.length + " accounts";
      rows.innerHTML = list.length ? list.map(row).join("") : `<div class="empty">No accounts here.</div>`;
    }
    // Rows update in place (they don't vanish from "Not in yet" mid-tap); the filter re-applies on the next change.
    onControl = b => {
      applyControl(b);
      const r = b.closest("[data-row]");
      r.outerHTML = row(findAccount(r.dataset.row));
      drawCount();
    };
    view.querySelectorAll("#show button").forEach(b => b.onclick = () => {
      show = b.dataset.v; sessionStorage.setItem("goalShow", show); draw();
    });
    q.addEventListener("input", draw);
    draw();
  }

  // The in/not-in button, the − / ＋ counter, or (for goals with sizes) the placement count.
  function controlFor(a, g) {
    const ids = `data-acc="${esc(a.id)}" data-goal="${esc(g.id)}"`;
    if (hasOptions(g)) {
      const n = placementCount(a.id, g);
      return `<span class="pill ${n ? "done" : "need"}">${n} placed</span>`;
    }
    if (g.code === "P") {
      return `<div class="counter">
        <button ${ids} data-step="-1" aria-label="One less">−</button>
        <span class="n">${placementCount(a.id, g)}</span>
        <button ${ids} data-step="1" aria-label="One more">＋</button></div>`;
    }
    return `<button class="toggle" ${ids}>${isIn(a.id, g) ? "✓ In" : "Not in"}</button>`;
  }

  // Size chips (one row per variety) for placement goals that list sizes.
  function chipsFor(a, g) {
    if (!hasOptions(g)) return "";
    const s = getStatus(a.id, g.id);
    const on = s && typeof s === "object" ? s : {};
    const legacy = typeof s === "number" && s > 0
      ? `<p class="note" style="margin:4px 0 0">You counted ${s} before sizes were added. Tick the sizes to replace that number.</p>` : "";
    return `<div class="chips">${optionGroups(g).map(gr => `
      <div class="chipgroup">${gr.label ? `<div class="glabel">${esc(gr.label)}</div>` : ""}
        <div class="chiprow">${gr.opts.map(o => `<button class="chip ${on[o.key] ? "on" : ""}"
          data-acc="${esc(a.id)}" data-goal="${esc(g.id)}" data-opt="${esc(o.key)}">${on[o.key] ? "✓ " : ""}${esc(o.size)}</button>`).join("")}
        </div></div>`).join("")}${legacy}</div>`;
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

  function progressLine(g) {
    const p = goalProgress(g);
    if (!p.target) return "";
    return `<div class="sub" style="color:${p.left === 0 ? "var(--green-text)" : "var(--text)"};font-weight:600">${p.current} of ${p.target} · ${toGo(p)}</div>`;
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
          ${progressLine(g)}</div>${state}<span class="chev">›</span></button>`;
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
      <div id="popts" style="${code === "P" ? "" : "display:none"}">
        <label class="field">Sizes to tick (optional, separated by commas)<input type="text" id="sizes"
          value="${esc((g.sizes || []).join(", "))}" placeholder="e.g. 50ml, 375ml, 750ml, 1L, 1.75L"></label>
        <button class="plain" id="stdsizes" type="button" style="margin-top:0">Use standard sizes</button>
        <label class="field">Varieties (optional, separated by commas)<input type="text" id="varieties"
          value="${esc((g.varieties || []).join(", "))}" placeholder="e.g. Blanco, Repo"></label>
        <p class="note">Each variety gets its own row of sizes. Each size you tick in an account counts as one placement.</p>
      </div>
      <label class="field">Target from the report (optional)<input type="text" id="target" inputmode="numeric"
        value="${g.target ? esc(g.target) : ""}" placeholder="e.g. 21 accounts, or 68 placements for a P goal"></label>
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
    wire("code", v => { code = v; document.getElementById("popts").style.display = v === "P" ? "" : "none"; });
    document.getElementById("stdsizes").onclick = () => {
      document.getElementById("sizes").value = "50ml, 375ml, 750ml, 1L, 1.75L";
    };
    const list = id => document.getElementById(id).value.split(",").map(x => x.trim()).filter(Boolean);
    document.getElementById("save").onclick = () => {
      const name = document.getElementById("name").value.trim();
      const start = document.getElementById("start").value, end = document.getElementById("end").value;
      if (!name) return alert("Please type the product name.");
      if (!start || !end || start > end) return alert("Please check the start and end months.");
      Object.assign(g, { name, premise, code, start, end,
        rule: document.getElementById("rule").value.trim(),
        target: parseInt(document.getElementById("target").value, 10) > 0 ? parseInt(document.getElementById("target").value, 10) : null,
        mustMake: document.getElementById("must").checked,
        sizes: code === "P" ? list("sizes") : [],
        varieties: code === "P" ? list("varieties") : [] });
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
      <label class="big secondary" style="text-align:center">Update goals from a file
        <input type="file" id="goalfile" accept=".json,application/json" hidden></label>
      <p class="note">"Update goals" changes only goals (targets, dates, rules, new goals).
        Your accounts and check marks stay as they are.</p>
      <p class="note">${db.accounts.length} accounts · ${db.goals.length} goals</p>
    `, "#/");
    document.getElementById("goalfile").onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      let d;
      try { d = JSON.parse(await f.text()); if (!Array.isArray(d.goals)) throw 0; }
      catch (err) { return alert("That file doesn't look like a Scorecard goals file."); }
      const known = d.goals.filter(x => x && x.id && findGoal(x.id)).length;
      const added = d.goals.filter(x => x && x.id && !findGoal(x.id) && x.name && x.code).length;
      if (!confirm(`Update ${known} goal${known === 1 ? "" : "s"}${added ? ` and add ${added} new` : ""}? Accounts and check marks won't change.`)) return;
      d.goals.forEach(x => {
        if (!x || !x.id) return;
        const g = findGoal(x.id);
        if (!g) { if (x.name && x.code) db.goals.push(x); return; }
        Object.keys(x).forEach(k => {
          const v = x[k];
          const blank = v == null || v === "" || (Array.isArray(v) && !v.length);
          if (!blank) g[k] = v;  // never wipe something you typed in with an empty value
        });
      });
      save();
      alert("Goals updated.");
      go("#/goals");
    };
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
    const c = e.target.closest("button[data-acc]");
    if (c && onControl) return onControl(c);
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
