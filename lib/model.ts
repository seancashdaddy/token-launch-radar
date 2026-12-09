// Token Launch Radar — the model.
//
// One sealed DefiLlama snapshot in, one ranked board of pre-token protocols out.
//
// The board ranks every protocol whose token does not exist yet and that is not a wrapped, staked,
// bridged or versioned product of one that already trades. The snapshot's own watchlist (TVL at or
// above the floor, no token, no parent product) is always covered in full; below the floor the
// radar keeps going, because a launch worth farming rarely waits to reach $50M of TVL first.
//
// Implied value is derived only from the snapshot's own figures — no name is special-cased and no
// number comes from outside the file:
//
//   peerMultiple(category)  what the market already pays per $1 of TVL for tokenised protocols of
//                           the same kind: the median market-cap/TVL ratio of the snapshot's own
//                           tokenised protocols in that category, winsorised and shrunk toward the
//                           global median when the category's sample is small.
//   momentum                the protocol's 7-day TVL change, clamped, at a modest weight: growth
//                           this week is evidence, not proof.
//   seasoning               how long the protocol has run with no token: a slow ramp from 0.85 to
//                           1.15 over four years. A protocol that has carried real TVL for years
//                           without issuing is a different launch from one listed last month.
//
//   implied_value_usd = TVL x peerMultiple x momentum x seasoning     (whole dollars, at least 1)
//
// Tokenised protocols are never ranked: they are shown separately, at the market's own values, and
// they are what the peer multiples are read from.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, stated in the dashboard so a reader can re-derive every row. */
export interface ModelConstants {
  /** Market-cap/TVL ratios are winsorised into this band before any median is taken. */
  ratio_floor: number;
  ratio_cap: number;
  /** Shrinkage: a category median counts for n/(n+k) against the global median. */
  shrink_k: number;
  /** 7-day TVL change is clamped to this band, in per cent. */
  momentum_floor: number;
  momentum_cap: number;
  /** How much of the clamped change moves the value. */
  momentum_weight: number;
  /** Seasoning ramp: from seasoning_base to seasoning_base + seasoning_range over seasoning_days. */
  seasoning_base: number;
  seasoning_range: number;
  seasoning_days: number;
}

export const MODEL: ModelConstants = {
  ratio_floor: 0.02,
  ratio_cap: 2.0,
  shrink_k: 6,
  momentum_floor: -40,
  momentum_cap: 60,
  momentum_weight: 0.6,
  seasoning_base: 0.85,
  seasoning_range: 0.3,
  seasoning_days: 1460,
};

/** The model's version label: the dashboard names it, so a reader knows which model ranked a row. */
export const MODEL_VERSION = 'peer-multiple-1';

/** How many live-token protocols the Already trading view carries, by market cap. */
export const LIVE_ROWS = 24;

/** One row of board.json: the ranked board's row, with the model broken out per row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  on_watchlist: boolean;
  implied_value_usd: number;
  model: {
    peer_multiple: number;
    peer_sample: number;
    momentum_multiplier: number;
    seasoning_multiplier: number;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one board row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  on_watchlist: boolean;
  implied_value_usd: number;
  peer_multiple: number;
  peer_sample: number;
  momentum_multiplier: number;
  seasoning_multiplier: number;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  change_7d: number | null;
  mcap_tvl: number;
}

/** Everything the dashboard needs: the board, the live set, and the model that ranked it. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  global_multiple: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** Parse and lightly validate the sealed snapshot. */
export function parseSnapshot(text: string): Snapshot {
  const doc = JSON.parse(text) as Snapshot;
  if (typeof doc !== 'object' || doc === null || !Array.isArray(doc.protocols) || !Array.isArray(doc.watchlist)) {
    throw new SnapshotError('snapshot is missing its protocols or watchlist');
  }
  if (typeof doc.as_of !== 'string' || typeof doc.floor_usd !== 'number') {
    throw new SnapshotError('snapshot is missing as_of or floor_usd');
  }
  return doc;
}

