/* Tung Exchange patch file (all patches combined).
   index.html loads this file after the game code. It adds new systems and fixes without changing index.html.
   Each section below is wrapped so that if one fails, the rest still run. */
(function () {
  /* Wrap or replace an existing game function, keeping the page registry in sync. */
  window.hook = function (name, wrap) {
    const orig = window[name];
    if (typeof orig !== 'function') return console.warn('patch: no function named ' + name);
    const next = wrap(orig);
    window[name] = next;
    for (const k in PG) if (PG[k] === orig) PG[k] = next;
  };
  /* Add a shop item. Append only: never reorder or remove items, or saved games will point at the wrong asset.
     cat: V vehicles, P property, M marine, B business, E entertainment, L luxury, I infrastructure, X mega.
     inc, maint and app are percentages per year. */
  window.addAsset = function (cat, name, price, inc, maint, app) {
    CAT.push({ i: CAT.length, c: cat, n: name, p: price, inc: inc, mt: maint, app: app });
  };
})();

/* ===== 01-amount-box.js ===== */
try {
/* Buy by amount in A, with a live order total. */
(function () {
  /* 1.1.0: buy by amount in A, plus a live order total under the trade box. */
  function costs(a) {
    return { sp: a.cr ? (a.rug ? 0.08 : 0.004) : 0.0005, fr: a.cr ? 0.004 : 0.001 };
  }
  function updatePreview() {
    const el = document.getElementById('prev');
    const qi = document.getElementById('qty');
    if (!el || !qi || !U.sel) return;
    const a = get(U.sel);
    if (!a) return;
    const c = costs(a);
    const q = +qi.value || 0;
    if (q <= 0) { el.textContent = 'Order total: enter a quantity or an amount'; el.className = 'mu'; return; }
    const px = a.p * (1 + c.sp), amt = q * px, fee = Math.max(1, amt * c.fr), tot = amt + fee;
    el.textContent = f(q, a.cr ? 4 : 0) + ' units at ' + f(px, 4) + ' A = ' + A(tot) + ' (fee ' + f(fee) + ' A)' + (tot > S.cash ? ', more than your cash' : '');
    el.className = tot > S.cash ? 'r' : 'mu';
  }
  hook('tk', orig => function (k) {
    return orig(k) + '<div class=tk><input id=amt type=number min=0 placeholder="Or amount in A" inputmode=decimal><span id=prev class=mu>Order total: enter a quantity or an amount</span></div>';
  });
  document.addEventListener('input', e => {
    if (e.target.id === 'amt') {
      const a = U.sel && get(U.sel);
      if (!a) return;
      const c = costs(a), v = +e.target.value || 0, px = a.p * (1 + c.sp);
      let q = v / (px * (1 + c.fr));
      if (q * px * c.fr < 1) q = (v - 1) / px;
      q = q > 0 ? (a.cr ? Math.floor(q * 1e6) / 1e6 : Math.floor(q)) : 0;
      document.getElementById('qty').value = q > 0 ? q : '';
    }
    if (e.target.id === 'amt' || e.target.id === 'qty') updatePreview();
  });
  document.addEventListener('click', () => setTimeout(updatePreview, 0));
})();
} catch (e) { console.warn('patch 01-amount-box.js failed', e); }

/* ===== 02-replace-companies.js ===== */
try {
/* New companies cycle into the market as old ones go bankrupt or are acquired.
   Bankruptcy odds are untouched. Entry is gradual and follows the economy. Edit COMPANY_CFG to tune it. */
(function () {
  const CFG = window.COMPANY_CFG = window.COMPANY_CFG || {
    chance: { bull: 0.14, flat: 0.09, bear: 0.06, recession: 0.03 }, // base chance, scaled per vacancy (about 40% of this per empty slot per day)
    cooldown: 0,    // unused; entry is paced by the per-vacancy chance
    max: 300,       // cap on listed companies when the market is growing
    growth: 0.02    // daily chance of an extra listing in a bull market once every sector is full
  };
  const base = CFG.targets = CFG.targets || {};
  if (!Object.keys(base).length) LIST.split(';').forEach(x => { const k = x.split(',')[2]; base[k] = (base[k] || 0) + 1; });
  const SUF = ['Labs', 'Holdings', 'Dynamics', 'Partners', 'Systems', 'Group', 'Biotech', 'Ventures', 'Works', 'Global'];
  const TAG = { T: 'software and computing', E: 'energy and utilities', F: 'financial services', C: 'consumer and media', I: 'industrial manufacturing', X: 'transport and logistics', H: 'speculative ventures' };

  function found(sec) {
    let n, t, tries = 0;
    do {
      n = pick(FN) + ' ' + pick(SUF);
      t = Array.from({ length: ri(3, 4) }, () => String.fromCharCode(65 + ri(0, 25))).join('');
    } while (tries++ < 60 && (S.st.some(s => s.id === t || s.n === n) || S.cr.some(c => c.id === t)));
    if (S.st.some(s => s.id === t)) return;
    const s = mk(n, t, sec), yr = 2030 + Math.floor(S.day / 365);
    s.uid = 'C' + (S.nextUid = (S.nextUid || S.st.length) + 1);
    s.yr = yr; s.young = 1;
    s.sh *= rn(0.05, 0.4); s.rev *= rn(0.1, 0.5); s.debt *= 0.5;
    s.gr = rn(0.02, 0.25); s.fv = s.p * rn(0.9, 1.2);
    S.st.push(s); S.lastFound = S.day;
    news('New listing: ' + n + ' (' + t + '), a ' + (TAG[sec] || SEC[sec][0].toLowerCase()) + ' company founded in ' + yr + ', lists at ' + f(s.p) + ' A per share', 'IPO', t);
  }

  hook('step', orig => function () {
    orig();
    if (!S || !S.live) return;
    const live = S.st.filter(s => s.on), ch = (CFG.chance[S.reg] === undefined ? 0.09 : CFG.chance[S.reg]) * 0.4;
    let made = 0, full = true;
    for (const k in base) {
      const d = base[k] - live.filter(s => s.s === k).length;
      if (d > 0) full = false;
      for (let i = 0; i < d && made < 3; i++) if (R() < ch) { found(k); made++; }
    }
    if (full && live.length < CFG.max && S.reg == 'bull' && R() < CFG.growth) found(pick(Object.keys(base)));
  });
})();
} catch (e) { console.warn('patch 02-replace-companies.js failed', e); }

/* ===== 03-ui-stability.js ===== */
try {
/* Stable live updates and iPhone input zoom fix.
   The header is built once and only its values change, so buttons stay clickable while the market runs.
   The page body only refreshes when the player has been idle, and keeps scroll, inputs and open sections. */
(function () {
  let last = Date.now();
  ['pointerdown', 'keydown', 'touchstart', 'wheel', 'input'].forEach(e => addEventListener(e, () => { last = Date.now(); }, { passive: true }));
  const st = document.createElement('style');
  st.textContent = '@media (hover:none) and (pointer:coarse){input,select,textarea{font-size:16px!important}}';
  document.head.appendChild(st);
  const $i = id => document.getElementById(id);

  window.hdr = function () {
    const h = $i('top');
    if (!$i('hb')) {
      h.innerHTML = '<div class=row id=hb><span class=br>TUNG <i>EXCHANGE</i></span><span class=mu id=hd></span><span id=hr></span><span class=sp></span><span class=mu id=hn></span><b class=au id=hw></b></div>' +
        '<div class=row style="margin-top:6px"><button id=hp onclick="play()"></button><button onclick="adv(1)">+1D</button><button onclick="adv(7)">+7D</button><button onclick="adv(30)">+30D</button>' +
        '<select id=hs onchange="U.sp=+this.value;if(U.play){pause();play()}"><option value=800>1x<option value=400>2x<option value=160>5x<option value=70>10x</select><span class=sp></span><button id=hm onclick="setMode()"></button></div>' +
        '<nav>' + NAV.map(x => '<button data-p="' + x[0] + '" onclick="go(\'' + x[0] + '\')">' + x[1] + '</button>').join('') + '</nav>';
      $i('hs').value = U.sp;
    }
    const n = nw();
    $i('hd').textContent = dt(S.day);
    const r = $i('hr'); r.textContent = REG[S.reg][2]; r.className = (S.reg == 'recession' || S.reg == 'bear') ? 'r' : 'g';
    $i('hn').textContent = S.name + ' | ' + cls(n) + ' | ' + (S.diff || 'Custom');
    $i('hw').textContent = A(n);
    const p = $i('hp'); p.textContent = U.play ? 'Pause' : 'Resume'; p.className = U.play ? 'br2' : 'bg';
    $i('hm').textContent = (S.mode || 'simple') == 'simple' ? 'Mode: Simple' : 'Mode: Advanced';
    h.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.p == U.p));
  };

  function refreshPage() {
    const pg = $i('pg'), y = scrollY, vals = {};
    pg.querySelectorAll('input[id],select[id]').forEach(e => { vals[e.id] = e.value; });
    const op = [...pg.querySelectorAll('details')].map(d => d.open);
    render(1);
    pg.querySelectorAll('input[id],select[id]').forEach(e => { if (e.id in vals) e.value = vals[e.id]; });
    pg.querySelectorAll('details').forEach((d, i) => { if (op[i]) d.open = true; });
    scrollTo(0, y);
  }

  window.play = function () {
    if (U.play) { pause(); hdr(); return; }
    U.play = 1; clearInterval(U.tm);
    U.tm = setInterval(() => {
      if (!S) return;
      step();
      if (S.day % 5 == 0) save();
      hdr();
      const a = document.activeElement;
      if (Date.now() - last > 2500 && !(a && /INPUT|SELECT|TEXTAREA/.test(a.tagName))) refreshPage();
    }, U.sp);
    hdr();
  };
})();
} catch (e) { console.warn('patch 03-ui-stability.js failed', e); }

/* ===== 04-difficulty-mode.js ===== */
try {
/* Difficulty cards on the new game screen, save migration, and the Simple / Advanced mode switch. */
(function () {
  function migrate() { if (!S.diff) S.diff = 'Custom'; if (!S.mode) S.mode = 'simple'; }
  window.setMode = function () { S.mode = (S.mode || 'simple') == 'simple' ? 'advanced' : 'simple'; save(); render(1); };

  const st = document.createElement('style');
  st.textContent = '.dc{display:flex;gap:8px;flex-wrap:wrap}.dc button{flex:1;min-width:110px;padding:10px;text-align:left}.dc button.on{border-color:var(--au);background:#1f2430}';
  document.head.appendChild(st);

  hook('setup', o => function () {
    o();
    const cp = document.getElementById('cp'), cu = document.getElementById('cu');
    if (!cp) return;
    const D = [['Easy', 100000], ['Normal', 25000], ['Hard', 5000]];
    U.diff = U.diff || 'Normal';
    cp.style.display = 'none'; if (cu) cu.style.display = 'none';
    if (cp.previousElementSibling) cp.previousElementSibling.textContent = 'Difficulty (sets starting capital only)';
    const box = document.createElement('div'); box.className = 'dc';
    const draw = () => {
      box.innerHTML = D.map(d => '<button data-d="' + d[0] + '" class="' + (U.diff == d[0] ? 'on' : '') + '"><b>' + d[0] + '</b><br><span class=mu>' + f(d[1], 0) + ' A</span></button>').join('');
      cp.innerHTML = '<option value="' + D.find(d => d[0] == U.diff)[1] + '">';
    };
    box.onclick = e => { const b = e.target.closest('button'); if (b) { U.diff = b.dataset.d; draw(); } };
    cp.parentNode.insertBefore(box, cp); draw();
  });
  hook('newGame', o => function () { o.apply(this, arguments); S.diff = U.diff || 'Normal'; S.mode = S.mode || 'simple'; save(); });
  hook('load', o => function () { const r = o.apply(this, arguments); if (r) migrate(); return r; });

  const re = /<details style="margin-top:10px"><summary class=mu>Financials and research<\/summary>[\s\S]*?<\/details>/;
  function plain(k) {
    const a = get(k), P = S.pos[k];
    if (!P) return '<div class=pn style="margin-bottom:10px">You do not own any ' + a.id + ' yet. You have ' + A(S.cash) + ' available to invest.</div>';
    const pl = P.q * (a.p - P.a);
    return '<div class=pn style="margin-bottom:10px">You own ' + f(P.q, a.cr ? 4 : 0) + ' units worth ' + A(P.q * a.p) + '. You are ' + (pl >= 0 ? 'up ' : 'down ') + '<b class=' + (pl >= 0 ? 'g' : 'r') + '>' + A(Math.abs(pl)) + '</b> on this.</div>';
  }
  hook('detail', o => function (k) {
    let h = o(k);
    if (!get(k)) return h;
    if ((S.mode || 'simple') == 'simple') return plain(k) + h.replace(re, '');
    const a = get(k), x = a.h.slice(-31), rt = [];
    for (let i = 1; i < x.length; i++) rt.push(Math.log(x[i] / x[i - 1]));
    const m = rt.reduce((s, v) => s + v, 0) / (rt.length || 1), sd = Math.sqrt(rt.reduce((s, v) => s + (v - m) ** 2, 0) / (rt.length || 1));
    return h + '<div class=pn style="margin-bottom:10px"><div class=ph>Advanced</div>30-day range ' + f(Math.min(...x), 4) + ' to ' + f(Math.max(...x), 4) + ' A | daily volatility ' + (sd * 100).toFixed(2) + '% | volume ' + (a.vol ? f(a.vol, 0) : 'n/a') + '</div>';
  });
  if (S) { migrate(); render(1); }
})();
} catch (e) { console.warn('patch 04-difficulty-mode.js failed', e); }

