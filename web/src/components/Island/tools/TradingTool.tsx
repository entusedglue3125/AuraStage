import React, { useEffect, useId, useState } from 'react';
import {
  ExternalLink,
  EyeOff,
  KeyRound,
  RefreshCw,
  Search,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  notchApi,
  type EdgrapiAccount,
  type EdgrapiCacheEntry,
  type EdgrapiView,
  type TradingChartData,
  type TradingChartPoint,
  type TradingChartRange,
  type TradingProvider,
  type TradingSummary,
} from '../../../services/notchApi';
import { getContrastingInk } from '../../../services/typography';
import type { ColorPalette } from '../../../types/aurastage';

type PanelTab = 'charts' | EdgrapiView;

const QUICK_TICKERS = ['NVDA', 'AAPL', 'MSFT', 'TSLA'];

const CHART_RANGES: Array<{ id: TradingChartRange; label: string }> = [
  { id: '1d', label: '1D' },
  { id: '5d', label: '5D' },
  { id: '1mo', label: '1M' },
  { id: '3mo', label: '3M' },
];

const PANEL_TABS: Array<{ id: PanelTab; label: string }> = [
  { id: 'charts', label: 'Charts' },
  { id: 'congress', label: 'Congress' },
  { id: 'insider', label: 'Insider' },
  { id: 'ticker', label: 'Ticker' },
  { id: 'events', label: '8-K' },
];

interface MiniStockChartProps {
  points: TradingChartPoint[];
  color: string;
  previousClose?: number;
  width?: number;
  height?: number;
  interactive?: boolean;
  onHover?: (point: TradingChartPoint | null) => void;
}

function MiniStockChart({
  points,
  color,
  previousClose,
  width = 160,
  height = 40,
  interactive = false,
  onHover,
}: MiniStockChartProps) {
  const rawId = useId();
  const gradId = `msc-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (points.length < 2) {
    return (
      <div
        style={{ width, height }}
        className="shrink-0 rounded-lg bg-white/[0.04] flex items-center justify-center text-[9px] text-white/30"
      >
        —
      </div>
    );
  }

  const padX = 3;
  const padY = 4;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const vals = points.map(p => p.v);
  let minVal = Math.min(...vals);
  let maxVal = Math.max(...vals);
  if (previousClose != null && Number.isFinite(previousClose)) {
    const span0 = Math.max(0.01, maxVal - minVal);
    if (previousClose >= minVal - span0 * 0.35 && previousClose <= maxVal + span0 * 0.35) {
      minVal = Math.min(minVal, previousClose);
      maxVal = Math.max(maxVal, previousClose);
    }
  }
  const isFlat = maxVal - minVal < 1e-6;
  const span = isFlat ? 1 : maxVal - minVal;

  const toX = (i: number) => padX + (i / (points.length - 1)) * innerW;
  const toY = (v: number) => (isFlat ? height / 2 : padY + innerH - ((v - minVal) / span) * innerH);

  const coords = points.map((p, i) => ({ x: toX(i), y: toY(p.v) }));
  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${(height - 1).toFixed(1)} L${coords[0].x.toFixed(1)},${(height - 1).toFixed(1)} Z`;

  const showBaseline =
    previousClose != null &&
    Number.isFinite(previousClose) &&
    !isFlat &&
    previousClose >= minVal &&
    previousClose <= maxVal;
  const baselineY = showBaseline ? toY(previousClose!) : 0;

  const last = coords[coords.length - 1];
  const activeIdx = hoverIdx != null && hoverIdx >= 0 && hoverIdx < coords.length ? hoverIdx : null;
  const activeCoord = activeIdx != null ? coords[activeIdx] : last;

  const handleMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!interactive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const idx = Math.max(0, Math.min(points.length - 1, Math.round(relX * (points.length - 1))));
    setHoverIdx(idx);
    onHover?.(points[idx]);
  };

  const handleLeave = () => {
    if (!interactive) return;
    setHoverIdx(null);
    onHover?.(null);
  };

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={`shrink-0 overflow-visible ${interactive ? 'cursor-crosshair' : ''}`}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.30" />
          <stop offset="100%" stopColor={color} stopOpacity="0.01" />
        </linearGradient>
      </defs>
      {showBaseline && (
        <line
          x1={padX}
          y1={baselineY}
          x2={width - padX}
          y2={baselineY}
          stroke="rgba(255,255,255,0.18)"
          strokeWidth="1"
          strokeDasharray="2 3"
        />
      )}
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path d={linePath} fill="none" stroke={color} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      {activeIdx != null && (
        <line
          x1={activeCoord.x}
          y1={padY - 2}
          x2={activeCoord.x}
          y2={height - 1}
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1"
          strokeDasharray="2 2"
        />
      )}
      <circle cx={activeCoord.x} cy={activeCoord.y} r="4.5" fill={color} fillOpacity="0.22" />
      <circle cx={activeCoord.x} cy={activeCoord.y} r="2.2" fill={color} />
    </svg>
  );
}