/** A whole day count from listed_at to as_of, clamped at zero; null when either date is absent. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Categories that are a product of another protocol's asset, never a launch of their own. */
const DERIVATIVE_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whole words that mark a wrapped or staked product of a token that already trades. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** Exchange names a product may not begin with: it is the exchange's product, not a launch. */
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Whether a protocol is a wrapped, staked, bridged or versioned product of another protocol. */
export function isDerivative(p: SnapshotProtocol): boolean {
  if (p.category !== null && DERIVATIVE_CATEGORIES.has(p.category)) return true;
  if (VERSIONED.test(p.name)) return true;
  if (WRAPPED_WORD.test(p.name)) return true;
  return EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x));
}

/** Whether the board may rank a protocol: pre-token and not a derivative product. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && !isDerivative(p);
}

/** The median of a non-empty list. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** What the market pays per $1 of TVL, per category and overall, read from the snapshot itself. */
export interface PeerMultiples {
  global: number;
  byCategory: Map<string, { multiple: number; sample: number }>;
}

/** Build the peer multiples from every tokenised protocol in the snapshot. */
export function peerMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): PeerMultiples {
  const clampRatio = (r: number) => Math.min(model.ratio_cap, Math.max(model.ratio_floor, r));
  const all: number[] = [];
  const perCategory = new Map<string, number[]>();
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.tvl_usd <= 0) continue;
    const ratio = clampRatio(p.mcap_usd / p.tvl_usd);
    all.push(ratio);
    if (p.category !== null) {
      const list = perCategory.get(p.category) ?? [];
      list.push(ratio);
      perCategory.set(p.category, list);
    }
  }
  const global = all.length > 0 ? median(all) : 0.2;
  const byCategory = new Map<string, { multiple: number; sample: number }>();
  for (const [category, ratios] of perCategory) {
    const n = ratios.length;
    const shrunk = (n * median(ratios) + model.shrink_k * global) / (n + model.shrink_k);
    byCategory.set(category, { multiple: shrunk, sample: n });
  }
  return { global, byCategory };
}

/** The three factors and the implied value one protocol gets under the model. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  peers: PeerMultiples,
  model: ModelConstants = MODEL,
): { implied: number; peerMultiple: number; peerSample: number; momentumMult: number; seasoningMult: number; age: number | null } {
  const peer = protocol.category !== null ? peers.byCategory.get(protocol.category) : undefined;
  const peerMultiple = peer?.multiple ?? peers.global;
  const peerSample = peer?.sample ?? 0;
  const rawChange = protocol.change_7d ?? 0;
  const clamped = Math.min(model.momentum_cap, Math.max(model.momentum_floor, rawChange));
  const momentumMult = protocol.change_7d === null ? 1 : 1 + (clamped / 100) * model.momentum_weight;
  const age = ageDays(asOf, protocol.listed_at);
  const seasoningMult =
    age === null
      ? 1
      : model.seasoning_base + (Math.min(age, model.seasoning_days) / model.seasoning_days) * model.seasoning_range;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * peerMultiple * momentumMult * seasoningMult));
  return { implied, peerMultiple, peerSample, momentumMult, seasoningMult, age };
}

/** A working-capital tier for a farm plan, from the protocol's own TVL. */
function budgetTier(tvl: number): { low: number; high: number; weeks: number } {
  if (tvl >= 100_000_000) return { low: 1000, high: 5000, weeks: 10 };
  if (tvl >= 25_000_000) return { low: 500, high: 2000, weeks: 8 };
  if (tvl >= 5_000_000) return { low: 250, high: 1000, weeks: 8 };
  return { low: 100, high: 400, weeks: 6 };
}

const money = (n: number) => `$${n.toLocaleString('en-US')}`;

/**
 * The farm plan for one protocol: five concrete steps, each with what to do, what it costs and how
 * long it takes. The shape of the plan follows the protocol's category; the figures follow its own
 * chains and TVL, so no two plans are the same text.
 */