/* ===== 05-sell-all.js ===== */
try {
/* Sell Everything on the dashboard and Sell All on each company and coin page, with confirmation. */
(function () {
  const sp = a => a.cr ? (a.rug ? 0.08 : 0.004) : 0.0005, fr = a => a.cr ? 0.004 : 0.001;
  function est(k) {
    const a = get(k), P = S.pos[k], px = a.p * (1 - sp(a)), amt = P.q * px, fee = Math.max(1, amt * fr(a));
    return { k, a, q: P.q, px, amt, fee, net: amt - fee };
  }
  const longs = () => Object.keys(S.pos).filter(k => S.pos[k].q > 0 && get(k) && get(k).on);
  window.closeModal = () => { const m = document.getElementById('mdl'); if (m) m.remove(); };
  function modal(html) {
    closeModal();
    const m = document.createElement('div'); m.id = 'mdl';
    m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.65);z-index:20;display:flex;align-items:center;justify-content:center;padding:12px';
    m.innerHTML = '<div class=pn style="max-width:480px;width:100%;max-height:80vh;overflow:auto">' + html + '</div>';
    m.onclick = e => { if (e.target == m) m.remove(); };
    document.body.appendChild(m);
  }
  function ask(keys, title) {
    if (!keys.length) return msg('You have no positions to sell', 1);
    const rows = keys.map(est), tot = rows.reduce((s, r) => s + r.net, 0);
    modal('<div class=ph>' + title + '</div><div class=tw><table><tr><th>Holding<th>Units<th>Est. proceeds</tr>' +
      rows.map(r => '<tr><td>' + r.a.n + '<td>' + f(r.q, r.a.cr ? 4 : 0) + '<td>' + A(r.net) + '</tr>').join('') + '</table></div>' +
      '<div style="margin:10px 0"><b>Estimated total after fees: ' + A(tot) + '</b></div>' +
      '<div class=mu>Sold at the current price less a small spread and fee. Short positions, assets and businesses are not touched. This game has no pending orders, so none are affected.</div>' +
      '<div class=tk><button class=br2 onclick="confirmSell(\'' + keys.join(',') + '\')">Confirm sale</button><button onclick="closeModal()">Cancel</button></div>');
  }
  window.sellEverything = () => ask(longs(), 'Sell everything: all stocks and crypto');
  window.sellAll = k => { const a = get(k); ask(longs().filter(x => x == k), 'Sell all ' + (a ? a.n : '')); };
  window.confirmSell = str => {
    let n = 0, total = 0;
    str.split(',').forEach(k => {
      const a = get(k);
      if (!a || !a.on || !S.pos[k] || S.pos[k].q <= 0) return;
      const r = est(k);
      fill(k, -r.q, r.px, r.fee); log('SELL', a.n, r.q, r.px, r.amt, r.fee);
      n++; total += r.net;
    });
    closeModal();
    if (!n) return msg('Nothing was sold', 1);
    S.peak = Math.max(S.peak, nw()); chk(); save(); render(1);
    msg('Sold ' + n + ' position' + (n > 1 ? 's' : '') + ' for about ' + A(total));
  };
  hook('dash', o => function () {
    return '<div class=row style="margin-bottom:10px"><button class=br2 onclick="sellEverything()">Sell everything</button><span class=mu>Sells all stocks and crypto. Assets and businesses are kept.</span></div>' + o();
  });
  hook('tk', o => function (k) {
    const P = S.pos[k];
    return o(k) + (P && P.q > 0 ? '<div class=tk><button class=br2 onclick="sellAll(\'' + k + '\')">SELL ALL</button></div>' : '');
  });
})();
} catch (e) { console.warn('patch 05-sell-all.js failed', e); }

/* ===== 06-geraldocoin.js ===== */
try {
/* GeraldoCoin (GERL): meme token, 1,000,000,000 supply. Added to new games and existing saves. */
(function () {
  function ensure() {
    if (!S || S.cr.some(c => c.id == 'GERL')) return;
    const c = mkCoin('GeraldoCoin', 'GERL', false);
    c.p = +rn(0.004, 0.03).toFixed(5); c.h = [c.p]; c.sup = 1e9; c.sg = rn(0.1, 0.16); c.mu = 0;
    c.fl = ['Meme token with no product or revenue'];
    S.cr.push(c);
    news('GeraldoCoin (GERL), a meme token dedicated to Geraldo the hamster, begins trading', 'CRYPTO', c.k);
    save();
  }
  hook('newGame', o => function () { o.apply(this, arguments); ensure(); });
  hook('load', o => function () { const r = o.apply(this, arguments); if (r) ensure(); return r; });
  ensure();
})();
} catch (e) { console.warn('patch 06-geraldocoin.js failed', e); }

/* ===== 07-world-companies.js ===== */
try {
/* 165 more companies across 12 sectors, 12 countries with 36 locations, hidden-link regional events, extra indexes. */
(function () {
  Object.assign(SEC, { R: ['Real Estate', .07, .2], Y: ['Space', .1, .4], G: ['Agriculture', .06, .22], N: ['Telecoms', .07, .18], V: ['Tourism', .08, .27] });
  const SRC = {
    T: "Trallalerro Technologies,TRAL;Alpha Computing Group,ALPH;Glorbo Systems,GLRB;Quantum Rizz Labs,QRL;Skronk Technologies,SKRN;Tungularity AI,TGAI;Bingleton Digital,BING;Megamind Solutions,MEGA;Zorblax Computing,ZORB;SigmaCore Industries,SGCR;Wafflix Systems,WAFF;Brainwave Dynamics,BWAV;FlibberTech,FLIB;Omniglobal AI,OMNI;Kronk Software,KRON;Yapper Technologies,YAPR;Hyperion Data Systems,HYPR;Glup Industries,GLUP;AlphaOmega Computing,AOMG;Tralalero Digital,TRLD",
    E: "Alpha Energy Corporation,AENC;Tung Fusion Group,TFUS;Glungus Power,GLPW;Trallalerro Energy,TREN;MegaVolt Industries,MVLT;Skibidi Solar,SKSO;Bingleton Nuclear,BNUC;Infinite Tung Energy,INFT;Grimace Power Holdings,GRMP;Zorblax Renewables,ZREN;Hypernova Energy,HNVA;WaffleGrid Utilities,WGRD;Omega Fuel Corporation,OMFC;Flibberton Gas,FLBG;SigmaHydro,SGHY;Glorbo Electric,GLEC;AlphaPrime Energy,APEN;Kronk Power Systems,KRPS;Tungsten Energy Group,TSEN;Blorbo Utilities,BLUT",
    F: "Alpha Wealth Group,ALWG;Trallalerro Capital,TRCP;SigmaPrime Holdings,SGPR;Glorbo Financial,GLFN;Infinite Rizz Capital,IRZC;Bingleton Banking Group,BBNK;Omega Wealth Partners,OMEG;Tung Dynasty Investments,TDYN;Megamind Capital,MMCP;Skronk Securities,SKSC;Kronk Financial Group,KRFG;Hyperion Asset Management,HYAM;Flibberton Holdings,FLBH;Zorblax Capital,ZCAP;AlphaOmega Investments,AOIV;Glungus Financial,GLFN2;Yapper Bank Corporation,YBNK;Prime Aura Holdings,PRAH;Blorbo Capital Partners,BLCP;Generational Sigma Group,GNSG",
    C: "Trallalerro Studios,TRST;Alpha Media Group,ALMD;Glorbo Entertainment,GLEN;Bingleton Pictures,BING2;Skibidi Broadcasting,SKBR;RizzPop Media,RPOP;Tung Television Network,TTNV;Yapper Media Corporation,YPMC;WaffleWorks,WAFL;Grimace Global Foods,GRFD;Kronk Consumer Group,KRCG;Glungus Productions,GLPR;Omega Entertainment,OMEN;Flibberton Fashion,FLBF;SigmaSound Records,SGSR;Blorbo Studios,BLST;Megamind Toys,MMTO;Zorblax Luxury Group,ZLUX;AlphaPrime Retail,APRT;Mewtopia Entertainment,MEWT",
    I: "Trallalerro Heavy Industries,TRHI;AlphaForge Manufacturing,AFMG;Glorbo Engineering,GLEN2;Tungsten Dynamics,TGDN;Kronk Industrial Group,KRIG;Bingleton Machinery,BMAC;Omega Fabrication,OMFB;Skronk Heavy Manufacturing,SKHM;Zorblax Materials,ZMAT;Hyperion Industrial,HIND;Glungus Steel Corporation,GLST;SigmaForge Industries,SGFG;Flibberton Manufacturing,FLBM;MegaStructure Group,MSGR;WaffleTech Manufacturing,WTMG;AlphaPrime Engineering,APEN2;Blorbo Construction,BLCS;TungWorks International,TWKS;Grimace Materials Group,GRMG;Infinite Fabrication,INFB",
    X: "Trallalerro Aviation,TRAV;Alpha Aerospace,ALAS;Glorbo Motors,GLMO;Tung Hyperdrive Systems,THDS;Bingleton Airways,BAWY;Omega Transport Group,OMTR;Rizz Racing Corporation,RRC;Skibidi Logistics,SKLG;Kronk Automotive,KRAT;Zorblax Aerospace,ZAX;Hyperion Aviation,HYAV;Flibberton Freight,FLFR;Sigma Mobility,SGMB;Glungus Motors,GLMT;WaffleJet International,WFJT;AlphaPrime Automotive,APAM;Blorbo Shipping,BLSH;Tung Transit Group,TTGR;Megamind Aerospace,MMAS;Infinite Mobility,INMB",
    H: "Trallalerro Ventures,TRLV;AlphaX Holdings,ALPX;GlorboCoin Corporation,GLBC;The Bingleton Group,BING3;TrustTheProcess Ltd,TTPR;Kronk Capital Ventures,KRCV;OmegaMoon Industries,OMMN;Skronk Holdings,SKHD;Flibberton Global,FLGL;Zorblax Ventures,ZVNT;Blorbo Unlimited,BLUN;Delusional Alpha Group,DAGR;TungMoon Corporation,TMC;HyperRizz Ventures,HRZV;Glungus Global,GLGB;Waffle Capital International,WFCP;Infinite Bingleton,INBG;Sigma Speculation Group,SSSG;Megamind Ventures,MMVN;The Tralalero Corporation,TTCO",
    R: "Alpha Estates;Tung Property Group;Glorbo Developments;Bingleton Properties;Omega Real Estate",
    Y: "Alpha Orbit;Tung Galactic;Zorblax Spaceworks;Hyperion Space Systems;Glungus Aerospace Research",
    G: "Trallalerro Agriculture;Glungus Resources;Omega Harvest;Alpha Mining Corporation;Bingleton Farming Group",
    N: "AlphaConnect;Tung Networks;Bingleton Telecom;Glorbo Infrastructure;Sigma Communications",
    V: "Rizz Resorts;Glorbo Holidays;Trallalerro International;Alpha Luxury Resorts;WaffleWorld Parks"
  };
  const LOC = ("Port Tungsten|Tungland|F|5;Gravelton|Tungland|I|3;Saltmere|Tungland|S|1;New Valdor|Valdoria|T|5;Kessel Bay|Valdoria|X|3;Ashfen|Valdoria|S|1;Karnak City|Karnak|F|5;Dunmarrow|Karnak|E|3;Pell|Karnak|S|1;Orsova Central|Orsova|T|5;Brightwater|Orsova|I|3;Little Vesk|Orsova|S|1;Brisca Harbour|Brisca|X|5;Ridgeway|Brisca|A|3;Tolliver|Brisca|S|1;Mistral Coast|Zephyria|V|3;Zephyr Forge|Zephyria|I|3;Quill|Zephyria|S|1;Mordan Gate|Mordania|X|3;Blackpool Fields|Mordania|A|3;Hollow|Mordania|S|1;Aurelia Prime|Aurelia|I|3;Sunspire|Aurelia|V|3;Vint|Aurelia|S|1;Sundara Bay|Sundara|V|3;Kharas|Sundara|E|3;Tamb|Sundara|S|1;Nordhaven|Nordheim|E|5;Frostgate|Nordheim|I|3;Olvik|Nordheim|S|1;Qaz Central|Qazaria|F|3;Red Plains|Qazaria|A|3;Yurt|Qazaria|S|1;Lumen City|Lumeria|T|3;Greenmarch|Lumeria|A|3;Pebble|Lumeria|S|1").split(';').map(x => { const a = x.split('|'); return { c: a[0], k: a[1], t: a[2], w: +a[3] }; });
  window.LOCS = LOC;
  /* Raise each sector's refill target so the new companies are replaced too. */
  if (window.COMPANY_CFG && COMPANY_CFG.targets && !COMPANY_CFG.targetsRaised) { COMPANY_CFG.targetsRaised = 1; Object.keys(SRC).forEach(k => { COMPANY_CFG.targets[k] = (COMPANY_CFG.targets[k] || 0) + SRC[k].split(';').length; }); }
  const PREF = { T: 'T', E: 'E', F: 'F', C: 'F', I: 'I', X: 'X', R: 'F', Y: 'T', G: 'A', N: 'T', V: 'V' };
  const EV = [
    ['A severe earthquake damages roads, ports and factories', -1, 'IXCGN', 1.3], ['Flooding disrupts transport links and local industry', -1, 'IXGC', 1],
    ['Political unrest unsettles local business and investors', -1, 'all', .8], ['Border tensions disrupt trade and shipping', -1, 'XICG', 1],
    ['A regional power-grid failure halts production', -1, 'IETNC', 1.2], ['The government announces a major infrastructure programme', 1, 'IXRN', 1],
    ['A large oil and mineral discovery is announced', 1, 'EGI', 1.5], ['Wealthy investors relocate to the region', 1, 'FRCV', 1],
    ['A new industrial zone opens with generous incentives', 1, 'IXT', 1], ['A local research institute announces a technology breakthrough', 1, 'TYN', 1.2]];

  function assignLoc(s) {
    const w = LOC.map(l => l.w * (l.t == PREF[s.s] ? 3 : 1));
    let r = R() * w.reduce((a, b) => a + b, 0), i;
    for (i = 0; i < w.length - 1; i++) { r -= w[i]; if (r <= 0) break; }
    s.loc = i;
  }
  function addCompanies() {
    const used = new Set(S.st.map(s => s.id));
    const uniq = t => {
      if (!used.has(t)) return t;
      for (let i = 0; i < 26; i++) { const u = t.slice(0, -1) + String.fromCharCode(65 + i); if (!used.has(u)) return u; }
      let u; do { u = t.slice(0, 2) + ri(10, 99); } while (used.has(u)); return u;
    };
    const auto = n => { const w = n.replace(/[^A-Za-z ]/g, '').split(' '); return (w[0].slice(0, 2) + (w[1] || w[0]).slice(0, 2)).toUpperCase(); };
    Object.keys(SRC).forEach(sec => {
      S.sf[sec] = S.sf[sec] || 0;
      SRC[sec].split(';').forEach(e => {
        const a = e.split(','), tk = uniq(a[1] || auto(a[0]));
        used.add(tk);
        const s = mk(a[0], tk, sec);
        s.uid = 'N' + (++S.nextUid); s.yr = ri(1960, 2024);
        const w = [s.p]; for (let i = 0; i < 120; i++) w.push(w[w.length - 1] * Math.exp(-(s.mu / 365 + s.sg / 19.1 * gauss())));
        s.h = w.reverse().map(x => +x.toFixed(4));
        assignLoc(s); S.st.push(s);
      });
    });
  }
  function regional() {
    const li = ri(0, LOC.length - 1), l = LOC[li], ev = pick(EV), sev = ri(1, 3);
    S.st.filter(s => s.on && s.loc === li).forEach(s => {
      const ex = ev[2] == 'all' || ev[2].includes(s.s) ? 1 : .35;
      const imp = ev[1] * sev * rn(.03, .07) * ex * ev[3] * (ev[1] < 0 ? 1.2 - s.stab * .6 : 1);
      J(s, imp); s.fv *= 1 + imp * .5;
    });
    S.rev = S.rev || [];
    S.rev.unshift({ d: S.day, loc: li, txt: ev[0], sev, s: ev[1] }); if (S.rev.length > 100) S.rev.pop();
    news(l.c + ', ' + l.k + ': ' + ev[0], 'REGION'); S.news[0].sev = sev; S.news[0].loc = li;
  }
  function idx() {
    ['F', 'C', 'X'].forEach(k => {
      const a = S.ix[k] || (S.ix[k] = [1000]); let n = 0, d = 0;
      S.st.forEach(s => { if (s.on && s.s == k && s.h.length > 1) { const o = s.h[s.h.length - 2], w = o * s.sh; n += w * (s.h[s.h.length - 1] / o - 1); d += w; } });
      a.push(a[a.length - 1] * (1 + (d ? n / d : 0))); if (a.length > 1500) a.shift();
    });
  }
  function init() {
    if (!S) return;
    for (const k in SEC) if (S.sf[k] === undefined) S.sf[k] = 0;
    if (!S.w7) { S.w7 = 1; S.rev = S.rev || []; S.nextUid = S.nextUid || S.st.length; addCompanies(); }
    S.st.forEach(s => { if (s.loc == null) assignLoc(s); });
    save();
  }
  hook('step', o => function () {
    for (const k in SEC) if (S.sf[k] === undefined) S.sf[k] = 0;
    o();
    S.st.forEach(s => { if (s.loc == null) assignLoc(s); });
    idx();
    if (S.live && R() < .006) regional();
  });
  hook('ov', o => function () {
    const row = (n, k) => { const a = S.ix[k] || [1000], c = a[a.length - 1] / (a[a.length - 2] || a[a.length - 1]) - 1; return '<tr><td>' + n + '<td>' + f(a[a.length - 1]) + '<td class=' + sg(c) + '>' + pc(c) + '</tr>'; };
    return o() + '<table style="margin-top:8px">' + row('Finance Index', 'F') + row('Consumer Index', 'C') + row('Transport Index', 'X') + '</table>';
  });
  hook('detail', o => function (k) {
    const h = o(k), a = get(k);
    return a && !a.cr && a.loc != null ? h + '<div class=mu style="margin:-4px 0 10px 4px">Based in ' + LOC[a.loc].c + ', ' + LOC[a.loc].k + '</div>' : h;
  });
  hook('newGame', o => function () { o.apply(this, arguments); init(); });
  hook('load', o => function () { const r = o.apply(this, arguments); if (r) init(); return r; });
  init();
})();
} catch (e) { console.warn('patch 07-world-companies.js failed', e); }