function AreaSparkline({ values, color }: { values: number[]; color: string }) {
  const pts: TradingChartPoint[] = values.map((v, i) => ({ t: i, v }));
  return <MiniStockChart points={pts} color={color} width={140} height={32} />;
}

function fmtUsdCompact(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}$${Math.round(abs / 1_000)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

function fmtRange(low: number | null, high: number | null): string {
  if (low == null && high == null) return '—';
  if (low != null && high != null) return `${fmtUsdCompact(low)}–${fmtUsdCompact(high)}`;
  return fmtUsdCompact(low ?? high);
}

function fmtPct(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${(value * 100).toFixed(1)}%`;
}

function fmtNum(value: number | null | undefined, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return value.toFixed(digits);
}

function fmtPointTime(tsMs: number, range: TradingChartRange): string {
  const d = new Date(tsMs);
  if (range === '1d') {
    return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function fetchButtonLabel(view: EdgrapiView, ticker: string): string {
  const clean = ticker.trim().toUpperCase();
  if (view === 'congress') return clean ? `Load ${clean} Congress · 2 cr` : 'Load Congress Trades · 2 cr';
  if (view === 'insider') return clean ? `Load ${clean} Insider · 5 cr` : 'Load Insider Buys · 5 cr';
  if (view === 'events') return clean ? `Load ${clean} 8-K · 2 cr` : 'Load 8-K Filings · 2 cr';
  return clean ? `Analyze ${clean} · 1–4 cr` : 'Enter Ticker Above';
}

export const TradingTool: React.FC<{ palette: ColorPalette; presentationMode?: boolean }> = ({
  palette,
  presentationMode = false,
}) => {
  const [summary, setSummary] = useState<TradingSummary | null>(null);
  const [showSetup, setShowSetup] = useState(false);
  const [provider, setProvider] = useState<TradingProvider>('edgrapi');
  const [apiKey, setApiKey] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [mode, setMode] = useState<'live' | 'demo'>('demo');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Edgrapi & mini-chart state
  const [activeTab, setActiveTab] = useState<PanelTab>('charts');
  const [tickerInput, setTickerInput] = useState('');
  const [activeTicker, setActiveTicker] = useState('');
  const [entries, setEntries] = useState<Record<string, EdgrapiCacheEntry>>({});
  const [account, setAccount] = useState<EdgrapiAccount | null>(null);

  // Yahoo Finance mini-graph state (0 Edgrapi credits)
  const [chartRange, setChartRange] = useState<TradingChartRange>('1mo');
  const [tickerChart, setTickerChart] = useState<TradingChartData | null>(null);
  const [tickerChartLoading, setTickerChartLoading] = useState(false);
  const [tickerChartError, setTickerChartError] = useState<string | null>(null);
  const [hoverPoint, setHoverPoint] = useState<TradingChartPoint | null>(null);
  const [watchlistCharts, setWatchlistCharts] = useState<TradingChartData[]>([]);
  const [watchlistLoading, setWatchlistLoading] = useState(false);
  const [watchlistReloadKey, setWatchlistReloadKey] = useState(0);

  const accentInk = getContrastingInk(palette.accent);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const s = await notchApi.getTradingSummary();
      if (s) {
        setSummary(s);
        setMode(s.mode);
        setProvider(s.provider || 'trading212');
        if (s.edgrapi) {
          const cachedEntries = s.edgrapi.entries || {};
          setEntries(cachedEntries);
          setAccount(s.edgrapi.account || null);
          if (Object.keys(cachedEntries).length > 0 && s.edgrapi.lastView) {
            setActiveTab(s.edgrapi.lastView);
          } else {
            setActiveTab('charts');
          }
          if (s.edgrapi.lastTicker) {
            setActiveTicker(s.edgrapi.lastTicker);
            setTickerInput(s.edgrapi.lastTicker);
          }
        }
        if (s.error) setError(s.error);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load trading data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  // Load live mini-graph whenever activeTicker or chartRange changes (0 Edgrapi credits)
  useEffect(() => {
    if (presentationMode || summary?.provider !== 'edgrapi' || !activeTicker) {
      setTickerChart(null);
      setTickerChartError(null);
      setHoverPoint(null);
      return;
    }
    let alive = true;
    setTickerChartLoading(true);
    setTickerChartError(null);
    setHoverPoint(null);
    void notchApi
      .getTradingChart(activeTicker, chartRange)
      .then(data => {
        if (!alive) return;
        setTickerChart(data);
      })
      .catch(err => {
        if (!alive) return;
        setTickerChart(null);
        setTickerChartError(err instanceof Error ? err.message : 'Chart unavailable');
      })
      .finally(() => {
        if (alive) setTickerChartLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [activeTicker, chartRange, presentationMode, summary?.provider, watchlistReloadKey]);

  // Load watchlist mini-graphs on Charts tab (0 Edgrapi credits)
  useEffect(() => {
    if (presentationMode || summary?.provider !== 'edgrapi' || activeTab !== 'charts') return;
    let alive = true;
    setWatchlistLoading(true);
    void notchApi
      .getTradingWatchlistCharts(QUICK_TICKERS, chartRange)
      .then(list => {
        if (alive) setWatchlistCharts(list);
      })
      .finally(() => {
        if (alive) setWatchlistLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [activeTab, chartRange, presentationMode, summary?.provider, watchlistReloadKey]);

  if (presentationMode) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center gap-1.5 text-white/60">
        <EyeOff className="w-6 h-6 text-amber-300" />
        <p className="text-xs font-semibold text-white">Market &amp; portfolio hidden in Presentation Mode</p>
        <p className="text-[10.5px] text-white/45">Balances and trading data are redacted while presenting.</p>
      </div>
    );
  }

  const runEdgrapiQuery = async (view: EdgrapiView, ticker: string, force = false) => {
    const clean = ticker.toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 12);
    if (view === 'ticker' && !clean) {
      setError('Enter a stock ticker (e.g. AAPL, NVDA)');
      return;
    }
    setActiveTab(view);
    setActiveTicker(clean);
    setTickerInput(clean);
    setLoading(true);
    setError(null);
    try {
      const res = await notchApi.queryEdgrapi({ view, ticker: clean, force });
      const key = `${res.view}:${res.ticker || 'MARKET'}`;
      setEntries(prev => ({ ...prev, [key]: res }));
      if (res.account) setAccount(res.account);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Edgrapi query failed');
    } finally {
      setLoading(false);
    }
  };

  const handleApiKeyChange = (val: string) => {
    setApiKey(val);
    if (val.trim().startsWith('edgr_')) {
      setProvider('edgrapi');
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedKey = apiKey.trim();
    const resolvedProvider: TradingProvider = trimmedKey.startsWith('edgr_') ? 'edgrapi' : provider;
    await notchApi.saveTradingConfig({
      provider: resolvedProvider,
      apiKey: trimmedKey || undefined,
      apiSecret: resolvedProvider === 'trading212' ? apiSecret.trim() || undefined : '',
      mode: resolvedProvider === 'edgrapi' ? 'live' : mode,
    });
    setApiKey('');
    setApiSecret('');
    setShowSetup(false);
    void load();
  };

  if (showSetup || (summary && !summary.configured)) {
    return (
      <form onSubmit={save} className="flex-1 min-h-0 flex flex-col justify-between gap-2 pt-2 text-[11px]">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-white">
              {provider === 'edgrapi' ? 'Edgrapi Market Intel' : 'Trading 212 (Read-Only)'}
            </p>
            <div className="flex gap-1">
              {([
                { id: 'edgrapi', label: 'Edgrapi' },
                { id: 'trading212', label: 'T212' },
              ] as const).map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setProvider(p.id)}
                  className={`px-2 py-0.5 rounded-full font-bold text-[9.5px] transition-colors ${
                    provider === p.id ? 'bg-white/20 text-white' : 'bg-white/5 text-white/50 hover:text-white/75'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {provider === 'edgrapi' ? (
            <>
              <p className="text-[10px] text-white/50">
                SEC EDGAR filings, Form 4 insider buys &amp; Congress trades via edgrapi.com.
              </p>
              <input
                type="password"
                value={apiKey}
                onChange={e => handleApiKeyChange(e.target.value)}
                placeholder="edgr_... API Key"
                className="w-full px-2.5 py-1.5 rounded-xl bg-white/[0.08] border border-white/15 text-white outline-none"
              />
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] text-white/50 truncate">
                  Read-only Trading 212 API key &amp; secret.
                </p>
                <div className="flex gap-1 shrink-0">
                  {(['demo', 'live'] as const).map(m => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMode(m)}
                      className={`px-1.5 py-0.5 rounded-full uppercase font-bold text-[9px] ${
                        mode === m ? 'bg-white/20 text-white' : 'bg-white/5 text-white/50'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="password"
                value={apiKey}
                onChange={e => handleApiKeyChange(e.target.value)}
                placeholder="API Key"
                className="w-full px-2.5 py-1.5 rounded-xl bg-white/[0.08] border border-white/15 text-white outline-none"
              />
              <input
                type="password"
                value={apiSecret}
                onChange={e => setApiSecret(e.target.value)}
                placeholder="API Secret (optional for legacy keys)"
                className="w-full px-2.5 py-1.5 rounded-xl bg-white/[0.08] border border-white/15 text-white outline-none"
              />
            </>
          )}
        </div>
        <div className="flex justify-between items-center">
          {summary?.configured && (
            <button
              type="button"
              onClick={async () => {
                await notchApi.saveTradingConfig({ clear: true });
                setEntries({});
                setAccount(null);
                setTickerChart(null);
                setShowSetup(false);
                void load();
              }}
              className="text-red-300 hover:text-red-200 text-[10.5px]"
            >
              Disconnect
            </button>
          )}
          <div className="flex gap-1.5 ml-auto">
            {summary?.configured && (
              <button type="button" onClick={() => setShowSetup(false)} className="px-3 py-1 rounded-xl bg-white/10 text-white/75">
                Cancel
              </button>
            )}
            <button type="submit" className="px-3 py-1 rounded-xl font-bold" style={{ backgroundColor: palette.accent, color: accentInk }}>
              Connect
            </button>
          </div>
        </div>
      </form>
    );
  }

  // ── Edgrapi Market & Live Charts View ──────────────────────────────────────
  if (summary?.provider === 'edgrapi') {
    const isChartsTab = activeTab === 'charts';
    const edgrapiView: EdgrapiView = isChartsTab ? 'congress' : activeTab;
    const cacheKey = `${edgrapiView}:${activeTicker || 'MARKET'}`;
    const entry = isChartsTab ? undefined : entries[cacheKey];

    const handleRefresh = () => {
      setWatchlistReloadKey(k => k + 1);
      if (!isChartsTab && entry) {
        void runEdgrapiQuery(edgrapiView, activeTicker, true);
      } else {
        void load();
      }
    };

    const handleSearchSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      const cleaned = tickerInput.toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 12);
      setActiveTicker(cleaned);
      setTickerInput(cleaned);
      setError(null);
      if (!isChartsTab && cleaned) {
        void runEdgrapiQuery(edgrapiView, cleaned, false);
      }
    };

    const renderFeaturedChart = () => {
      if (!activeTicker) return null;
      const positive = (tickerChart?.change ?? 0) >= 0;
      const chartColor = positive ? '#22c55e' : '#ef4444';
      const displayPrice = hoverPoint ? hoverPoint.v : tickerChart?.price;
      const displaySub = hoverPoint
        ? fmtPointTime(hoverPoint.t, chartRange)
        : tickerChart
          ? `${positive ? '+' : ''}${tickerChart.change.toFixed(2)} (${positive ? '+' : ''}${tickerChart.changePct.toFixed(2)}%)`
          : tickerChartError || (tickerChartLoading ? 'Loading chart...' : '—');

      return (
        <div className="shrink-0 flex items-center justify-between gap-2.5 px-2.5 py-1.5 rounded-xl bg-white/[0.06] border border-white/10">
          <div className="min-w-0 flex flex-col gap-0.5">
            <div className="flex items-baseline gap-1.5">
              <span className="text-[11px] font-bold text-white">{activeTicker}</span>
              <span className="text-sm font-bold text-white tabular-nums leading-none">
                {displayPrice != null ? `$${displayPrice.toFixed(2)}` : '—'}
              </span>
            </div>
            <span
              className="text-[9.5px] font-semibold tabular-nums truncate"
              style={{ color: hoverPoint ? 'rgba(255,255,255,0.7)' : tickerChart ? chartColor : 'rgba(255,255,255,0.45)' }}
            >
              {displaySub}
            </span>
            <div className="flex items-center gap-0.5 mt-0.5">
              {CHART_RANGES.map(r => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setChartRange(r.id)}
                  className={`px-1.5 py-0.2 rounded text-[8.5px] font-bold transition-colors ${
                    chartRange === r.id ? 'bg-white/20 text-white' : 'text-white/40 hover:text-white/75'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col items-end shrink-0">
            {tickerChart ? (
              <>
                <MiniStockChart
                  points={tickerChart.points}
                  color={chartColor}
                  previousClose={tickerChart.previousClose}
                  width={172}
                  height={38}
                  interactive
                  onHover={setHoverPoint}
                />
                <div className="flex items-center justify-between w-[172px] text-[8.5px] text-white/35 tabular-nums mt-0.5">
                  <span>L ${tickerChart.low.toFixed(2)}</span>
                  <span>H ${tickerChart.high.toFixed(2)}</span>
                </div>
              </>
            ) : (
              <div className="w-[172px] h-[44px] rounded-lg bg-white/[0.04] flex items-center justify-center text-[9.5px] text-white/35">
                {tickerChartLoading ? 'Loading…' : tickerChartError || 'No chart'}
              </div>
            )}
          </div>
        </div>
      );
    };

    const renderBody = () => {
      if (isChartsTab) {
        if (watchlistLoading && watchlistCharts.length === 0) {
          return <p className="text-[10.5px] text-white/45 text-center py-6">Loading live mini-graphs...</p>;
        }
        if (watchlistCharts.length === 0) {
          return <p className="text-[10.5px] text-white/45 text-center py-6">No live charts available right now.</p>;
        }
        return (
          <>
            {!activeTicker && (
              <div className="flex items-center justify-between px-1 pb-0.5">
                <span className="text-[9.5px] text-white/45 font-medium">Live Watchlist · 0 cr</span>
                <div className="flex items-center gap-0.5">
                  {CHART_RANGES.map(r => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setChartRange(r.id)}
                      className={`px-1.5 py-0.2 rounded text-[8.5px] font-bold transition-colors ${
                        chartRange === r.id ? 'bg-white/20 text-white' : 'text-white/40 hover:text-white/75'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {watchlistCharts.map(item => {
              const pos = item.change >= 0;
              const col = pos ? '#22c55e' : '#ef4444';
              const isSelected = activeTicker === item.ticker;
              return (
                <button
                  key={item.ticker}
                  type="button"
                  onClick={() => {
                    setActiveTicker(item.ticker);
                    setTickerInput(item.ticker);
                  }}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl border text-left transition-colors ${
                    isSelected
                      ? 'bg-white/[0.11] border-white/20'
                      : 'bg-white/[0.06] hover:bg-white/[0.09] border-white/10'
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] font-bold text-white leading-none">{item.ticker}</p>
                    <p className="text-[9.5px] text-white/45 truncate mt-0.5">{item.name}</p>
                  </div>
                  <MiniStockChart
                    points={item.points}
                    color={col}
                    previousClose={item.previousClose}
                    width={112}
                    height={26}
                  />
                  <div className="w-[62px] text-right shrink-0">
                    <p className="text-[11px] font-bold text-white tabular-nums leading-none">
                      ${item.price.toFixed(2)}
                    </p>
                    <p className="text-[9px] font-semibold tabular-nums mt-0.5" style={{ color: col }}>
                      {pos ? '+' : ''}{item.changePct.toFixed(2)}%
                    </p>
                  </div>
                </button>
              );
            })}
          </>
        );
      }

      if (!entry) {
        const disabled = edgrapiView === 'ticker' && !tickerInput.trim();
        return (
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-2 py-2">
            <div className="flex flex-wrap justify-center gap-1">
              {QUICK_TICKERS.map(sym => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => void runEdgrapiQuery(edgrapiView, sym, false)}
                  className="px-2 py-0.5 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-[10px] font-bold text-white/85 transition-colors"
                >
                  {sym}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={loading || disabled}
              onClick={() => void runEdgrapiQuery(edgrapiView, tickerInput || activeTicker, false)}
              className="px-3.5 py-1.5 rounded-xl text-[10.5px] font-bold transition-opacity disabled:opacity-45"
              style={{ backgroundColor: palette.accent, color: accentInk }}
            >
              {loading ? 'Loading...' : fetchButtonLabel(edgrapiView, tickerInput || activeTicker)}
            </button>
          </div>
        );
      }

      if (edgrapiView === 'congress') {
        const trades = entry.data.trades || [];
        if (trades.length === 0) {
          return <p className="text-[10.5px] text-white/45 text-center py-4">No congressional trades found.</p>;
        }
        return trades.map((t, idx) => {
          const isBuy = t.action.includes('buy') || t.action.includes('purchase');
          return (
            <div key={`${t.member}-${t.ticker}-${idx}`} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.06] text-[10.5px]">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (t.ticker) {
                        setActiveTicker(t.ticker.toUpperCase());
                        setTickerInput(t.ticker.toUpperCase());
                      }
                    }}
                    className="font-bold text-white hover:underline shrink-0"
                  >
                    {t.ticker || '—'}
                  </button>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[8.5px] font-bold uppercase ${
                      isBuy ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'
                    }`}
                  >
                    {t.action || 'trade'}
                  </span>
                  <span className="text-[9.5px] text-white/45 tabular-nums truncate">{t.transactionDate || t.disclosedDate}</span>
                </div>
                <p className="text-[9.5px] text-white/60 truncate">
                  {t.member}
                  {t.stateDistrict ? ` · ${t.stateDistrict}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="font-semibold text-white/90 tabular-nums text-[10px]">{fmtRange(t.amountLow, t.amountHigh)}</span>
                {t.url && (
                  <a href={t.url} target="_blank" rel="noreferrer" className="text-white/45 hover:text-white" title="Open filing">
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          );
        });
      }

      if (edgrapiView === 'insider') {
        const items = entry.data.items || [];
        if (items.length === 0) {
          return <p className="text-[10.5px] text-white/45 text-center py-4">No insider transactions found.</p>;
        }
        return items.map((it, idx) => {
          const isBuy = it.code.toUpperCase() === 'P';
          return (
            <div key={`${it.ticker}-${it.owner}-${idx}`} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.06] text-[10.5px]">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (it.ticker) {
                        setActiveTicker(it.ticker.toUpperCase());
                        setTickerInput(it.ticker.toUpperCase());
                      }
                    }}
                    className="font-bold text-white hover:underline shrink-0"
                  >
                    {it.ticker || '—'}
                  </button>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[8.5px] font-bold uppercase ${
                      isBuy ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'
                    }`}
                  >
                    {it.code || '—'}
                  </span>
                  {it.plan10b51 && <span className="text-[8.5px] text-amber-300/80">10b5-1</span>}
                  <span className="text-[9.5px] text-white/45 tabular-nums truncate">{it.filed}</span>
                </div>
                <p className="text-[9.5px] text-white/60 truncate">
                  {it.owner}
                  {it.role ? ` · ${it.role}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className={`font-semibold tabular-nums text-[10px] ${isBuy ? 'text-emerald-300' : 'text-red-300'}`}>
                  {fmtUsdCompact(it.value)}
                </span>
                {it.url && (
                  <a href={it.url} target="_blank" rel="noreferrer" className="text-white/45 hover:text-white" title="Open Form 4">
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          );
        });
      }

      if (edgrapiView === 'ticker') {
        const company = entry.data.company;
        const ratios = entry.data.ratios;
        if (!company) {
          return <p className="text-[10.5px] text-white/45 text-center py-4">No company profile found.</p>;
        }
        const zone = String(ratios?.altmanZone || '').toLowerCase();
        const zoneClass =
          zone === 'safe'
            ? 'bg-emerald-500/20 text-emerald-300'
            : zone === 'grey'
              ? 'bg-amber-500/20 text-amber-300'
              : zone
                ? 'bg-red-500/20 text-red-300'
                : 'bg-white/10 text-white/60';
        const metrics: Array<{ label: string; value: string }> = ratios
          ? [
              { label: 'Gross Margin', value: fmtPct(ratios.grossMargin) },
              { label: 'Op Margin', value: fmtPct(ratios.operatingMargin) },
              { label: 'Net Margin', value: fmtPct(ratios.netMargin) },
              { label: 'ROE', value: fmtPct(ratios.roe) },
              { label: 'YoY Growth', value: fmtPct(ratios.revenueGrowthYoy) },
              { label: 'Debt / Eq', value: fmtNum(ratios.debtToEquity) },
              { label: 'Current Ratio', value: fmtNum(ratios.currentRatio) },
              { label: 'EPS (Diluted)', value: ratios.epsDiluted != null ? `$${fmtNum(ratios.epsDiluted)}` : '—' },
            ]
          : [];
        return (
          <div className="space-y-1.5">
            <div className="px-2.5 py-2 rounded-xl bg-white/[0.07] border border-white/10">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-white truncate">
                  {company.name} <span className="text-white/55 font-semibold">({company.ticker})</span>
                </p>
                {company.exchanges[0] && (
                  <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-full bg-white/12 text-white/75 shrink-0">
                    {company.exchanges[0]}
                  </span>
                )}
              </div>
              <p className="text-[9.5px] text-white/50 truncate mt-0.5">
                {company.sic || `CIK ${company.cik}`}
                {ratios?.period ? ` · FY ${ratios.period}` : ''}
              </p>
            </div>
            {ratios ? (
              <>
                <div className="grid grid-cols-2 gap-1">
                  {metrics.map(m => (
                    <div key={m.label} className="flex items-center justify-between px-2 py-1 rounded-lg bg-white/[0.05] text-[10px]">
                      <span className="text-white/50">{m.label}</span>
                      <span className="font-semibold text-white tabular-nums">{m.value}</span>
                    </div>
                  ))}
                </div>
                {ratios.altmanZ != null && (
                  <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white/[0.06] text-[10px]">
                    <span className="text-white/60">Altman Z&Prime;</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-white tabular-nums">{fmtNum(ratios.altmanZ)}</span>
                      {ratios.altmanZone && (
                        <span className={`px-1.5 py-0.2 rounded-full text-[8.5px] font-bold uppercase ${zoneClass}`}>
                          {ratios.altmanZone}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <p className="text-[10px] text-white/45 text-center py-2">Financial ratios unavailable for this ticker.</p>
            )}
          </div>
        );
      }

      // 8-K events
      const events = entry.data.events || [];
      if (events.length === 0) {
        return <p className="text-[10.5px] text-white/45 text-center py-4">No recent 8-K filings found.</p>;
      }
      return events.map((ev, idx) => (
        <div key={`${ev.ticker}-${ev.filed}-${idx}`} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/[0.06] text-[10.5px]">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-white shrink-0">{ev.ticker || ev.form}</span>
              {ev.notable && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-300 text-[8.5px] font-bold uppercase">
                  Notable
                </span>
              )}
              <span className="text-[9.5px] text-white/45 tabular-nums truncate">{ev.filed}</span>
            </div>
            <p className="text-[9.5px] text-white/60 truncate">
              {ev.items.length > 0
                ? ev.items.map(i => `${i.code} ${i.label}`).join(' · ')
                : ev.company || ev.form}
            </p>
          </div>
          {ev.url && (
            <a href={ev.url} target="_blank" rel="noreferrer" className="text-white/45 hover:text-white shrink-0" title="Open SEC filing">
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      ));
    };

    return (
      <div className="flex-1 min-h-0 flex flex-col gap-1.5 pt-1.5">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[11px] font-bold text-white tracking-wide">EDGRAPI</span>
            {account && (
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-white/12 text-white/80 tabular-nums shrink-0">
                {account.creditsRemaining}/{account.creditsGranted} cr · {account.plan}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button type="button" onClick={handleRefresh} className="p-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-white/70" title="Refresh">
              <RefreshCw className={`w-3.5 h-3.5 ${loading || tickerChartLoading || watchlistLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => {
                setProvider('edgrapi');
                setShowSetup(true);
              }}
              className="p-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-white/70"
              title="API Settings"
            >
              <KeyRound className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* View switcher + ticker search */}
        <div className="flex items-center gap-1.5">
          <div className="flex gap-0.5 bg-white/[0.06] p-0.5 rounded-xl shrink-0">
            {PANEL_TABS.map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setError(null);
                }}
                className={`px-1.5 py-0.5 rounded-lg text-[9.5px] font-bold transition-colors ${
                  activeTab === tab.id ? 'bg-white/20 text-white' : 'text-white/50 hover:text-white/80'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSearchSubmit} className="flex-1 min-w-0 flex items-center gap-1 bg-white/[0.07] border border-white/10 rounded-xl px-2 py-0.5">
            <input
              type="text"
              value={tickerInput}
              onChange={e => setTickerInput(e.target.value.toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 12))}
              placeholder="Ticker..."
              className="w-full min-w-0 bg-transparent text-[10px] font-semibold text-white placeholder-white/35 outline-none uppercase"
            />
            {tickerInput && (
              <button
                type="button"
                onClick={() => {
                  setTickerInput('');
                  setActiveTicker('');
                  setError(null);
                }}
                className="text-white/40 hover:text-white/80 shrink-0"
                title="Clear ticker"
              >
                <X className="w-3 h-3" />
              </button>
            )}
            <button type="submit" className="text-white/60 hover:text-white shrink-0" title="Search">
              <Search className="w-3 h-3" />
            </button>
          </form>
        </div>

        {error && <p className="text-[10px] text-red-300 truncate">{error}</p>}

        {renderFeaturedChart()}

        <div className="flex-1 min-h-0 overflow-y-auto modal-scrollbar space-y-1 pr-0.5 flex flex-col">
          {renderBody()}
        </div>
      </div>
    );
  }

  // ── Trading 212 Read-Only Portfolio View ───────────────────────────────────
  const positive = (summary?.ppl ?? 0) >= 0;
  const pnlColor = positive ? '#22c55e' : '#ef4444';

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2 pt-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-2xl font-bold text-white tabular-nums leading-none">
              ${(summary?.total ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-full bg-white/12 text-white/70">
              {summary?.mode || 'demo'}
            </span>
          </div>
          <div className="flex items-center gap-1 mt-1 text-[11px] font-semibold tabular-nums" style={{ color: pnlColor }}>
            {positive ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
            <span>
              {positive ? '+' : ''}${(summary?.ppl ?? 0).toFixed(2)} ({positive ? '+' : ''}{(summary?.pplPct ?? 0).toFixed(2)}%)
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {summary && summary.history.length > 1 && (
            <AreaSparkline values={summary.history.map(h => h.total)} color={pnlColor} />
          )}
          <button type="button" onClick={load} className="p-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-white/70" title="Refresh">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => {
              setProvider('trading212');
              setShowSetup(true);
            }}
            className="p-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-white/70"
            title="API Settings"
          >
            <KeyRound className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {summary?.error && <p className="text-[10.5px] text-red-300 truncate">{summary.error}</p>}

      <div className="flex-1 min-h-0 overflow-y-auto modal-scrollbar space-y-1 pr-0.5">
        {(summary?.positions || []).map(p => (
          <div key={p.ticker} className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white/[0.06] text-[11px]">
            <div className="min-w-0">
              <p className="font-bold text-white truncate">{p.ticker}</p>
              <p className="text-[9.5px] text-white/45 tabular-nums">{p.quantity.toFixed(2)} shares @ ${p.currentPrice.toFixed(2)}</p>
            </div>
            <span className="font-semibold tabular-nums" style={{ color: p.ppl >= 0 ? '#22c55e' : '#ef4444' }}>
              {p.ppl >= 0 ? '+' : ''}${p.ppl.toFixed(2)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
