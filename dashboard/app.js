/* Token Launch Radar — the page. Everything renders from window.RADAR, the data.js the entry's
   program writes beside this page: no fetch, no network, no framework. The view state lives in the
   URL hash (#/ board, #/live, #/p/<slug> detail, filters as query pairs) so every view a reader can
   reach can also be linked, screenshotted and checked against the board. */

(function () {
  'use strict';
  var R = window.RADAR;
  if (!R) { document.body.innerHTML = '<p style="padding:28px">data.js is missing: run the entry program first.</p>'; return; }

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fmt$ = function (n) {
    if (n == null) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'K';
    return '$' + n;
  };
  var fmtPct = function (n) { return n == null ? '—' : (n > 0 ? '+' : '') + n.toFixed(1) + '%'; };
  var fmtAge = function (d) {
    if (d == null) return '—';
    if (d < 90) return d + 'd';
    if (d < 730) return Math.round(d / 30.4) + ' mo';
    return (d / 365).toFixed(1) + ' yrs';
  };
  var bySlug = {};
  R.rows.forEach(function (r) { bySlug[r.slug] = r; });

  /* ---------- masthead + model strip + method ---------- */
  $('masthead-meta').innerHTML =
    '<strong>' + R.board_size + ' protocols ranked</strong><br>snapshot ' + esc(R.as_of) +
    ' · ' + R.watchlist_size + ' on the watchlist<br>' + R.early_size + ' more below the ' + fmt$(R.floor_usd) + ' floor';

  var m = R.model;
  var B = R.size_bands;
  $('model-strip').innerHTML =
    '<span class="formula">implied value = TVL × peer multiple × momentum × seasoning</span>' +
    '<span>peer multiple: median market-cap/TVL of tokenised protocols in the same category (global median <b>' + R.global_multiple.toFixed(2) + '×</b>), shrunk toward it on small samples</span>' +
    '<span>size adjustment: per-$1 prices fall with size — small <b>×' + B.adjustments[0].toFixed(2) + '</b> · mid <b>×' + B.adjustments[1].toFixed(2) + '</b> · large <b>×' + B.adjustments[2].toFixed(2) + '</b> (the tokenised set\u2019s TVL terciles)</span>' +
    '<span>momentum: 7-day TVL change, clamped ' + m.momentum_floor + '%…+' + m.momentum_cap + '% at weight ' + m.momentum_weight + '</span>' +
    '<span>seasoning: ' + m.seasoning_base.toFixed(2) + ' → ' + (m.seasoning_base + m.seasoning_range).toFixed(2) + ' over ' + (m.seasoning_days / 365) + ' years token-free</span>' +
    '<span>model <b>' + esc(R.model_version) + '</b></span>';

  $('method').innerHTML =
    '<h2>How this board is made</h2><ul>' +
    '<li><b>Coverage.</b> Every protocol on the snapshot\u2019s watchlist is ranked, and so is every other pre-token protocol in the snapshot that is not a wrapped, staked, bridged or versioned product of a token that already trades — ' + R.board_size + ' rows in all. Protocols that already have a token are never ranked; the <i>Already trading</i> view shows them at the market\u2019s own values.</li>' +
    '<li><b>Peer multiple.</b> For each category, the median market-cap/TVL of the snapshot\u2019s own tokenised protocols (ratios winsorised to ' + m.ratio_floor + '–' + m.ratio_cap + '), blended toward the global median with weight n/(n+' + m.shrink_k + ') so a category with one traded peer cannot set its own price. Each row\u2019s detail view shows the multiple it used and the sample behind it.</li>' +
    '<li><b>Size adjustment.</b> The market does not pay one price per $1 of TVL at every size: among this snapshot\u2019s tokenised protocols, the smallest TVL tercile trades at a median ' + B.medians[0].toFixed(2) + '×, the middle tercile at ' + B.medians[1].toFixed(2) + '× and the largest at ' + B.medians[2].toFixed(2) + '×. A protocol is priced against its own size band (small up to ' + fmt$(B.edges_usd[0]) + ' of TVL, large above ' + fmt$(B.edges_usd[1]) + '): its category multiple is scaled by the band\u2019s median over the global median — ×' + B.adjustments[0].toFixed(2) + ' / ×' + B.adjustments[1].toFixed(2) + ' / ×' + B.adjustments[2].toFixed(2) + ' — clamped to [' + m.band_adj_floor + ', ' + m.band_adj_cap + '] so no band can dominate the category reading. Each row\u2019s detail view shows the two parts separately.</li>' +
    '<li><b>Momentum and seasoning.</b> A protocol growing this week and one that has carried TVL for years without issuing are not the same launch as a shrinking newcomer; the two factors say so, at stated weights, from the snapshot\u2019s own <code>change_7d</code> and <code>listed_at</code>.</li>' +
    '<li><b>Farm plans.</b> Every row carries a plan shaped by its category and sized by its TVL and chains — what to do, what it costs, how long it takes. No plan is a promise: a launch may never come, and the exit step in each plan says when to walk away.</li></ul>';

  /* ---------- filter options ---------- */
  var cats = {}, chains = {};
  R.rows.forEach(function (r) { if (r.category) cats[r.category] = 1; r.chains.forEach(function (c) { chains[c] = 1; }); });
  Object.keys(cats).sort().forEach(function (c) { var o = document.createElement('option'); o.value = c; o.textContent = c; $('cat').appendChild(o); });
  Object.keys(chains).sort().forEach(function (c) { var o = document.createElement('option'); o.value = c; o.textContent = c; $('chain').appendChild(o); });

  /* ---------- state ---------- */
  var state = { sort: 'rank', dir: 1, q: '', cat: '', chain: '', mintvl: 0, wl: false };
  function readHash() {
    var h = location.hash.replace(/^#\/?/, '');
    var parts = h.split('?');
    var path = parts[0] || '';
    var params = {};
    (parts[1] || '').split('&').forEach(function (kv) { if (!kv) return; var p = kv.split('='); params[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ''); });
    state.q = params.q || ''; state.cat = params.cat || ''; state.chain = params.chain || '';
    state.mintvl = Number(params.mintvl || 0); state.wl = params.wl === '1';
    state.sort = params.sort || 'rank'; state.dir = params.dir === '-1' ? -1 : 1;
    return path;
  }
  function writeHash(path) {
    var p = [];
    if (state.q) p.push('q=' + encodeURIComponent(state.q));
    if (state.cat) p.push('cat=' + encodeURIComponent(state.cat));
    if (state.chain) p.push('chain=' + encodeURIComponent(state.chain));
    if (state.mintvl) p.push('mintvl=' + state.mintvl);
    if (state.wl) p.push('wl=1');
    if (state.sort !== 'rank') p.push('sort=' + state.sort);
    if (state.dir === -1) p.push('dir=-1');
    var next = '#/' + (path || '') + (p.length ? '?' + p.join('&') : '');
    if (location.hash !== next) history.replaceState(null, '', next);
  }

  /* ---------- board ---------- */
  function visibleRows() {
    var q = state.q.toLowerCase();
    var rows = R.rows.filter(function (r) {
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (state.mintvl && r.tvl_usd < state.mintvl) return false;
      if (state.wl && !r.on_watchlist) return false;
      return true;
    });
    var key = state.sort;
    rows.sort(function (a, b) {
      var x = a[key], y = b[key];
      if (x == null && y == null) return a.rank - b.rank;
      if (x == null) return 1;
      if (y == null) return -1;
      var d = (typeof x === 'string') ? (x < y ? -1 : x > y ? 1 : 0) : x - y;
      return d * state.dir || a.rank - b.rank;
    });
    return rows;
  }

  function renderBoard() {
    $('q').value = state.q; $('cat').value = state.cat; $('chain').value = state.chain;
    $('mintvl').value = String(state.mintvl); $('wlonly').checked = state.wl;
    var rows = visibleRows();
    $('count').textContent = rows.length + ' of ' + R.board_size + ' protocols · click a row for its detail and farm plan · click a column to sort';
    document.querySelectorAll('#board thead th').forEach(function (th) {
      th.classList.toggle('sorted', th.getAttribute('data-sort') === state.sort);
    });
    $('board-body').innerHTML = rows.map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '">' +
        '<td class="num rank">' + r.rank + '</td>' +
        '<td class="name">' + esc(r.name) + (r.on_watchlist ? '<span class="wl">watchlist</span>' : '') + '<span class="slug">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td class="num">' + fmt$(r.tvl_usd) + '</td>' +
        '<td class="num ' + (r.change_7d == null ? '' : r.change_7d >= 0 ? 'pos' : 'neg') + '">' + fmtPct(r.change_7d) + '</td>' +
        '<td class="num">' + fmtAge(r.age_days) + '</td>' +
        '<td class="num">' + r.peer_multiple.toFixed(2) + '×</td>' +
        '<td class="num implied">' + fmt$(r.implied_value_usd) + '</td>' +
        '<td><span class="plan-link">' + r.farm_steps.length + ' steps →</span><div class="chains">' + esc(r.chains.slice(0, 3).join(' · ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</div></td></tr>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('#board-body tr'), function (tr) {
      tr.addEventListener('click', function () { location.hash = '#/p/' + tr.getAttribute('data-slug'); });
    });
  }

  /* ---------- detail ---------- */
  function factor(label, value, lo, hi, note) {
    var pct = Math.max(0, Math.min(100, ((value - lo) / (hi - lo)) * 100));
    return '<div class="factor"><div class="frow"><span>' + label + '</span><span class="fv">×' + value.toFixed(3) + '</span></div>' +
      '<div class="bar"><div class="fill" style="width:' + pct.toFixed(1) + '%"></div></div><div class="note">' + note + '</div></div>';
  }
  function renderDetail(slug) {
    var r = bySlug[slug];
    if (!r) { location.hash = '#/'; return; }
    var years = r.age_days == null ? 'not recorded' : fmtAge(r.age_days) + ' (' + r.age_days + ' days)';
    $('detail-view').innerHTML =
      '<button class="back" id="back">← All protocols</button>' +
      '<div class="detail-head"><h2>' + esc(r.name) + '</h2>' +
      '<span class="chains">' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.join(' · ')) + (r.on_watchlist ? ' · <span style="color:var(--amber)">on the watchlist</span>' : '') + '</span></div>' +
      '<div class="stat-grid">' +
      '<div class="stat"><div class="k">Implied value</div><div class="v" style="color:var(--teal)">' + fmt$(r.implied_value_usd) + '</div><div class="s">rank #' + r.rank + ' of ' + R.board_size + '</div></div>' +
      '<div class="stat"><div class="k">TVL</div><div class="v">' + fmt$(r.tvl_usd) + '</div><div class="s">7d change ' + fmtPct(r.change_7d) + '</div></div>' +
      '<div class="stat"><div class="k">Peer multiple</div><div class="v">' + r.peer_multiple.toFixed(2) + '×</div><div class="s">' + (r.peer_sample > 0 ? 'category ' + r.category_multiple.toFixed(2) + '× from ' + r.peer_sample + ' tokenised ' + esc(r.category || '') + (r.peer_sample === 1 ? ' peer' : ' peers') : 'category has no tokenised peer: global median') + ' · size band ' + r.size_band + ' of 3, ×' + r.band_adjustment.toFixed(2) + '</div></div>' +
      '<div class="stat"><div class="k">Token-free for</div><div class="v">' + years + '</div><div class="s">tracked since ' + esc(r.listed_at || '—') + '</div></div>' +
      '</div>' +
      '<div class="detail-cols"><div>' +
      '<h3>How the value is derived</h3>' +
      factor('Category multiple', r.category_multiple, 0, 2, 'What the market pays per $1 of TVL for ' + esc(r.category || 'this kind of protocol') + ', from the snapshot\u2019s own traded protocols' + (r.peer_sample > 0 ? ' — ' + r.peer_sample + (r.peer_sample === 1 ? ' peer' : ' peers') + ', shrunk toward the global median.' : ' — no tokenised peer in the snapshot, so the global median.') ) +
      factor('Size adjustment', r.band_adjustment, 0, 2.5, 'This protocol sits in size band ' + r.size_band + ' of 3 by TVL; the band\u2019s ' + r.band_sample + ' tokenised protocols trade at a median ratio that scales the category multiple by this factor, clamped to [' + R.model.band_adj_floor + ', ' + R.model.band_adj_cap + '].') +
      factor('Peer multiple applied', r.peer_multiple, 0, 2, 'Category multiple × size adjustment — the per-$1 price actually applied to this row.') +
      factor('Momentum', r.momentum_multiplier, 0.7, 1.4, 'Its 7-day TVL change of ' + fmtPct(r.change_7d) + ', clamped and weighted at ' + R.model.momentum_weight + '.') +
      factor('Seasoning', r.seasoning_multiplier, 0.8, 1.2, 'How long it has run with no token: the ramp runs ' + R.model.seasoning_base.toFixed(2) + ' to ' + (R.model.seasoning_base + R.model.seasoning_range).toFixed(2) + ' over four years.') +
      '<p class="note" style="color:var(--faint);font-size:13px">' + fmt$(r.tvl_usd) + ' × ' + r.category_multiple.toFixed(2) + ' (category) × ' + r.band_adjustment.toFixed(2) + ' (size) × ' + r.momentum_multiplier.toFixed(2) + ' × ' + r.seasoning_multiplier.toFixed(2) + ' = ' + fmt$(r.implied_value_usd) + ' implied value if it launched at the peer multiple today.</p>' +
      '</div><div>' +
      '<h3>Farm plan — before any launch</h3><ol class="steps">' +
      r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') +
      '</ol></div></div>';
    $('back').addEventListener('click', function () { location.hash = '#/'; });
  }

  /* ---------- live ---------- */
  function renderLive() {
    $('live-body').innerHTML = R.live.map(function (r) {
      return '<tr><td class="name">' + esc(r.name) + '<span class="slug">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td><td class="num">' + fmt$(r.tvl_usd) + '</td>' +
        '<td class="num">' + fmt$(r.mcap_usd) + '</td><td class="num">' + r.mcap_tvl.toFixed(2) + '×</td>' +
        '<td class="num ' + (r.change_7d == null ? '' : r.change_7d >= 0 ? 'pos' : 'neg') + '">' + fmtPct(r.change_7d) + '</td></tr>';
    }).join('');
  }

  /* ---------- routing + events ---------- */
  function route() {
    var path = readHash();
    var isDetail = path.indexOf('p/') === 0;
    var isLive = path === 'live';
    $('board-view').hidden = isDetail || isLive;
    $('detail-view').hidden = !isDetail;
    $('live-view').hidden = !isLive;
    if (isDetail) renderDetail(path.slice(2));
    else if (isLive) renderLive();
    else renderBoard();
    window.scrollTo(0, 0);
  }
  ['q', 'cat', 'chain', 'mintvl', 'wlonly'].forEach(function (id) {
    $(id).addEventListener('input', function () {
      state.q = $('q').value; state.cat = $('cat').value; state.chain = $('chain').value;
      state.mintvl = Number($('mintvl').value); state.wl = $('wlonly').checked;
      writeHash(''); renderBoard();
    });
  });
  document.querySelectorAll('#board thead th').forEach(function (th) {
    th.addEventListener('click', function () {
      var key = th.getAttribute('data-sort');
      if (state.sort === key) state.dir = -state.dir;
      else { state.sort = key; state.dir = key === 'name' || key === 'category' ? 1 : -1; }
      writeHash(''); renderBoard();
    });
  });
  $('live-toggle').addEventListener('click', function () { location.hash = '#/live'; });
  $('board-toggle').addEventListener('click', function () { location.hash = '#/'; });
  window.addEventListener('hashchange', route);
  route();
})();