/* ===== 08-assisted-investing.js ===== */
try {
/* Assisted investing: four providers, risk categories, lock-in periods tied to the in-game calendar. */
(function () {
  const PV = [
    { id: 'skib', n: 'Skibidi Securities International', m: 'SS', c: '#6b7a8c', yr: 1998, rep: 2, min: 100, max: 5000, d: 'A retail-focused broker built for first-time investors. Small tickets, simple paperwork and a modest track record.' },
    { id: 'rizz', n: 'Rizzvest Capital Group', m: 'RC', c: '#3f8f9a', yr: 1991, rep: 3, min: 1000, max: 50000, d: 'A growing mid-market manager serving active private investors with a developing research desk.' },
    { id: 'sigm', n: 'Sigma Holdings & Asset Management', m: 'SH', c: '#5b8def', yr: 1978, rep: 4, min: 10000, max: 1000000, d: 'An established asset manager with institutional-grade research and a long-standing client base.' },
    { id: 'aura', n: 'Aura Maxx Investment Industries', m: 'AM', c: '#c9a45c', yr: 1954, rep: 5, min: 100000, max: 1e15, d: 'The most prestigious house in the Tungiverse, serving large private fortunes and family offices.' }];
  const RT = { low: 'Established, steadier company. Smaller swings, but losses are still possible.', med: 'Moderate growth potential with moderate swings.', high: 'Volatile company. Large gains or large losses are possible, including losing most of the money.' };
  const RL = { low: 'Low', med: 'Medium', high: 'High' };
  const risk = s => s.s == 'H' || s.sg > .45 || s.stab < .35 ? 'high' : (s.stab > .65 && s.sg < .28 ? 'low' : 'med');
  const ini = () => { if (S && !S.ai) S.ai = { list: [], opps: [], next: 0, n: 0 }; };
  const val = i => { const a = get(i.k); return a ? i.sh * a.p : 0; };
  function gen() {
    ini(); S.ai.opps = []; S.ai.next = S.day + 30;
    const live = S.st.filter(s => s.on && s.h.length > 20);
    PV.forEach(p => ['low', 'med', 'high'].forEach(r => {
      live.filter(s => risk(s) == r).sort(() => R() - .5).slice(0, 3).forEach(s =>
        S.ai.opps.push({ id: 'O' + (++S.ai.n), pv: p.id, k: s.id, risk: r, days: pick(r == 'low' ? [90, 180, 365] : r == 'med' ? [60, 90, 180] : [30, 60, 90]) }));
    }));
  }
  function mature() {
    S.ai.list.forEach(i => {
      if (i.st != 'a' || S.day < i.mat) return;
      const a = get(i.k), v = val(i);
      i.st = 'd'; i.end = v; i.endDay = S.day; S.cash += v;
      log('ASSISTED PAYOUT', a ? a.n : i.k, i.sh, a ? a.p : 0, v);
      news('Assisted investment in ' + (a ? a.n : i.k) + ' matured: ' + A(i.amt) + ' became ' + A(v), 'MARKET', i.k);
      msg('Investment matured: ' + A(i.amt) + ' became ' + A(v), v < i.amt);
    });
  }
  hook('step', o => function () { ini(); o(); ini(); if (S.live) { if (!S.ai.opps.length || S.day >= S.ai.next) gen(); mature(); } });
  hook('nw', o => function () { return o() + (S.ai ? S.ai.list.reduce((s, i) => s + (i.st == 'a' ? val(i) : 0), 0) : 0); });
  hook('newGame', o => function () { o.apply(this, arguments); S.ai = { list: [], opps: [], next: 0, n: 0 }; });
  hook('load', o => function () { const r = o.apply(this, arguments); if (r) ini(); return r; });

  window.aiPrev = () => {
    const o = S.ai.opps.find(x => x.id == U.aiSel), a = o && get(o.k), v = +document.getElementById('aiAmt').value || 0, e = document.getElementById('aiEst');
    if (e && a) e.textContent = 'At the current price this buys about ' + f(v / a.p, 2) + ' shares.';
  };
  window.aiGo = () => {
    const o = S.ai.opps.find(x => x.id == U.aiSel); if (!o) return;
    const p = PV.find(x => x.id == o.pv), a = get(o.k), amt = Math.floor(+document.getElementById('aiAmt').value || 0);
    if (!a || !a.on) return msg('This company is no longer available', 1);
    if (amt < p.min || amt > p.max) return msg('Amount must be between ' + A(p.min) + ' and ' + (p.max >= 1e12 ? 'no limit' : A(p.max)), 1);
    if (amt > S.cash) return msg('Insufficient cash', 1);
    S.ai.list.push({ id: 'I' + (++S.ai.n), pv: p.id, k: o.k, risk: o.risk, amt, sh: amt / a.p, px: a.p, start: S.day, mat: S.day + o.days, days: o.days, st: 'a' });
    S.cash -= amt; log('ASSISTED INVEST', a.n, amt / a.p, a.p, amt);
    msg('Invested ' + A(amt) + ' in ' + a.n + ' until ' + dt(S.day + o.days)); U.aiSel = null; save(); render(1);
  };
  const pn = id => PV.find(p => p.id == id).n;
  function invest() {
    ini(); if (!S.ai.opps.length || S.day >= S.ai.next) gen();
    const ad = S.mode == 'advanced', pv = U.pv || 'skib', P = PV.find(p => p.id == pv), rk = U.rk || 'low';
    const cards = PV.map(p => '<div class=pn style="cursor:pointer;' + (p.id == pv ? 'border-color:var(--au)' : '') + '" onclick="U.pv=\'' + p.id + '\';U.aiSel=null;render(1)"><div class=row><div style="width:32px;height:32px;border-radius:4px;background:' + p.c + ';display:flex;align-items:center;justify-content:center;font-weight:700;color:#0b0d10">' + p.m + '</div><b>' + p.n + '</b></div><div class=mu style="margin-top:6px">Est. ' + p.yr + ' | ' + '★'.repeat(p.rep) + '☆'.repeat(5 - p.rep) + '<br>' + A(p.min) + ' to ' + (p.max >= 1e12 ? 'no limit' : A(p.max)) + '</div></div>').join('');
    const L = S.ai.opps.filter(o => o.pv == pv && o.risk == rk && get(o.k) && get(o.k).on);
    const rows = L.map(o => { const a = get(o.k); return '<tr><td>' + a.n + ' <span class=mu>' + a.id + '</span><td>' + f(a.p) + '<td>' + o.days + ' days' + (ad ? '<td>' + (a.sg * 100).toFixed(0) + '%<td>' + Math.round(a.stab * 100) + '/100<td>' + SEC[a.s][0] : '') + '<td><button onclick="U.aiSel=\'' + o.id + '\';render(1)">Select</button></tr>'; }).join('');
    const sel = S.ai.opps.find(x => x.id == U.aiSel && x.pv == pv), sa = sel && get(sel.k);
    const review = sel && sa && sa.on ? '<div class=pn style="margin-top:10px"><div class=ph>Review investment</div><div class=mu>Provider: ' + P.n + '<br>Company: ' + sa.n + ' (' + sa.id + ') at ' + f(sa.p) + ' A per share<br>Risk: ' + RL[sel.risk] + '. ' + RT[sel.risk] + '<br>Starts ' + dt(S.day) + ', matures ' + dt(S.day + sel.days) + ' (' + sel.days + ' days, about ' + (sel.days / 30).toFixed(1) + ' months)<br>Your money is locked until maturity. The final value follows the share price and may be lower than you put in.</div><div class=tk><input id=aiAmt type=number min=' + P.min + ' value=' + P.min + ' oninput="aiPrev()"><button class=bg onclick="aiGo()">Confirm investment</button></div><div class=mu id=aiEst></div></div>' : '';
    const act = S.ai.list.filter(i => i.st == 'a'), done = S.ai.list.filter(i => i.st == 'd').slice().reverse();
    const actRows = act.map(i => { const a = get(i.k), v = val(i), pl = v - i.amt; return '<tr><td>' + (a ? a.n : i.k) + '<td>' + pn(i.pv) + '<td>' + A(i.amt) + '<td>' + A(v) + '<td class=' + sg(pl) + '>' + A(pl) + '<td>' + (i.mat - S.day) + ' days<td>' + dt(i.mat) + (ad ? '<td>' + RL[i.risk] + '<td>' + f(i.sh, 2) + '<td>' + dt(i.start) : '') + '</tr>'; }).join('');
    const doneRows = done.map(i => { const a = get(i.k), pl = i.end - i.amt; return '<tr><td>' + (a ? a.n : i.k) + '<td>' + A(i.amt) + '<td>' + A(i.end) + '<td class=' + sg(pl) + '>' + A(pl) + ' (' + pc(pl / i.amt) + ')<td>' + dt(i.endDay) + (ad ? '<td>' + pn(i.pv) + '<td>' + i.days + ' days' : '') + '</tr>'; }).join('');
    return '<div class=mt>' + M('Available cash', A(S.cash)) + M('Locked in investments', A(act.reduce((s, i) => s + val(i), 0))) + M('Active', act.length) + '</div><div class=gr>' + cards + '</div>' +
      '<div class=pn style="margin-top:10px"><div class=ph>' + P.n + '</div><div class=mu>' + P.d + ' Reputation measures credibility and capacity, not risk or returns.</div><div class=row style="margin:10px 0">' +
      ['low', 'med', 'high'].map(r => '<button class="' + (rk == r ? 'bg' : '') + '" onclick="U.rk=\'' + r + '\';U.aiSel=null;render(1)">' + RL[r] + ' risk</button>').join('') + '</div>' +
      (rows ? '<div class=tw><table><tr><th>Company<th>Price<th>Lock-in' + (ad ? '<th>Volatility<th>Stability<th>Sector' : '') + '<th></tr>' + rows + '</table></div>' : '<div class=em>No ' + RL[rk].toLowerCase() + '-risk opportunities right now. New ones are offered every 30 days.</div>') + '</div>' + review +
      '<div class=pn style="margin-top:10px"><div class=ph>Active investments</div>' + (actRows ? '<div class=tw><table><tr><th>Company<th>Provider<th>Invested<th>Value<th>Profit / loss<th>Remaining<th>Matures' + (ad ? '<th>Risk<th>Shares<th>Started' : '') + '</tr>' + actRows + '</table></div>' : '<div class=em>No active investments.</div>') + '</div>' +
      '<div class=pn style="margin-top:10px"><div class=ph>Completed investments</div>' + (doneRows ? '<div class=tw><table><tr><th>Company<th>Invested<th>Payout<th>Profit / loss<th>Completed' + (ad ? '<th>Provider<th>Duration' : '') + '</tr>' + doneRows + '</table></div>' : '<div class=em>Nothing completed yet.</div>') + '</div>';
  }
  window.invest = invest;
  NAV.splice(4, 0, ['invest', 'Invest']); PG.invest = invest;
})();
} catch (e) { console.warn('patch 08-assisted-investing.js failed', e); }