export function farmPlan(p: SnapshotProtocol): string[] {
  const chainA = p.chains[0] ?? 'its main chain';
  const chainB = p.chains[1];
  const tier = budgetTier(p.tvl_usd);
  const budget = `${money(tier.low)}-${money(tier.high)}`;
  const weeks = `${tier.weeks} weeks`;
  const cat = p.category ?? 'protocol';
  const setup = `Set up a fresh wallet for ${p.name} and fund it with ${budget} of working capital on ${chainA}${chainB ? ` and ${chainB}` : ''}; bridging in costs about $1-$10 per transfer on layer-2 networks and $10-$40 from Ethereum mainnet. One evening, about 1 hour.`;
  const record = `Keep a dated log of every deposit, trade and claim you make on ${p.name} from week 1: if a launch allocates by snapshot or by activity history, the wallets that can prove ${weeks} of steady use are the ones it can find. Ten minutes a week.`;
  const exit = `Cap your total exposure to ${p.name} at the ${budget} you started with and review it every 2 weeks against its TVL trend; if TVL falls for 3 straight weeks or the team goes quiet for a month, withdraw to stables within a day. Farming is renting a seat, not marrying the protocol.`;
  switch (cat) {
    case 'Dexs':
      return [
        setup,
        `Swap on ${p.name} every week for ${weeks}: 3-5 swaps of $100-$300 each way on ${chainA}, favouring the pairs with the deepest pools. Expect $0.50-$4 of gas per swap on a layer-2 and $5-$25 on mainnet, plus the pool's swap fee. About 20 minutes a week.`,
        `Add a small two-sided liquidity position of ${money(tier.low)} in the busiest pair on ${p.name} and leave it untouched for the full ${weeks}; LP fees offset part of the impermanent loss, and an old, steady position is the clearest usage signal a DEX can record. Check it weekly, 5 minutes.`,
        `Spread the same routine across ${chainB ? `${chainA} and ${chainB}` : chainA} rather than doubling size on one chain: multi-chain activity is harder to fake and most launch allocations weight distinct-chain users. Same weekly time, a few dollars more in bridge fees.`,
        record,
        exit,
      ];
    case 'Lending':
      return [
        setup,
        `Supply ${budget} of a major stablecoin or ETH to ${p.name} on ${chainA} and keep it supplied for ${weeks}; supplying costs one approval plus one deposit, about $0.30-$3 of gas on a layer-2 and $4-$20 on mainnet. Fifteen minutes to set up.`,
        `Borrow a small, safe amount against your supply - 25-35% loan-to-value - and repay it in full every 2 weeks, then borrow again: a clean borrow-and-repay history is the record a lending market launch rewards, and the interest on a small loan costs a few dollars a cycle.`,
        `Rotate a quarter of the supply through a second market or a second chain ${chainB ? `(${chainB})` : 'it lists'} at week 3, so your wallet shows breadth as well as depth. One extra deposit, same gas as the first.`,
        record,
        exit,
      ];
    case 'Derivatives':
      return [
        setup,
        `Open small perpetual positions on ${p.name} twice a week for ${weeks}: $100-$250 of margin per trade on ${chainA}, closed the same day, win or lose. The point is a real trading record, not profit; budget $30-$80 total for fees and slippage over the whole run.`,
        `Vary what you trade: alternate between the two most liquid markets on ${p.name} and vary your size by about a third each session, so the record reads as a trader's, not a script's. About 30 minutes a session.`,
        `Keep your margin utilisation under half of your ${budget} at all times and never chase a liquidation back: one liquidation wipes out weeks of careful record-building. Check open positions daily, 2 minutes.`,
        record,
        exit,
      ];
    case 'Yield':
    case 'Yield Aggregator':
      return [
        setup,
        `Deposit ${budget} into the flagship vault of ${p.name} on ${chainA} and leave it for the full ${weeks}: one approval plus one deposit, about $0.30-$3 of gas on a layer-2. Vault yield is your carry while you wait, so the wait costs you nothing but the lock-up.`,
        `At week 2, split a third of the position into a second vault with a different strategy on ${p.name}; two vaults with different risk profiles read as a considered user, and it halves your exposure to any single strategy. Ten minutes, one more deposit fee.`,
        `Claim and re-deposit any rewards weekly rather than letting them sit idle: a claim history shows an active wallet, and compounding adds a few per cent over ${weeks}. Five minutes a week, small gas each claim.`,
        record,
        exit,
      ];
    case 'CDP':
      return [
        setup,
        `Open a collateralised debt position on ${p.name}: deposit ${budget} of ETH or a liquid staking token on ${chainA} and mint its stablecoin against at most 40% of the collateral's value. Gas is about $1-$6 on a layer-2, $10-$35 on mainnet. Thirty minutes to set up safely.`,
        `Use the minted stablecoin inside the same ecosystem - supply it to a lending market or a pool that ${p.name} links to - so your activity shows on both sides of the protocol. One extra deposit, a few dollars of gas.`,
        `Top up or partially repay every 2 weeks to keep the position's health factor comfortably high through volatility; set a price alert at a 25% drop in your collateral. Five minutes a check, and never let a farming position liquidate.`,
        record,
        exit,
      ];
    case 'RWA':
      return [
        setup,
        `Complete ${p.name}'s onboarding and identity checks first - real-world-asset platforms gate deposits behind them - and fund the wallet with ${budget} on ${chainA}. The checks take 1-3 days and cost nothing but time.`,
        `Make your first allocation of ${money(tier.low)} or more into the shortest-duration asset ${p.name} offers, so your capital is never locked far past the ${weeks} you plan to farm. One deposit, about $1-$5 of gas.`,
        `Reinvest each payout or interest credit straight back into the same asset for the full run; a reinvestment record is the activity history an RWA launch can actually verify. Ten minutes per payout.`,
        record,
        exit,
      ];
    case 'Risk Curators':
    case 'Onchain Capital Allocator':
      return [
        setup,
        `Deposit ${budget} into a vault curated by ${p.name} on ${chainA} - pick the vault whose underlying markets you understand, not the one with the highest advertised yield. One approval plus one deposit, about $0.30-$3 of gas on a layer-2.`,
        `Hold the position untouched for ${weeks}: curator vaults reward duration, and churning between vaults costs gas while resetting the clock that matters. Check the vault's allocations monthly, 10 minutes.`,
        `At the halfway mark, add a second, smaller deposit of ${money(tier.low)} to a different ${p.name} vault on ${chainB ?? chainA}, so your record covers two curations rather than one lucky pick. One more deposit fee.`,
        record,
        exit,
      ];
    case 'Basis Trading':
      return [
        setup,
        `Deposit ${budget} of stablecoins into ${p.name}'s basis vault on ${chainA} and hold for the full ${weeks}; the strategy is delta-neutral by design, so your farming cost is the opportunity cost of the capital, not directional risk. One deposit, about $0.30-$3 of gas.`,
        `Do not chase the headline rate: check the vault's reported yield monthly and stay only while it beats a plain stablecoin lending rate by at least 2 points, so the position pays its own way while you farm. Ten minutes a month.`,
        `Add a second tranche of ${money(tier.low)} at week 4 if the first has run cleanly, doubling the recorded balance history without doubling your risk in week 1. One more deposit.`,
        record,
        exit,
      ];
    case 'Chain':
      return [
        setup,
        `Bridge ${budget} to ${p.name} in week 1 and keep a balance there for ${weeks}: a chain's own launch counts wallets that hold and transact natively, not wallets that bridge in and out in a day. Bridge fees run $1-$15 depending on the route.`,
        `Use two or three of the chain's native applications every week - a swap, a lending deposit, a name or NFT mint - at $20-$100 a time, so your address builds a real on-chain history on ${p.name}. About 30 minutes a week, a few dollars of gas.`,
        `Pay gas, stake or provide liquidity only in amounts you can leave for the whole ${weeks}; small and steady beats large and brief on a young chain's records.`,
        record,
        exit,
      ];
    default:
      return [
        setup,
        `Use ${p.name}'s core product on ${chainA} at least once a week for ${weeks}, with real transactions of $50-$300 rather than dust: a launch allocation can only reward activity it can measure, and measured activity starts above the dust line. Budget $20-$60 total for gas over the run.`,
        `Grow the position in steps: start at ${money(tier.low)}, and add a similar amount every 2 weeks while the protocol's TVL holds or grows, so your history shows commitment across the whole period rather than one early spike.`,
        `Take part in whatever the team can see - governance votes, public testnets, feedback forms, community calls - at least twice during the ${weeks}; visible, dated participation is the cheapest signal to give and the hardest to fake later. One hour a month.`,
        record,
        exit,
      ];
  }
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The board, the live set and the summary figures, built in one pass. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const peers = peerMultiples(snapshot, model);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  const watchlist = new Set(snapshot.watchlist);
  // The watchlist is the floor: every slug on it is ranked, whatever the filters below would say.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other rankable pre-token protocol in the snapshot, however small.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }
  const scored = [...chosen.values()].map((p) => ({ p, ...impliedValue(p, snapshot.as_of, peers, model) }));
  scored.sort(
    (a, b) => b.implied - a.implied || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0),
  );
  const board: BoardRow[] = scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    listed_at: s.p.listed_at,
    age_days: s.age,
    on_watchlist: watchlist.has(s.p.slug),
    implied_value_usd: s.implied,
    model: {
      peer_multiple: Number(s.peerMultiple.toFixed(4)),
      peer_sample: s.peerSample,
      momentum_multiplier: Number(s.momentumMult.toFixed(4)),
      seasoning_multiplier: Number(s.seasoningMult.toFixed(4)),
    },
    farm_steps: farmPlan(s.p),
  }));
  const live: LiveRow[] = snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.tvl_usd > 0)
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0))
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd!,
      change_7d: p.change_7d,
      mcap_tvl: Number(((p.mcap_usd ?? 0) / p.tvl_usd).toFixed(3)),
    }));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: board.filter((r) => !r.on_watchlist).length,
    live_size: live.length,
    global_multiple: Number(peers.global.toFixed(4)),
    rows: board.map((r) => ({
      rank: r.rank,
      slug: r.slug,
      name: r.name,
      category: r.category,
      chains: r.chains,
      tvl_usd: r.tvl_usd,
      change_7d: r.change_7d,
      listed_at: r.listed_at,
      age_days: r.age_days,
      on_watchlist: r.on_watchlist,
      implied_value_usd: r.implied_value_usd,
      peer_multiple: r.model.peer_multiple,
      peer_sample: r.model.peer_sample,
      momentum_multiplier: r.model.momentum_multiplier,
      seasoning_multiplier: r.model.seasoning_multiplier,
      farm_steps: r.farm_steps,
    })),
    live,
  };
  return { board, radar };
}