/* ===== 09-news-chat.js ===== */
try {
/* Financial news tab (filters, search, clickable stories) and the investor chat with rumours and engagement. */
(function () {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const NF = [['all', 'All'], ['BREAKING', 'Breaking'], ['CRYPTO', 'Crypto'], ['ECON', 'Economy'], ['IPO', 'IPOs'], ['M&A', 'Deals'], ['EARNINGS', 'Earnings'], ['GOV', 'Government'], ['FORECAST', 'Forecasts'], ['REGION', 'Regional'], ['mine', 'Mine']];
  const econ = ['MACRO', 'SECTOR', 'REPORT', 'MARKET'];
  const match = (x, f_) => f_ == 'all' || (f_ == 'ECON' ? econ.includes(x.g) : f_ == 'mine' ? (x.g == 'PLAYER' || (x.k && (S.pos[x.k] || S.watch.includes(x.k)))) : x.g == f_);
  window.nl = function () {
    const ad = S.mode == 'advanced', q = (U.nq || '').toLowerCase();
    const L = S.news.filter(x => match(x, U.nf || 'all') && (!q || x.t.toLowerCase().includes(q))).slice(0, 80);
    if (!L.length) return '<div class=em>No stories match.</div>';
    return L.map(x => {
      const a = x.k && get(x.k), mine = x.k && (S.pos[x.k] || S.watch.includes(x.k));
      const imp = a && a.h && a.h.length > 1 ? ' <span class="' + sg(chg(a)) + '">' + pc(chg(a)) + '</span>' : '';
      let ex = '';
      if (x.g == 'REGION') ex = ad ? 'Severity ' + (x.sev || '?') + ' of 3.' : 'Businesses in this area may be affected. Check where companies are based.';
      else if (ad && a) ex = a.n + ': ' + f(a.p, a.cr ? 4 : 2) + ' A' + (a.s ? ', ' + SEC[a.s][0] : '') + (a.loc != null && window.LOCS ? ', based in ' + LOCS[a.loc].c : '');
      if (ad && x.k) { const rel = S.news.filter(y => y.k == x.k && y !== x).slice(0, 2).map(y => esc(y.t)); if (rel.length) ex += (ex ? '<br>' : '') + 'Related: ' + rel.join(' | '); }
      return '<div class=nw style="' + (mine ? 'border-left:2px solid var(--au);padding-left:8px;' : '') + (x.k ? 'cursor:pointer' : '') + '" ' + (x.k ? 'onclick="sel(\'' + x.k + '\')"' : '') + '><b>' + x.g + '</b>' + esc(x.t) + imp + ' <span class=mu>' + dt(x.d) + '</span>' + (ex ? '<div class=mu>' + ex + '</div>' : '') + '</div>';
    }).join('');
  };
  hook('newsP', () => function () {
    return '<div class=pn><div class=ph>Financial news<input id=nq placeholder="Search news" value="' + esc(U.nq || '') + '" oninput="U.nq=this.value;document.getElementById(\'nlist\').innerHTML=nl()"></div><div class=row style="margin-bottom:8px">' +
      NF.map(x => '<button class="' + ((U.nf || 'all') == x[0] ? 'bg' : '') + '" onclick="U.nf=\'' + x[0] + '\';render(1)">' + x[1] + '</button>').join('') + '</div><div id=nlist>' + nl() + '</div></div>';
  });

  /* ---- Chat ---- */
  const TYPES = ['Bull', 'Bear', 'Analyst', 'Gambler', 'Insider', 'New investor', 'Veteran', 'Meme investor'];
  const AD = ['Quiet', 'Lucky', 'Rapid', 'Iron', 'Velvet', 'Crimson', 'Lunar', 'Steady', 'Mad', 'Silver'], NO = ['Trader', 'Whale', 'Fox', 'Hamster', 'Oracle', 'Bear', 'Bull', 'Ape', 'Owl', 'Shark'];
  const CH = [['general', 'General'], ['stocks', 'Stocks'], ['crypto', 'Crypto'], ['rumours', 'Rumours'], ['player', 'Player companies']];
  const K = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n);
  const likes = () => { const r = R(); return r < .001 ? ri(4e6, 9e6) : r < .011 ? ri(1e6, 3.4e6) : r < .12 ? ri(2e5, 5e5) : ri(1e5, 2e5); };
  function ini() {
    if (!S || S.chat) return;
    S.chat = { users: [], msgs: [], rum: [], n: 0, liked: {}, me: 'Investor_' + ri(100, 999) };
    for (let i = 0; i < 28; i++) S.chat.users.push({ id: 'u' + i, n: pick(AD) + pick(NO) + ri(1, 99), t: TYPES[i % TYPES.length], c: 'hsl(' + ri(0, 360) + ',35%,45%)' });
  }
  function push(u, ch, t, k, pcid) {
    const C = S.chat, L = likes(), m = { id: ++C.n, u: u.id, ch, d: S.day, t, k, pc: pcid, l: L, r: L >= 1e6 ? ri(8e3, 60e3) : ri(40, 900) };
    C.msgs.unshift(m); if (C.msgs.length > 250) C.msgs.pop(); return m;
  }
  function say(u, a) {
    const w = a.h.length > 7 ? a.p / a.h[a.h.length - 8] - 1 : 0, t = a.id, up = w >= 0, p = (Math.abs(w) * 100).toFixed(1) + '%';
    const T = {
      'Bull': [t + ' is ' + p + ' higher this week and I am still adding. Trend is my friend.', t + ' down ' + p + '? That is a discount. Buying more.'],
      'Bear': [t + ' up ' + p + ' on nothing. This ends badly.', 'Told you. ' + t + ' down ' + p + ' and there is more downside.'],
      'Analyst': [t + ' at ' + f(a.p, a.cr ? 4 : 2) + ' A, ' + p + ' on the week. ' + (a.fv && a.fv > a.p ? 'Fundamentals point to upside.' : 'Valuation looks stretched.'), t + ' slipped ' + p + '. Watching support levels before I act.'],
      'Gambler': ['All in on ' + t + '. Either a yacht or noodles.', t + ' dropped ' + p + '. Doubling down, obviously.'],
      'Insider': ['Keep an eye on ' + t + '. That is all I will say.', 'Not touching ' + t + ' until it settles.'],
      'New investor': ['Just bought my first ' + t + '. Is ' + p + ' up in a week normal?', 'My ' + t + ' is down ' + p + '. Should I be worried?'],
      'Veteran': ['Seen ' + t + ' do this before. Patience beats panic.', t + ' down ' + p + '. Seen worse. Stay disciplined.'],
      'Meme investor': [t + ' to the moon. Not financial advice, obviously.', t + ' dipping ' + p + '. Diamond hands only.']
    };
    return T[u.t][up ? 0 : 1];
  }
  function rumour(u) {
    const C = S.chat, coin = R() < .25, a = coin ? pick(S.cr) : pick(S.st.filter(s => s.on)), dir = R() < .5 ? 1 : -1;
    if (!a) return;
    const pre = pick(['Hearing', 'Word is', 'Source says', 'Quiet whispers that']), post = pick(['Not financial advice.', 'Take it or leave it.', 'You heard it here.']);
    const body = coin ? (dir > 0 ? 'has a big exchange listing coming' : 'devs are quietly selling') : (dir > 0 ? pick(['is about to land a huge contract', 'will beat earnings by a mile', 'is lining up a buyout offer']) : pick(['will warn on profits', 'has an accounting problem brewing', 'is about to lose a major client']));
    const m = push(u, 'rumours', pre + ' ' + a.id + ' ' + body + '. ' + post, a.k);
    const vir = m.l >= 1e6, r = R(), tr = vir ? (r < .7 ? 'T' : r < .9 ? 'P' : 'F') : (r < .35 ? 'T' : r < .55 ? 'P' : 'F');
    C.rum.push({ id: m.id, k: a.k, dir, tr, due: S.day + ri(2, 10), done: 0 });
    J(a, dir * .004 * (vir ? 4 : 1));
  }
  function resolve() {
    S.chat.rum.forEach(r => {
      if (r.done || S.day < r.due) return;
      r.done = 1; const a = get(r.k); if (!a || !a.on) return;
      const u = pick(S.chat.users);
      if (r.tr == 'T') { J(a, r.dir * rn(.08, .2)); news(a.n + (a.cr ? (r.dir > 0 ? ' announces an exchange listing' : ' sees heavy developer selling') : (r.dir > 0 ? ' announces a major contract' : ' issues a profit warning')), a.cr ? 'CRYPTO' : 'BREAKING', a.k); push(u, 'rumours', 'Confirmed: the ' + a.id + ' rumour was right.', a.k); }
      else if (r.tr == 'P') { J(a, r.dir * rn(.02, .06)); push(u, 'rumours', 'Partly true on ' + a.id + ', smaller than people said.', a.k); }
      else push(u, 'rumours', 'The ' + a.id + ' rumour was false. Nothing came of it.', a.k);
    });
  }
  function gen() {
    const C = S.chat, r = R(), hasPc = S.pc && S.pc.some(c => !c.dead);
    const chn = r < .25 ? 'general' : r < .6 ? 'stocks' : r < .8 ? 'crypto' : r < .95 ? 'rumours' : (hasPc ? 'player' : 'stocks'), u = pick(C.users);
    if (chn == 'rumours') return rumour(u);
    if (chn == 'general') { const c = S.ix.comp, w = c[c.length - 1] / c[Math.max(0, c.length - 8)] - 1; return push(u, 'general', 'Composite is ' + (w >= 0 ? 'up ' : 'down ') + (Math.abs(w) * 100).toFixed(1) + '% over the week. Conditions: ' + REG[S.reg][2].toLowerCase() + '.'); }
    if (chn == 'crypto') { const a = pick(S.cr); return push(u, 'crypto', say(u, a), a.k); }
    if (chn == 'player') { const c = pick(S.pc.filter(x => !x.dead)); return push(u, 'player', c.name + ' (' + c.tk + ') ' + (c.rev > c.exp ? 'looks profitable. Keen to see an IPO.' : 'is burning cash. Watching closely.'), c.pub ? c.tk : null, c.id); }
    const rec = S.news.slice(0, 12).filter(x => x.k && !x.k.startsWith('c:') && get(x.k) && get(x.k).on), a = rec.length && R() < .5 ? get(pick(rec).k) : pick(S.st.filter(s => s.on));
    push(u, 'stocks', say(u, a), a.k);
  }
  hook('step', o => function () { ini(); o(); ini(); if (!S.live) return; let n = Math.max(0, ri(0, 2) + (R() < .3 ? 1 : 0) + (S.news.filter(x => x.d >= S.day - 1).length > 3 ? 1 : 0) - (S.day % 7 >= 5 ? 1 : 0)); while (n-- > 0) gen(); resolve(); });
  hook('load', o => function () { const r = o.apply(this, arguments); if (r) ini(); return r; });
  hook('newGame', o => function () { o.apply(this, arguments); S.chat = null; ini(); });
  window.openPc = () => { U.p = 'assets'; U.at = 'f'; render(1); };
  window.chatLike = id => { S.chat.liked[id] = !S.chat.liked[id]; render(1); };
  window.chatPost = () => {
    const i = document.getElementById('cpost'), t = (i.value || '').trim().slice(0, 200); if (!t) return;
    const C = S.chat; C.msgs.unshift({ id: ++C.n, u: 'me', ch: U.cc || 'general', d: S.day, t, l: 0, r: 0 }); i.value = ''; save(); render(1);
  };
  const user = id => id == 'me' ? { n: S.chat.me, t: 'You', c: '#5b8def' } : S.chat.users.find(u => u.id == id) || { n: 'user', t: '', c: '#555' };
  function mh(m) {
    const ad = S.mode == 'advanced', u = user(m.u), a = m.k && get(m.k);
    let t = esc(m.t); if (a) t = t.replace(new RegExp('\\b' + a.id + '\\b', 'g'), '<a class=au style="cursor:pointer" onclick="sel(\'' + m.k + '\')">' + a.id + '</a>');
    if (m.pc && !a) t += ' <a class=au style="cursor:pointer" onclick="openPc()">View company</a>';
    return '<div class=nw><span style="display:inline-block;width:18px;height:18px;border-radius:50%;background:' + u.c + ';vertical-align:middle;margin-right:6px"></span><b style="color:var(--t)">' + esc(u.n) + '</b> ' + (ad ? '<span class=mu>' + u.t + ' | </span>' : '') + '<span class=mu>' + dt(m.d) + '</span><div>' + t + '</div><div class=mu><a style="cursor:pointer" onclick="chatLike(' + m.id + ')">' + (S.chat.liked[m.id] ? 'Liked' : 'Like') + '</a> ' + K(m.l + (S.chat.liked[m.id] ? 1 : 0)) + ' likes' + (ad ? ' | ' + K(m.r) + ' replies' + (a ? ' | ' + a.id + ' ' + f(a.p, a.cr ? 4 : 2) + ' A' : '') : '') + (a ? ' | <a style="cursor:pointer" onclick="wt(\'' + m.k + '\')">' + (S.watch.includes(m.k) ? 'Following' : 'Follow') + '</a>' : '') + '</div></div>';
  }
  window.chatList = () => {
    const ch = U.cc || 'general', q = (U.cq || '').toLowerCase(), all = S.chat.msgs.filter(m => m.ch == ch);
    const top = all.slice(0, 80).sort((a, b) => b.l - a.l).slice(0, 3), L = all.filter(m => !q || m.t.toLowerCase().includes(q)).slice(0, 40);
    return (top.length ? '<div class=ph style="margin-top:6px">Trending</div>' + top.map(mh).join('') : '') + '<div class=ph style="margin-top:10px">Latest</div>' + (L.length ? L.map(mh).join('') : '<div class=em>No messages yet. Advance time to see the discussion build.</div>');
  };
  function chatPage() {
    ini();
    return '<div class=pn><div class=ph>Investor chat<input id=cq placeholder="Search messages" value="' + esc(U.cq || '') + '" oninput="U.cq=this.value;document.getElementById(\'clist\').innerHTML=chatList()"></div><div class=row style="margin-bottom:8px">' +
      CH.map(c => '<button class="' + ((U.cc || 'general') == c[0] ? 'bg' : '') + '" onclick="U.cc=\'' + c[0] + '\';render(1)">' + c[1] + '</button>').join('') + '</div>' +
      '<div class=tk><input id=cpost maxlength=200 placeholder="Post as ' + esc(S.chat.me) + '" style="flex:1;min-width:160px"><button onclick="chatPost()">Post</button></div><div id=clist>' + chatList() + '</div></div>';
  }
  NAV.splice(NAV.findIndex(x => x[0] == 'news') + 1, 0, ['chat', 'Chat']); PG.chat = chatPage;
  if (S) ini();
})();
} catch (e) { console.warn('patch 09-news-chat.js failed', e); }

/* ===== 10-player-companies.js ===== */
try {
/* Found your own company: licence, independent company finances, management, private company then IPO. */
(function () {
  const LIC = 'FOUND YOUR OWN COMPANY', ROLES = ['CEO', 'CFO', 'CTO', 'Marketing Director', 'Operations Director'];
  addAsset('X', LIC, 250000, 0, 0, 0);
  const ini = () => { if (S && !S.pc) S.pc = []; };
  const pcs = () => S.pc || [];
  const find = id => pcs().find(c => c.id == id);
  hook('nw', o => function () { return o() + pcs().reduce((s, c) => s + (!c.dead && !c.pub ? c.stake * c.val : 0), 0); });
  function bust(c, s) {
    c.dead = 1;
    if (s) { s.on = 0; s.bk = 1; s.p = 0; delist(s, 0, 'WRITE-OFF'); }
    news(c.name + ' (your company) files for bankruptcy', 'PLAYER', s ? c.tk : null);
  }
  function tick(c) {
    const bm = S.reg == 'recession' ? .5 : S.reg == 'bull' ? 1.1 : 1, mg = 1 + .06 * c.roles.length;
    const rv = c.emp * c.rpe * bm * mg * (1 + .05 * gauss()), ex = c.emp * c.epe + c.roles.length * 25000;
    c.rev = c.rev * .95 + rv * .05; c.exp = c.exp * .95 + ex * .05;
    c.treasury += (rv - ex) / 365;
    c.val = Math.max(0, c.treasury - c.debt + 5 * Math.max(0, c.rev - c.exp) + 1.5 * c.rev);
    c.hl = cl(c.treasury / Math.max(1, c.exp / 12) / 12, 0, 1);
    c.neg = c.treasury < 0 ? (c.neg || 0) + 1 : 0;
    c.hist.push(Math.round(c.val)); if (c.hist.length > 800) c.hist.shift();
    const s = c.pub && S.st.find(x => x.pc == c.id);
    if (s) { s.rev = c.rev; s.mar = c.rev ? (c.rev - c.exp) / c.rev : 0; s.debt = c.debt; s.fv = Math.max(.01, c.val / s.sh); }
    if (c.neg > 45) bust(c, s);
  }
  hook('step', o => function () { ini(); o(); ini(); pcs().forEach(c => { if (!c.dead) tick(c); }); });
  hook('load', o => function () { const r = o.apply(this, arguments); if (r) ini(); return r; });
  hook('newGame', o => function () { o.apply(this, arguments); S.pc = []; });
  const led = (c, t, a) => { c.led.unshift({ d: S.day, t, a }); log('COMPANY ' + t.toUpperCase(), c.name, 1, a, a); };
  const done = () => { save(); render(1); };
  const val = id => +document.getElementById(id).value || 0;

  window.pcNew = () => {
    const name = document.getElementById('pn').value.trim(), tk = document.getElementById('pt').value.trim().toUpperCase(), fund = val('pf');
    if (name.length < 3) return msg('Enter a company name of at least 3 letters', 1);
    if (!/^[A-Z0-9]{2,5}$/.test(tk)) return msg('Ticker must be 2 to 5 letters or digits', 1);
    if (S.st.some(s => s.id == tk) || pcs().some(c => c.tk == tk)) return msg('That ticker is already taken', 1);
    if (pcs().filter(c => !c.dead).length >= 5) return msg('You can run at most 5 companies', 1);
    if (fund < 1000 || fund > S.cash) return msg('Initial funding must be at least 1,000 A and no more than your cash', 1);
    const strat = document.getElementById('pst').value, emp = Math.max(2, Math.round(fund / 20000)), rpe = 42000 * ({ Growth: .95, Balanced: 1, Profit: 1.05 }[strat]), epe = 34000 + (strat == 'Growth' ? 5000 : 0);
    const c = { id: 'P' + (++S.nextUid), name, tk, sec: document.getElementById('ps').value, desc: document.getElementById('pd').value.trim() || 'A new venture.', strat, loc: +document.getElementById('pl').value, treasury: fund, emp, rpe, epe, roles: [], debt: 0, stake: 1, pub: 0, dead: 0, rev: emp * rpe, exp: emp * epe, val: 0, hl: 1, led: [], hist: [], born: S.day };
    c.val = fund + 1.5 * c.rev; S.cash -= fund; S.pc.push(c); led(c, 'funding', fund);
    news('You found ' + name + ' (' + tk + ') with ' + A(fund) + ' of funding', 'PLAYER'); chk(); done();
  };
  window.pcFund = id => { const c = find(id), a = val('pa' + id); if (!c || a <= 0 || a > S.cash) return msg('Enter an amount up to your cash', 1); S.cash -= a; c.treasury += a; led(c, 'injection', a); done(); };
  window.pcWith = id => { const c = find(id), a = val('pa' + id); if (!c || a <= 0) return msg('Enter an amount', 1); if (c.treasury - a < c.exp / 4) return msg('The company must keep three months of expenses in its treasury', 1); c.treasury -= a; S.cash += a; led(c, 'withdrawal', -a); done(); };
  window.pcHire = id => {
    const c = find(id), r = document.getElementById('pr' + id).value, cost = Math.max(5000, c.val * .05);
    if (c.roles.includes(r)) return msg(r + ' is already hired', 1);
    if (c.treasury < cost) return msg('The company cannot afford this hire', 1);
    c.treasury -= cost; c.roles.push(r); log('COMPANY HIRE', c.name + ': ' + r, 1, cost, cost); done();
  };
  window.pcExpand = id => { const c = find(id), cost = c.emp * 10000; if (c.treasury - cost < c.exp / 12) return msg('The company cannot afford to expand yet', 1); c.treasury -= cost; c.emp = Math.ceil(c.emp * 1.5); log('COMPANY EXPANSION', c.name, 1, cost, cost); done(); };
  window.pcIpo = id => {
    const c = find(id), pct = +document.getElementById('pi' + id).value / 100;
    if (c.pub || c.dead) return; if (c.val < 250000) return msg('The company needs a value of at least 250,000 A to list', 1);
    const sh = Math.round(c.val / 10), s = mk(c.name, c.tk, c.sec), proceeds = pct * c.val * .97;
    Object.assign(s, { p: 10, p0: 10, h: [10], sh, rev: c.rev, mar: (c.rev - c.exp) / c.rev, debt: c.debt, stab: .5, gr: .1, fv: 10, pc: c.id, ceo: 'You', uid: 'P' + c.id, yr: 2030 + Math.floor(S.day / 365), loc: c.loc, vol: sh * .004, div: 0, fraud: 0 });
    S.st.push(s); c.pub = 1; c.stake = 1 - pct; S.pos[c.tk] = { q: Math.round(sh * (1 - pct)), a: 10 }; S.cash += proceeds;
    log('IPO PROCEEDS', c.name, sh * pct, 10, proceeds); news(c.name + ' (' + c.tk + ') lists on the exchange, with ' + Math.round(pct * 100) + '% of shares offered to the public', 'IPO', c.tk); chk(); done();
  };
  const tabs = t => ['s', 'Shop', 'b', 'My businesses', 'f', 'Found a company'].reduce((h, x, i, a) => i % 2 ? h : h + '<button class="' + (t == x ? 'bg' : '') + '" onclick="U.at=\'' + x + '\';render(1)">' + a[i + 1] + '</button>', '');
  function card(c) {
    const ad = S.mode == 'advanced', pr = c.rev - c.exp, p = c.pub && get(c.tk), own = c.pub ? (S.pos[c.tk] && p ? S.pos[c.tk].q / p.sh : 0) : c.stake, mine = c.pub ? (S.pos[c.tk] && p ? S.pos[c.tk].q * p.p : 0) : c.stake * c.val;
    let h = '<div class=pn style="margin-bottom:10px"><div class=ph><span class=au>' + c.name + ' (' + c.tk + ')</span><span class=mu>' + (c.dead ? (c.merged ? 'Merged' : 'Bankrupt') : c.pub ? 'Public' : 'Private') + '</span></div><div class=mt>' + M('Company value', A(c.val)) + M('Your stake', A(mine)) + M('Profit / yr', A(pr), pr) + M('Treasury', A(c.treasury), c.treasury) + '</div>';
    h += ad ? '<div class=mt>' + M('Revenue / yr', A(c.rev)) + M('Expenses / yr', A(c.exp)) + M('Employees', c.emp) + M('Financial health', Math.round(c.hl * 100) + '%') + M('Debt', A(c.debt)) + M('Ownership', (own * 100).toFixed(1) + '%') + '</div><div class=mu>' + SEC[c.sec][0] + ' | ' + LOCS[c.loc].c + ', ' + LOCS[c.loc].k + ' | Strategy: ' + c.strat + ' | Management: ' + (c.roles.join(', ') || 'none hired') + '</div>' : '<div class=mu>' + esc(c.desc) + '</div>';
    if (!c.dead) {
      h += '<div class=tk><input id=pa' + c.id + ' type=number min=0 placeholder="Amount"><button onclick="pcFund(\'' + c.id + '\')">Add money</button><button onclick="pcWith(\'' + c.id + '\')">Take money out</button></div>' +
        '<div class=tk><select id=pr' + c.id + '>' + ROLES.map(r => '<option>' + r).join('') + '</select><button onclick="pcHire(\'' + c.id + '\')">Hire</button><button onclick="pcExpand(\'' + c.id + '\')">Expand (' + A(c.emp * 10000) + ')</button></div>';
      if (!c.pub) h += '<div class=tk><select id=pi' + c.id + '><option>10<option>20<option selected>30<option>40<option>49</select><span class=mu>% offered</span><button class=bg onclick="pcIpo(\'' + c.id + '\')">Launch IPO</button></div><div class=mu>An IPO needs a company value of 250,000 A. Proceeds come to you after a 3% fee and you keep the rest as shares.</div>';
    }
    if (ad && c.led.length) h += '<div class=ph style="margin-top:10px">Transfers</div>' + c.led.slice(0, 8).map(l => '<div class=mu>' + dt(l.d) + ' ' + l.t + ' ' + A(l.a) + '</div>').join('');
    return h + '</div>';
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function founder() {
    ini();
    if (!has(LIC)) return '<div class=pn><div class=ph>Found your own company</div><div class=mu>You need the licence first. It permanently unlocks company founding. Funding for each company is a separate cost.</div><div class=tk><button class=bg onclick="U.cat=\'X\';U.q=\'FOUND\';U.at=\'s\';render(1)">Go to the licence in the shop</button></div></div>';
    return S.pc.map(card).join('') + '<div class=pn><div class=ph>New company</div><div class=tk><input id=pn placeholder="Company name"><input id=pt placeholder="Ticker" maxlength=5></div><div class=tk><select id=ps>' + Object.keys(SEC).map(k => '<option value=' + k + '>' + SEC[k][0]).join('') + '</select><select id=pst><option>Balanced<option>Growth<option>Profit</select><select id=pl>' + LOCS.map((l, i) => '<option value=' + i + '>' + l.c + ', ' + l.k).join('') + '</select></div><div class=tk><input id=pd placeholder="Description" style="flex:1;min-width:180px"><input id=pf type=number min=1000 placeholder="Funding (A)"><button class=bg onclick="pcNew()">Found company</button></div><div class=mu>Company money is separate from your own cash. Revenue and expenses belong to the company.</div></div>';
  }
  hook('assets', o => function () {
    const t = U.at || 's';
    if (t == 'f') return '<div class=row style="margin-bottom:10px">' + tabs('f') + '</div>' + founder();
    return o().replace('</div>', '<button onclick="U.at=\'f\';render(1)">Found a company</button></div>');
  });
  ACH.push(['First company founded', () => S.pc && S.pc.length > 0], ['First successful IPO', () => S.pc && S.pc.some(c => c.pub)]);
  if (S) ini();
})();
} catch (e) { console.warn('patch 10-player-companies.js failed', e); }

/* ===== 11-investing-extras.js ===== */
try {
/* Dividend policies, price alerts, investment statistics, loans, extra island and space purchases, achievements. */
(function () {
  addAsset('P', 'Island harbour development', 3e7, 2, 2, 4); addAsset('P', 'Island resort complex', 2e8, 9, 3, 4); addAsset('P', 'Island airstrip and logistics hub', 6e8, 7, 2, 4);
  addAsset('X', 'Satellite constellation', 8e11, 6, 3, 2); addAsset('X', 'Reusable rocket fleet', 5e12, 5, 4, 2); addAsset('X', 'Orbital shipyard', 2e14, 4, 4, 2);
  addAsset('X', 'Asteroid mining expedition', 9e15, 12, 5, 0); addAsset('X', 'Mars colony programme', 3e17, 3, 4, 2); addAsset('X', 'Interstellar probe programme', 2e19, 2, 3, 0);
  ACH.push(['First stock purchase', () => S.tx.some(t => t.t == 'BUY')], ['First profitable investment', () => S.ai && S.ai.list.some(i => i.st == 'd' && i.end > i.amt)], ['Develop a private island', () => has('Island resort complex')], ['Launch a satellite constellation', () => has('Satellite constellation')]);
  const ini = () => { if (S) { S.alerts = S.alerts || []; S.loan = S.loan || 0; } };
  hook('step', o => function () {
    ini();
    const pay = (S.day + 1) % 30 == 0;
    S.st.forEach(s => {
      if (s.dp === undefined) s.dp = s.div > 0 ? (R() < .6 ? 'regular' : 'occasional') : 'none';
      s._d = s.div;
      if (pay) { const ok = s.mar > 0 && s.stab > .25; if (s.dp == 'regular' && ok) { } else if (s.dp == 'occasional' && ok && (S.day + 1) % 360 == 0) s.div = s._d * 12; else s.div = 0; }
    });
    o();
    S.st.forEach(s => { s.div = s._d; delete s._d; });
    ini();
    if (S.loan > 0) S.cash -= S.loan * .08 / 365;
    S.alerts.forEach(x => {
      if (x.done) return; const a = get(x.k);
      if (a && ((x.d == 'above' && a.p >= x.p) || (x.d == 'below' && a.p <= x.p))) { x.done = 1; msg('Alert: ' + a.id + ' is ' + x.d + ' ' + f(x.p, 4) + ' A (now ' + f(a.p, 4) + ')'); news('Price alert: ' + a.id + ' crossed ' + f(x.p, 4) + ' A', 'ALERT', a.k); }
    });
  });
  hook('nw', o => function () { return o() - (S.loan || 0); });
  hook('load', o => function () { const r = o.apply(this, arguments); if (r) ini(); return r; });
  hook('newGame', o => function () { o.apply(this, arguments); S.alerts = []; S.loan = 0; });
  /* Keep saves small: trim the price history of delisted companies. */
  hook('save', o => function () { if (S) S.st.forEach(s => { if (!s.on && s.h.length > 200) s.h = s.h.slice(-200); }); return o.apply(this, arguments); });
  window.alAdd = k => {
    const p = +document.getElementById('al_p').value, d = document.getElementById('al_d').value;
    if (!(p > 0)) return msg('Enter a price for the alert', 1);
    S.alerts.push({ k, d, p, done: 0 }); save(); render(1);
  };
  window.alDel = i => { S.alerts.splice(i, 1); save(); render(1); };
  hook('tk', o => function (k) {
    const L = S.alerts.map((x, i) => [x, i]).filter(y => y[0].k == k && !y[0].done);
    return o(k) + '<div class=tk><select id=al_d><option value=above>Alert when above<option value=below>Alert when below</select><input id=al_p type=number placeholder="Price"><button onclick="alAdd(\'' + k + '\')">Add alert</button></div>' +
      L.map(y => '<div class=mu>' + y[0].d + ' ' + f(y[0].p, 4) + ' A <a style="cursor:pointer" onclick="alDel(' + y[1] + ')">remove</a></div>').join('');
  });
  window.loanBorrow = () => {
    const a = +document.getElementById('lnA').value || 0, lim = Math.max(0, nw() * .5 - S.loan);
    if (a <= 0 || a > lim) return msg('You can borrow up to ' + A(lim) + ' (half of net worth)', 1);
    S.loan += a; S.cash += a; log('LOAN', 'Bank loan at 8% a year', 1, a, a); save(); render(1);
  };
  window.loanRepay = () => {
    const a = Math.min(+document.getElementById('lnA').value || 0, S.loan);
    if (a <= 0 || a > S.cash) return msg('Enter an amount up to your cash and your loan', 1);
    S.loan -= a; S.cash -= a; log('LOAN REPAYMENT', 'Bank loan', 1, a, a); save(); render(1);
  };
  hook('port', o => function () {
    const ad = S.mode == 'advanced', buys = S.tx.filter(t => t.t == 'BUY' || t.t == 'SHORT'), inv = buys.reduce((s, t) => s + t.amt, 0), div = S.tx.filter(t => t.t == 'DIVIDEND').reduce((s, t) => s + t.amt, 0);
    let un = 0, best = null, worst = null;
    for (const k in S.pos) { const a = get(k), P = S.pos[k]; if (!a) continue; un += P.q * (a.p - P.a); const r = (a.p / P.a - 1) * (P.q < 0 ? -1 : 1); if (!best || r > best[1]) best = [a.n, r]; if (!worst || r < worst[1]) worst = [a.n, r]; }
    const fees = S.tx.reduce((s, t) => s + (t.fee || 0), 0);
    return o() + '<div class=pn style="margin-top:10px"><div class=ph>Investment statistics</div><div class=mt>' + M('Total invested', A(inv)) + M('Realised profit', A(S.real), S.real) + M('Unrealised profit', A(un), un) + M('Dividend income', A(div)) + M('Best holding', best ? best[0] + ' ' + pc(best[1]) : 'none') + M('Worst holding', worst ? worst[0] + ' ' + pc(worst[1]) : 'none') + (ad ? M('Trades', buys.length + S.tx.filter(t => t.t == 'SELL' || t.t == 'COVER').length) + M('Fees paid', A(fees)) : '') + '</div></div>' +
      '<div class=pn style="margin-top:10px"><div class=ph>Bank loan (8% a year)</div><div class=mt>' + M('Loan balance', A(S.loan), S.loan ? -1 : 0) + M('Interest / yr', A(S.loan * .08)) + '</div><div class=tk><input id=lnA type=number min=0 placeholder="Amount"><button onclick="loanBorrow()">Borrow</button><button onclick="loanRepay()">Repay</button></div><div class=mu>You can borrow up to half of your net worth. Interest is charged daily from your cash.</div></div>';
  });
  if (S) ini();
})();
} catch (e) { console.warn('patch 11-investing-extras.js failed', e); }

/* ===== 12-interface.js ===== */
try {
/* Interface: styling pass, breadcrumbs and Back, price-change highlights, customisable dashboard panels,
   notifications, custom watchlists, and Simple/Advanced handling for the older pages. */
(function () {
  const st = document.createElement('style');
  st.textContent = 'button{min-height:30px;transition:background .15s,border-color .15s}button:active{transform:translateY(1px)}button:disabled{opacity:.45;cursor:not-allowed}.pn{border-radius:6px}.ph{padding-bottom:6px;border-bottom:1px solid var(--b)}' +
    '#bc{padding:6px 12px 0;color:var(--m);font-size:12px;max-width:1400px;margin:auto;display:flex;gap:8px;align-items:center}#bc button{min-height:24px;padding:1px 8px}' +
    '@media (hover:none) and (pointer:coarse){button,select{min-height:40px}nav button{padding:10px 12px}}' +
    '.fu{animation:fu .8s}.fd{animation:fd .8s}@keyframes fu{from{background:rgba(31,182,122,.35)}to{background:transparent}}@keyframes fd{from{background:rgba(224,82,77,.35)}to{background:transparent}}' +
    '@media (prefers-reduced-motion:reduce){.fu,.fd{animation:none}}';
  document.head.appendChild(st);
  const pg = document.getElementById('pg');
  if (pg && pg.parentNode) { const b = document.createElement('div'); b.id = 'bc'; pg.parentNode.insertBefore(b, pg); }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const K = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n);
  const ini = () => { if (S) { S.dash = S.dash || { order: ['gl', 'tr', 'bz', 'al'], hide: {} }; S.notes = S.notes || []; S.wls = S.wls || []; } };

  /* History, Back and breadcrumbs */
  U.hist = U.hist || [];
  const snap = () => ({ p: U.p, at: U.at, mt: U.mt, sel: U.sel, pv: U.pv });
  function push() { const s = snap(), l = U.hist[U.hist.length - 1]; if (!l || JSON.stringify(l) != JSON.stringify(s)) { U.hist.push(s); if (U.hist.length > 20) U.hist.shift(); } }
  hook('go', o => function (p) { push(); return o(p); });
  hook('sel', o => function (k) { push(); return o(k); });
  window.back = () => { const s = U.hist.pop(); if (!s) return; Object.assign(U, s); render(1); scrollTo(0, 0); };
  function crumbs() {
    const el = document.getElementById('bc'); if (!el || !S) return;
    const parts = [(NAV.find(x => x[0] == U.p) || [0, 'Home'])[1]];
    if (U.p == 'markets') { parts.push(U.mt == 'c' ? 'Crypto' : 'Stocks'); const a = U.sel && get(U.sel); if (a && !!a.cr == (U.mt == 'c')) parts.push(a.n); }
    if (U.p == 'assets') parts.push({ s: 'Shop', b: 'My businesses', f: 'Found a company' }[U.at || 's']);
    el.innerHTML = (U.hist.length ? '<button onclick="back()">Back</button>' : '') + parts.join(' &rsaquo; ');
  }
  let lastKey = null;
  hook('render', o => function (force) {
    const p = document.getElementById('pg'), key = [U.p, U.sel, U.at, U.mt, U.pv, U.rk, U.cc, U.nf].join('|');
    const before = lastKey === key && p ? [...p.querySelectorAll('td')].map(t => t.textContent) : null;
    const r = o(force); lastKey = key; crumbs();
    if (before) {
      const after = [...p.querySelectorAll('td')];
      if (after.length == before.length) after.forEach((t, i) => {
        if (t.textContent !== before[i]) { const a = parseFloat(before[i].replace(/[^0-9.-]/g, '')), b = parseFloat(t.textContent.replace(/[^0-9.-]/g, '')); if (isFinite(a) && isFinite(b) && a !== b) t.classList.add(b > a ? 'fu' : 'fd'); }
      });
    }
    return r;
  });

  /* Notifications */
  hook('msg', o => function (t, bad) { if (S) { S.notes = S.notes || []; S.notes.unshift({ d: S.day, t, bad: !!bad }); if (S.notes.length > 60) S.notes.pop(); } return o(t, bad); });
  window.noteClear = () => { S.notes = []; render(1); };

  /* Dashboard panels */
  const rowSt = (x, ad) => '<tr class=c onclick="sel(\'' + x[0].k + '\')"><td>' + x[0].n + (ad ? ' <span class=mu>' + x[0].id + '</span>' : '') + '<td>' + f(x[0].p) + '<td class=' + sg(x[1]) + '>' + pc(x[1]) + '</tr>';
  const PN = {
    gl: ['Biggest movers today', () => { const ad = S.mode == 'advanced', n = ad ? 8 : 4, L = S.st.filter(s => s.on && s.h.length > 1).map(s => [s, chg(s)]).sort((a, b) => b[1] - a[1]); return '<div class=tw><table><tr><th>Gainers<th>Price<th>Day</tr>' + L.slice(0, n).map(x => rowSt(x, ad)).join('') + '<tr><th>Losers<th><th></tr>' + L.slice(-n).reverse().map(x => rowSt(x, ad)).join('') + '</table></div>'; }],
    tr: ['Trending discussion', () => { const L = S.chat ? S.chat.msgs.slice(0, 80).sort((a, b) => b.l - a.l).slice(0, 3) : []; return L.length ? L.map(m => '<div class=nw>' + esc(m.t).slice(0, 140) + '<div class=mu>' + K(m.l) + ' likes</div></div>').join('') : '<div class=em>No discussion yet.</div>'; }],
    bz: ['Your businesses', () => { const B = S.own.filter(o => o.biz); return B.length ? '<div class=tw><table><tr><th>Business<th>Profit / yr<th>Value</tr>' + B.slice(0, 8).map(o => { const e = eff(o), p = e.i - e.m; return '<tr><td>' + o.n + '<td class=' + sg(p) + '>' + A(p) + '<td>' + A(o.v) + '</tr>'; }).join('') + '</table></div>' : '<div class=em>No businesses yet. See Assets.</div>'; }],
    al: ['Alerts and notifications', () => { const al = (S.alerts || []).map((a, i) => [a, i]).filter(y => !y[0].done); return (al.length ? al.map(y => '<div class=mu>' + y[0].k + ' ' + y[0].d + ' ' + f(y[0].p, 4) + ' A <a style="cursor:pointer" onclick="alDel(' + y[1] + ')">remove</a></div>').join('') : '<div class=mu>No active price alerts.</div>') + (S.notes.length ? '<div class=ph style="margin-top:8px">Recent<button onclick="noteClear()">Clear</button></div>' + S.notes.slice(0, 6).map(n => '<div class="mu ' + (n.bad ? 'r' : '') + '">' + dt(n.d) + ' ' + esc(n.t) + '</div>').join('') : ''); }]
  };
  window.dz = (id, d) => { const o = S.dash.order, i = o.indexOf(id), j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; save(); render(1); };
  window.dh = id => { S.dash.hide[id] = !S.dash.hide[id]; save(); render(1); };
  hook('dash', o => function () {
    ini();
    const tick = '<div class=pn style="margin-bottom:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + S.news.slice(0, 3).map(x => '<b class=au>' + x.g + '</b> ' + esc(x.t)).join(' &nbsp;|&nbsp; ') + '</div>';
    const panels = S.dash.order.map(id => {
      const p = PN[id], hd = S.dash.hide[id]; if (!p || (hd && !U.cz)) return '';
      const ctl = U.cz ? '<span><button onclick="dz(\'' + id + '\',-1)">Up</button><button onclick="dz(\'' + id + '\',1)">Down</button><button onclick="dh(\'' + id + '\')">' + (hd ? 'Show' : 'Hide') + '</button></span>' : '';
      return '<div class=pn style="' + (hd ? 'opacity:.5' : '') + '"><div class=ph>' + p[0] + ctl + '</div>' + (hd ? '<div class=mu>Hidden</div>' : p[1]()) + '</div>';
    }).join('');
    return tick + o() + '<div class=gr style="margin-top:10px">' + panels + '</div><div class=tk><button onclick="U.cz=!U.cz;render(1)">' + (U.cz ? 'Done customising' : 'Customise dashboard') + '</button></div>';
  });

  /* Custom watchlists */
  const wrows = keys => '<div class=tw><table><tr><th>Company<th>Price<th>Day</tr>' + keys.map(get).filter(Boolean).map(s => '<tr class=c onclick="sel(\'' + s.k + '\')"><td>' + s.n + ' <span class=mu>' + s.id + '</span><td>' + f(s.p, s.cr ? 4 : 2) + '<td class=' + sg(chg(s)) + '>' + pc(chg(s)) + '</tr>').join('') + '</table></div>';
  hook('wl', o => function () {
    ini(); if (!S.wls.length) return o();
    const i = U.wi || 0, tabs = ['Main'].concat(S.wls.map(l => l.n)).map((n, j) => '<button class="' + (i == j ? 'bg' : '') + '" onclick="U.wi=' + j + ';render(1)">' + esc(n) + '</button>').join('');
    return '<div class=row style="margin-bottom:8px">' + tabs + '</div>' + (i == 0 || !S.wls[i - 1] ? o() : wrows(S.wls[i - 1].k));
  });
  window.wAdd = k => {
    const i = +document.getElementById('wsel').value; if (i == 0) return wt(k);
    const l = S.wls[i - 1]; if (!l) return; l.k = l.k.includes(k) ? l.k.filter(x => x != k) : l.k.concat(k); save(); render(1);
  };
  window.wNew = () => {
    const n = document.getElementById('wnew').value.trim().slice(0, 20);
    if (!n || S.wls.length >= 8 || S.wls.some(l => l.n == n) || n == 'Main') return msg('Enter a unique list name (up to 8 lists)', 1);
    S.wls.push({ n, k: [] }); save(); render(1);
  };
  hook('detail', o => function (k) {
    const h = o(k); ini(); if (!get(k)) return h;
    return h + '<div class=tk><select id=wsel>' + ['Main'].concat(S.wls.map(l => l.n)).map((n, i) => '<option value=' + i + '>' + esc(n)).join('') + '</select><button onclick="wAdd(\'' + k + '\')">Add or remove</button><input id=wnew placeholder="New list name"><button onclick="wNew()">Create list</button></div>';
  });

  /* Simple / Advanced handling for the older pages */
  hook('ov', o => function () {
    if (S.mode == 'advanced') return o();
    const c = S.ix.comp, d = c[c.length - 1] / (c[c.length - 2] || c[c.length - 1]) - 1;
    return '<div>The overall market is <b class=' + sg(d) + '>' + (d >= 0 ? 'up ' : 'down ') + (Math.abs(d) * 100).toFixed(2) + '%</b> today. Conditions: ' + REG[S.reg][2].toLowerCase() + '. Switch to Advanced mode for all indexes.</div>';
  });
  hook('tbl', o => function () { const h = o(); return S.mode == 'advanced' ? h : h.replace('<th>Mkt cap', '').replace(/<td>[^<]*<\/tr>/g, '</tr>'); });
  hook('sbody', () => function () {
    const ad = S.mode == 'advanced', q = U.q.toLowerCase(), L = CAT.filter(c => (!U.cat || c.c == U.cat) && c.n.toLowerCase().includes(q)).sort((a, b) => U.srt == 'a' ? a.p - b.p : b.p - a.p);
    return '<div class=tw><table><tr><th>Item' + (ad ? '<th>Category' : '') + '<th>Price' + (ad ? '<th>Income / yr<th>Upkeep / yr<th>Trend' : '') + '<th></tr>' + L.map(c => {
      const o = S.own.find(x => x.id == c.i), lk = !o && S.peak < c.p * .3;
      return '<tr><td>' + c.n + (o ? ' <span class=mu>owned, worth ' + A(o.v) + '</span>' : '') + (!ad && c.inc ? ' <span class=mu>earns about ' + A(c.p * c.inc / 100) + ' a year</span>' : '') + (ad ? '<td>' + CN[c.c] : '') + '<td>' + A(c.p) +
        (ad ? '<td>' + (c.inc ? A(c.p * c.inc / 100) : '-') + '<td>' + (c.mt ? A(c.p * c.mt / 100) : '-') + '<td class=' + sg(c.app) + '>' + (c.app ? c.app + '%/yr' : 'flat') : '') + '<td>' +
        (o ? '<button onclick="sellA(' + S.own.indexOf(o) + ')">Sell</button>' : lk ? '<span class=mu>Unlocks at ' + A(c.p * .3) + '</span>' : '<button class=bg ' + (S.cash < c.p ? 'disabled' : '') + ' onclick="buyA(' + c.i + ')">Buy</button>') + '</tr>';
    }).join('') + '</table></div>';
  });
  hook('empire', o => function () {
    const h = o(); if (S.mode != 'advanced') return h;
    const B = S.own.filter(x => x.biz); if (!B.length) return h;
    return h + '<div class=pn style="margin-top:10px"><div class=ph>Business detail</div><div class=tw><table><tr><th>Business<th>Margin<th>Staff<th>Reputation<th>Synergy</tr>' + B.map(b => { const e = eff(b), rev = e.i / .15, pf = e.i - e.m; return '<tr><td>' + b.n + '<td>' + (rev ? pc(pf / rev) : '-') + '<td>' + Math.max(3, Math.round(rev / 9e4)) + '<td>' + (Math.min(100, 50 + b.lvl * 4 + b.loc * 2) - (S.reg == 'recession' ? 5 : 0)) + '<td>' + (b.syn ? '+' + Math.round(b.syn * 100) + '%' : '-') + '</tr>'; }).join('') + '</table></div></div>';
  });
  hook('load', o => function () { const r = o.apply(this, arguments); if (r) ini(); return r; });
  hook('newGame', o => function () { o.apply(this, arguments); ini(); });
  if (S) ini();
})();
} catch (e) { console.warn('patch 12-interface.js failed', e); }