/** The gate's own checks, restated: a string naming the first problem, or null when the board passes. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board holds ${board.length} rows, outside 100-4000`;
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  let previous = Number.POSITIVE_INFINITY;
  let allSame = true;
  for (let i = 0; i < board.length; i++) {
    const row = board[i]!;
    if (row.rank !== i + 1) return `row ${i} carries rank ${row.rank}`;
    if (!known.has(row.slug)) return `row ${row.rank} names unknown slug ${row.slug}`;
    if (seen.has(row.slug)) return `slug ${row.slug} appears twice`;
    seen.add(row.slug);
    if (row.name.trim() === '') return `row ${row.rank} has an empty name`;
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0 || row.implied_value_usd > 100_000_000_000_000) {
      return `row ${row.rank} has implied value ${row.implied_value_usd}`;
    }
    if (row.implied_value_usd > previous) return `implied value rises at rank ${row.rank}`;
    if (row.implied_value_usd !== board[0]!.implied_value_usd) allSame = false;
    previous = row.implied_value_usd;
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) return `row ${row.rank} holds ${row.farm_steps.length} farm steps`;
    for (const step of row.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `row ${row.rank} has a farm step of ${len} characters`;
    }
  }
  if (allSame && board.length > 1) return 'every implied value is the same: the board ranks nothing';
  for (const slug of snapshot.watchlist) {
    if (!seen.has(slug)) return `watchlist slug ${slug} is missing from the board`;
  }
  const bytes = Buffer.byteLength(JSON.stringify({ rows: board }), 'utf8');
  if (bytes > 8 * 1024 * 1024) return `board.json would be ${bytes} bytes, past 8 MiB`;
  return null;
}

/** The dashboard's data as a script the page loads: no network, no fetch, just the board. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}