/* ===== 13-company-extras.js ===== */
try {
/* Player company debt, acquisitions, mergers, restructuring and events; bonds; asset synergies; space risk; more purchases. */
(function () {
  addAsset('P', 'Island marina', 2e7, 3, 2, 4); addAsset('P', 'Island research station', 9e8, 3, 3, 4); addAsset('X', 'Space tourism terminal', 3e13, 8, 4, 2); addAsset('X', 'Lunar base construction', 2.5e14, 4, 4, 2);
  const SYN = [['Island resort complex', 'Private island', .15], ['Island harbour development', 'Private island', .1], ['Island airstrip and logistics hub', 'Private island', .1], ['Island marina', 'Private island', .08], ['Airport', 'Hotel chain', .1], ['Port', 'Entire shipping fleet', .1], ['Rail network', 'Port', .08], ['Power station', 'Factories', .1], ['Data centres', 'Telecommunications network', .1], ['Private space programme', 'Satellite constellation', .1], ['Reusable rocket fleet', 'Private space programme', .1], ['Football club', 'Sports arena', .08], ['Airline', 'Airport', .1], ['Mining operations', 'Port', .08]];
  const SP = /space|rocket|satellite|orbital|mars|lunar|probe|asteroid|spacecraft|dyson/i;
  const ini = () => { if (S) { S.bonds = S.bonds || []; S.bn = S.bn || 0; } };
  const find = id => (S.pc || []).find(c => c.id == id), val = id => +document.getElementById(id).value || 0;
  const L = (c, t, a) => { c.led.unshift({ d: S.day, t, a }); log('COMPANY ' + t.toUpperCase(), c.name, 1, Math.abs(a), Math.abs(a)); };
  const done = () => { save(); render(1); };

  hook('step', o => function () {
    ini();
    S.own.forEach(x => { if (x.bi === undefined) x.bi = x.inc; let b = 0; SYN.forEach(s => { if (s[0] == x.n && has(s[1])) b += s[2]; if (s[1] == x.n && has(s[0])) b += s[2] * .5; }); x.syn = b; x.inc = x.bi * (1 + b); });
    o(); ini();
    if (!S.live) return;
    S.own.forEach(x => {
      if (x.cat != 'Mega acquisitions' || !SP.test(x.n)) return;
      if (R() < .0004) { const l = rn(.08, .2); x.v *= 1 - l; news('A launch failure hits ' + x.n + '; its value falls ' + Math.round(l * 100) + '%', 'PLAYER'); }
      else if (R() < .0006) { x.v *= 1.1; news(x.n + ' reaches a milestone and gains value', 'PLAYER'); }
    });
    S.bonds.forEach(b => {
      if (b.st != 'a') return; const s = b.iss && get(b.iss);
      if (s && s.bk) { b.st = 'x'; news('Bond default: investors in ' + b.n + ' lose their principal', 'BREAKING', b.iss); return; }
      if (S.day - b.lastC >= 30) { const c = b.amt * b.r / 12; S.cash += c; b.lastC = S.day; log('BOND COUPON', b.n, 1, c, c); }
      if (S.day >= b.mat) { S.cash += b.amt; b.st = 'd'; log('BOND MATURITY', b.n, 1, b.amt, b.amt); msg('Bond matured: ' + A(b.amt) + ' returned'); }
    });
    (S.pc || []).forEach(c => {
      if (c.dead) return;
      if (c.debt > 0) c.treasury -= c.debt * .08 / 365;
      if (R() < .004) { const ev = pick([['wins a major contract', c.rev * .1], ['lands a government order', c.rev * .07], ['faces a lawsuit', -c.rev * .08], ['loses a key engineering team', -c.rev * .05]]); c.treasury += ev[1]; news(c.name + ' ' + ev[0], 'PLAYER', c.pub ? c.tk : null); }
    });
  });
  hook('nw', o => function () { return o() + (S.bonds || []).reduce((s, b) => s + (b.st == 'a' ? b.amt : 0), 0); });
  hook('load', o => function () { const r = o.apply(this, arguments); if (r) ini(); return r; });
  hook('newGame', o => function () { o.apply(this, arguments); S.bonds = []; S.bn = 0; });

  window.pcBorrow = id => { const c = find(id), a = val('pb' + id), lim = c.val * .5 - c.debt; if (a <= 0 || a > lim) return msg('This company can borrow up to ' + A(Math.max(0, lim)), 1); c.treasury += a; c.debt += a; L(c, 'loan', a); done(); };
  window.pcRepay = id => { const c = find(id), a = Math.min(val('pb' + id), c.debt); if (a <= 0 || a > c.treasury) return msg('Enter an amount up to the debt and treasury', 1); c.treasury -= a; c.debt -= a; L(c, 'repayment', -a); done(); };
  window.pcAcquire = id => { const c = find(id), cost = Math.max(20000, 1.5 * c.rev); if (c.treasury - cost < c.exp / 12) return msg('The company cannot afford this acquisition', 1); c.treasury -= cost; c.emp = Math.ceil(c.emp * 1.4); L(c, 'acquisition', -cost); news(c.name + ' acquires a rival for ' + A(cost), 'PLAYER', c.pub ? c.tk : null); done(); };
  window.pcMerge = id => {
    const c = find(id), o = find(document.getElementById('pm' + id).value);
    if (!o || o.id == c.id || o.pub || c.pub || o.dead) return msg('Choose another private company to merge', 1);
    c.treasury += o.treasury; c.debt += o.debt; c.emp += o.emp; o.roles.forEach(r => { if (!c.roles.includes(r)) c.roles.push(r); });
    o.dead = 1; o.merged = c.id; c.merged = o.id; L(c, 'merger', o.treasury); news(c.name + ' merges with ' + o.name, 'PLAYER'); done();
  };
  window.pcRestructure = id => { const c = find(id), cost = Math.round(c.emp * .3) * 5000; if (c.emp <= 2 || c.treasury < cost) return msg('Restructuring is not possible right now', 1); c.emp = Math.max(2, Math.floor(c.emp * .7)); c.treasury -= cost; c.rest = S.day; L(c, 'restructuring', -cost); news(c.name + ' restructures and cuts costs', 'PLAYER'); done(); };
  hook('assets', o => function () {
    const h = o(); if (U.at != 'f' || !has('FOUND YOUR OWN COMPANY')) return h;
    const live = (S.pc || []).filter(c => !c.dead);
    return h + live.map(c => {
      const others = live.filter(x => x.id != c.id && !x.pub && !c.pub);
      return '<div class=pn style="margin-top:10px"><div class=ph>' + c.name + ': debt and strategy</div><div class=tk><input id=pb' + c.id + ' type=number placeholder="Loan amount"><button onclick="pcBorrow(\'' + c.id + '\')">Borrow</button><button onclick="pcRepay(\'' + c.id + '\')">Repay</button></div><div class=mu>Company debt ' + A(c.debt) + ' at 8% a year, paid from its treasury.</div><div class=tk><button onclick="pcAcquire(\'' + c.id + '\')">Acquire a rival (' + A(Math.max(20000, 1.5 * c.rev)) + ')</button>' +
        (others.length ? '<select id=pm' + c.id + '>' + others.map(x => '<option value=' + x.id + '>' + x.name).join('') + '</select><button onclick="pcMerge(\'' + c.id + '\')">Merge</button>' : '') + '<button onclick="pcRestructure(\'' + c.id + '\')">Restructure</button></div></div>';
    }).join('');
  });

  /* Bonds */
  const GOV = [['Tungland Government Bond, 1 year', .03, 360], ['Tungland Government Bond, 3 years', .045, 1080], ['Tungland Government Bond, 5 years', .055, 1800]];
  function products() {
    const out = GOV.map((g, i) => ({ id: 'G' + i, n: g[0], r: g[1], d: g[2], iss: null }));
    S.st.filter(s => s.on && !s.pc).sort((a, b) => b.p * b.sh - a.p * a.sh).slice(0, 6).forEach(s => { const rk = s.stab > .65 && s.sg < .28 ? 0 : (s.s == 'H' || s.stab < .35) ? 2 : 1; out.push({ id: 'C' + s.id, n: s.n + ' corporate bond, 2 years', r: [.05, .075, .115][rk], d: 720, iss: s.id, risk: rk }); });
    return out;
  }
  window.bondBuy = pid => {
    const p = products().find(x => x.id == pid), amt = Math.floor(val('bdA'));
    if (!p) return msg('That bond is no longer offered', 1);
    if (amt < 100 || amt > S.cash) return msg('Enter an amount of at least 100 A and no more than your cash', 1);
    S.bonds.push({ id: ++S.bn, n: p.n, iss: p.iss, amt, r: p.r, start: S.day, mat: S.day + p.d, lastC: S.day, st: 'a' }); S.cash -= amt; log('BOND BUY', p.n, 1, amt, amt); msg('Bought ' + A(amt) + ' of ' + p.n); done();
  };
  hook('invest', o => function () {
    ini(); const h = o(), ad = S.mode == 'advanced', act = S.bonds.filter(b => b.st == 'a');
    return h + '<div class=pn style="margin-top:10px"><div class=ph>Bonds</div><div class=mu>Lend money at a fixed rate. Coupons are paid monthly and your money returns at maturity. A corporate bond is lost if the company goes bankrupt.</div><div class=tk><input id=bdA type=number min=100 placeholder="Amount (A)"></div><div class=tw><table><tr><th>Bond<th>Rate<th>Term' + (ad ? '<th>Risk' : '') + '<th></tr>' +
      products().map(p => '<tr><td>' + p.n + '<td>' + (p.r * 100).toFixed(1) + '%<td>' + (p.d / 360) + ' yr' + (ad ? '<td>' + (p.iss ? ['Low', 'Medium', 'High'][p.risk] : 'Government') : '') + '<td><button class=bg onclick="bondBuy(\'' + p.id + '\')">Buy</button></tr>').join('') + '</table></div>' +
      (act.length ? '<div class=ph style="margin-top:10px">Your bonds</div><div class=tw><table><tr><th>Bond<th>Invested<th>Rate<th>Matures</tr>' + act.map(b => '<tr><td>' + b.n + '<td>' + A(b.amt) + '<td>' + (b.r * 100).toFixed(1) + '%<td>' + dt(b.mat) + '</tr>').join('') + '</table></div>' : '') + '</div>';
  });
  if (S) ini();
})();
} catch (e) { console.warn('patch 13-company-extras.js failed', e); }

/* ===== 14-news-events.js ===== */
try {
/* Earnings reports, government and regulation news, forecasts, and regional event history. */
(function () {
  const GOVN = [['A new antitrust law targets large technology firms', 'T', -1], ['The government announces renewable energy subsidies', 'E', 1], ['Tighter banking capital rules are introduced', 'F', -1], ['New tariffs raise costs for manufacturers and carriers', 'IX', -1], ['A tax break is announced for consumer goods and tourism', 'CV', 1], ['A space and telecoms funding bill passes', 'YN', 1], ['Farming subsidies are expanded', 'G', 1], ['Stricter property lending rules take effect', 'R', -1]];
  const code = s => (s.uid || s.id).split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  function earn(s) {
    const profit = s.rev * s.mar / 4, sur = gauss() * .03 + (s.gr - .05) * .1;
    J(s, sur);
    if (Math.abs(sur) > .025 || S.pos[s.k] || S.watch.includes(s.k))
      news(s.n + ' reports a quarterly ' + (profit >= 0 ? 'profit' : 'loss') + ' of ' + A(Math.abs(profit)) + ', ' + (Math.abs(sur) * 100).toFixed(1) + '% ' + (sur > 0 ? 'above' : 'below') + ' expectations', 'EARNINGS', s.k);
  }
  function gov() {
    const g = pick(GOVN), m = rn(.02, .06) * g[2];
    S.st.forEach(s => { if (s.on && g[1].includes(s.s)) { J(s, m * rn(.6, 1.2)); s.fv *= 1 + m * .4; } });
    news(g[0], 'GOV');
  }
  function forecast() {
    const c = S.ix.comp, m = c[c.length - 1] / c[Math.max(0, c.length - 31)] - 1;
    news('Forecast: analysts expect ' + REG[S.reg][2].toLowerCase() + ' conditions to continue after a ' + pc(m) + ' month for the composite. Crypto outlook: ' + S.cmReg + '.', 'FORECAST');
  }
  hook('step', o => function () {
    o(); if (!S || !S.live) return;
    S.st.forEach(s => { if (s.on && !s.pc && (S.day + code(s)) % 90 == 0) earn(s); });
    if (R() < .008) gov();
    if (S.day % 30 == 0) forecast();
  });
  hook('newsP', o => function () {
    const h = o(); if (U.nf != 'REGION' || !S.rev || !S.rev.length || !window.LOCS) return h;
    const ad = S.mode == 'advanced';
    return h + '<div class=pn style="margin-top:10px"><div class=ph>Regional event history</div>' + S.rev.slice(0, 40).map(e => '<div class=nw><b>' + dt(e.d) + '</b>' + LOCS[e.loc].c + ', ' + LOCS[e.loc].k + ': ' + e.txt + (ad ? ' <span class=mu>Severity ' + e.sev + ' of 3</span>' : '') + '</div>').join('') + '</div>';
  });
})();
} catch (e) { console.warn('patch 14-news-events.js failed', e); }

/* ===== 15-progress-saves.js ===== */
try {
/* Achievements, titles and records, profile panel, save slots and storage warnings. */
(function () {
  addAsset('L', 'Achievement trophy hall', 5e6, 0, .5, 3);
  const stockVal = () => Object.keys(S.pos).reduce((s, k) => { const a = get(k); return s + (a && S.pos[k].q > 0 ? S.pos[k].q * a.p : 0); }, 0);
  ACH.push(
    ['First dividend', () => S.tx.some(t => t.t == 'DIVIDEND')], ['First crypto purchase', () => S.tx.some(t => t.t == 'BUY' && S.cr.some(c => c.n == t.n))],
    ['First bond', () => S.bonds && S.bonds.length > 0], ['Bond matured', () => S.bonds && S.bonds.some(b => b.st == 'd')],
    ['First assisted investment', () => S.ai && S.ai.list.length > 0], ['Assisted investment completed', () => S.ai && S.ai.list.some(i => i.st == 'd')],
    ['Own five assets', () => S.own.length >= 5], ['Portfolio worth 1 million', () => stockVal() >= 1e6], ['Portfolio worth 100 million', () => stockVal() >= 1e8],
    ['Net worth 10 billion', () => S.peak >= 1e10], ['Net worth 1 quadrillion', () => S.peak >= 1e15], ['Survive a bankruptcy', () => S.tx.some(t => t.t == 'WRITE-OFF')],
    ['Trigger a price alert', () => S.alerts && S.alerts.some(a => a.done)], ['Run a company worth 10 million', () => S.pc && S.pc.some(c => c.val >= 1e7)],
    ['Merge two companies', () => S.pc && S.pc.some(c => c.merged)], ['Go public and keep control', () => S.pc && S.pc.some(c => c.pub && c.stake >= .5)],
    ['Own an airport', () => has('Airport')], ['Own a space station', () => has('Space station')], ['Own a Mars colony', () => has('Mars colony programme')]);
  const TITLES = [[0, 'Newcomer'], [3, 'Trader'], [8, 'Investor'], [14, 'Tycoon'], [22, 'Mogul'], [30, 'Legend']];
  const title = () => TITLES.filter(t => S.ach.length >= t[0]).pop()[1];
  hook('buyA', o => function (i) { if (CAT[i] && CAT[i].n == 'Achievement trophy hall' && S.ach.length < 10) return msg('Unlocks after 10 achievements', 1); return o(i); });
  hook('step', o => function () {
    o(); if (!S || !S.live || S.nwh.length < 2) return;
    const d = S.nwh[S.nwh.length - 1] - S.nwh[S.nwh.length - 2]; S.rec = S.rec || { best: 0, worst: 0 };
    S.rec.best = Math.max(S.rec.best, d); S.rec.worst = Math.min(S.rec.worst, d);
  });

  /* Saving: warn when browser storage is full, keep slots small */
  const trim = s => { if (!s.on && s.h.length > 200) s.h = s.h.slice(-200); };
  window.save = function () {
    if (!S) return;
    S.st.forEach(trim);
    try { localStorage.setItem('tung1', JSON.stringify(S)); window.__full = 0; }
    catch (e) { if (!window.__full) { window.__full = 1; msg('Browser storage is full. Export your save from Progress.', 1); } }
  };
  const meta = i => { try { return JSON.parse(localStorage.getItem('tung_slot' + i + '_m')); } catch (e) { return null; } };
  window.slotSave = i => {
    try {
      localStorage.setItem('tung_slot' + i, JSON.stringify(S, (k, v) => k == 'h' && Array.isArray(v) ? v.slice(-120) : v));
      localStorage.setItem('tung_slot' + i + '_m', JSON.stringify({ n: S.name, d: S.day, w: nw(), df: S.diff || 'Custom' })); msg('Saved to slot ' + i); render(1);
    } catch (e) { msg('Not enough browser storage for another slot', 1); }
  };
  window.slotLoad = i => { const j = localStorage.getItem('tung_slot' + i); if (j && load(j)) { S.live = 1; save(); render(1); msg('Loaded slot ' + i); } else msg('Slot is empty', 1); };
  hook('achP', o => function () {
    const ad = S.mode == 'advanced', rec = S.rec || { best: 0, worst: 0 }, big = S.tx.filter(t => t.t == 'ASSET BUY').reduce((m, t) => Math.max(m, t.amt), 0);
    let used = 0; try { for (const k in localStorage) if (k.indexOf('tung') == 0) used += (localStorage.getItem(k) || '').length; } catch (e) { }
    const mb = used / 1048576, slots = [1, 2, 3].map(i => { const m = meta(i); return '<div class=tk><span style="min-width:200px">Slot ' + i + ': ' + (m ? m.n + ', day ' + m.d + ', ' + A(m.w) + ', ' + m.df : 'empty') + '</span><button onclick="slotSave(' + i + ')">Save here</button>' + (m ? '<button onclick="slotLoad(' + i + ')">Load</button>' : '') + '</div>'; }).join('');
    return '<div class=pn style="margin-bottom:10px"><div class=ph>Profile</div><div class=mt>' + M('Title', title()) + M('Difficulty', S.diff || 'Custom') + M('Mode', ad ? 'Advanced' : 'Simple') + M('Day', S.day) + M('Peak net worth', A(S.peak)) + M('Best day', A(rec.best), rec.best) + M('Worst day', A(rec.worst), rec.worst) + M('Biggest purchase', A(big)) + '</div><div class=mu>Titles unlock as you earn achievements. 10 achievements unlock the Achievement trophy hall in the shop.</div></div>' +
      '<div class=pn style="margin-bottom:10px"><div class=ph>Save slots</div>' + slots + '<div class=mu>Browser storage in use: ' + mb.toFixed(1) + ' MB of about 5 MB.' + (mb > 4 ? ' <span class=r>Nearly full: export a backup and clear a slot.</span>' : '') + ' Slot saves keep recent price history only.</div></div>' + o();
  });
})();
} catch (e) { console.warn('patch 15-progress-saves.js failed', e); }

window.PATCH_VERSION = '6.0.0';
if (S) render(1);
