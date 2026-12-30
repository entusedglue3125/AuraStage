import React, { useEffect, useState } from 'react';
import { Cloud, CloudRain, CloudSun, Droplets, MapPin, Search, Sun, Wind, X } from 'lucide-react';
import { notchApi, type CityResult, type EnhancedWeather } from '../../../services/notchApi';
import type { AuraStageMotionSettings } from '../../../types/aurastage';

interface WeatherToolProps {
  settings: AuraStageMotionSettings;
  onUpdateSettings?: (next: AuraStageMotionSettings) => void;
  onWeatherLoaded?: (w: EnhancedWeather) => void;
}

function WeatherGlyph({ symbol, size = 'w-4 h-4' }: { symbol: string; size?: string }) {
  if (/rain|sleet|thunder/i.test(symbol)) return <CloudRain className={`${size} text-sky-300`} />;
  if (/cloud|fog/i.test(symbol)) return <Cloud className={`${size} text-slate-300`} />;
  if (/partly|fair/i.test(symbol)) return <CloudSun className={`${size} text-amber-300`} />;
  return <Sun className={`${size} text-amber-300`} />;
}

export const WeatherTool: React.FC<WeatherToolProps> = ({ settings, onUpdateSettings, onWeatherLoaded }) => {
  const [data, setData] = useState<EnhancedWeather | null>(null);
  const [view, setView] = useState<'hourly' | 'daily'>('hourly');
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CityResult[]>([]);
  const unit = settings.notchTempUnit === 'f' ? 'f' : 'c';

  useEffect(() => {
    let alive = true;
    void notchApi
      .getWeather({
        lat: settings.notchWeatherLat,
        lon: settings.notchWeatherLon,
        city: settings.notchWeatherCity,
        unit,
      })
      .then(res => {
        if (alive && res) {
          setData(res);
          onWeatherLoaded?.(res);
        }
      });
    return () => {
      alive = false;
    };
  }, [settings.notchWeatherLat, settings.notchWeatherLon, settings.notchWeatherCity, unit]);

  useEffect(() => {
    if (!searching || query.trim().length < 2) {
      setResults([]);
      return;
    }
    const id = window.setTimeout(() => {
      void notchApi.searchCities(query).then(setResults);
    }, 260);
    return () => window.clearTimeout(id);
  }, [query, searching]);

  if (searching) {
    return (
      <div className="flex-1 min-h-0 flex flex-col gap-2 pt-2">
        <div className="flex items-center gap-1.5">
          <input
            autoFocus
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search city..."
            className="flex-1 px-3 py-1.5 rounded-xl bg-white/[0.08] border border-white/15 text-xs text-white outline-none"
          />
          <button
            type="button"
            onClick={() => {
              setSearching(false);
              setQuery('');
            }}
            className="p-1.5 rounded-xl bg-white/10 text-white/75"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            onUpdateSettings?.({ ...settings, notchWeatherCity: '', notchWeatherLat: null, notchWeatherLon: null });
            setSearching(false);
          }}
          className="px-2.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-left text-[11px] text-white/75 flex items-center gap-1.5"
        >
          <MapPin className="w-3.5 h-3.5 text-sky-300" /> Use automatic IP location
        </button>

        <div className="flex-1 min-h-0 overflow-y-auto modal-scrollbar space-y-1">
          {results.map((r, i) => (
            <button
              key={`${r.name}_${r.lat}_${i}`}
              type="button"
              onClick={() => {
                onUpdateSettings?.({
                  ...settings,
                  notchWeatherCity: r.name,
                  notchWeatherLat: r.lat,
                  notchWeatherLon: r.lon,
                });
                setSearching(false);
              }}
              className="w-full px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-left transition-colors"
            >
              <p className="text-xs font-semibold text-white">{r.name}</p>
              <p className="text-[10px] text-white/50">{[r.admin1, r.country].filter(Boolean).join(', ')}</p>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col justify-between gap-2 pt-2 text-white">
      {/* Current Summary */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold tabular-nums leading-none">
              {data && !data.error ? `${Math.round(data.temp)}°` : '—'}
            </span>
            <span className="text-[11px] text-white/60 tabular-nums">
              {data && !data.error ? `H:${Math.round(data.high)}° L:${Math.round(data.low)}°` : data?.error || 'Loading…'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 mt-1 text-[11px] text-white/70">
            <button type="button" onClick={() => setSearching(true)} className="inline-flex items-center gap-1 hover:text-white">
              <Search className="w-3 h-3" /> {data?.city || settings.notchWeatherCity || 'Pick city'}
            </button>
            <span className="text-white/30">·</span>
            <button
              type="button"
              onClick={() => onUpdateSettings?.({ ...settings, notchTempUnit: unit === 'c' ? 'f' : 'c' })}
              className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[9.5px] font-bold uppercase"
            >
              °{unit}
            </button>
          </div>
        </div>

        <div className="p-2.5 rounded-2xl bg-white/[0.06] border border-white/10">
          <WeatherGlyph symbol={data?.symbol || 'partlycloudy_day'} size="w-8 h-8" />
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { icon: <Droplets className="w-3.5 h-3.5 text-sky-400" />, label: 'Humidity', value: data && !data.error ? `${data.humidity}%` : '—' },
          { icon: <Wind className="w-3.5 h-3.5 text-teal-300" />, label: 'Wind', value: data && !data.error ? `${Math.round(data.windSpeed)} ${data.windUnit}` : '—' },
          { icon: <Sun className="w-3.5 h-3.5 text-amber-300" />, label: 'UV / Feels', value: data && !data.error ? `${data.uvIndex.toFixed(0)} · ${Math.round(data.feelsLike)}°` : '—' },
        ].map(m => (
          <div key={m.label} className="flex items-center gap-2 py-1.5 px-2 rounded-xl bg-white/[0.06] border border-white/10">
            {m.icon}
            <div className="min-w-0">
              <p className="text-[9px] uppercase text-white/40 font-semibold">{m.label}</p>
              <p className="text-[11px] font-semibold tabular-nums truncate">{m.value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Hourly / 7-Day Toggle Strip */}
      <div className="p-2 rounded-2xl bg-white/[0.06] border border-white/10 space-y-1.5">
        <div className="flex items-center gap-1 text-[9.5px]">
          {(['hourly', 'daily'] as const).map(v => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={`px-2 py-0.5 rounded-full font-semibold ${
                view === v ? 'bg-white/20 text-white' : 'text-white/45 hover:text-white'
              }`}
            >
              {v === 'hourly' ? 'Hourly' : '7-Day'}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-6 gap-1 text-center">
          {view === 'hourly'
            ? (data?.hours || []).slice(0, 6).map((h, i) => (
                <div key={`${h.time}_${i}`} className="flex flex-col items-center gap-0.5">
                  <span className="text-[9px] text-white/45 tabular-nums">{i === 0 ? 'NOW' : h.time}</span>
                  <WeatherGlyph symbol={h.symbol} />
                  <span className="text-[10.5px] font-semibold tabular-nums">{Math.round(h.temp)}°</span>
                </div>
              ))
            : (data?.days || []).slice(0, 6).map((d, i) => (
                <div key={d.date} className="flex flex-col items-center gap-0.5">
                  <span className="text-[9px] text-white/45">
                    {i === 0 ? 'Today' : new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}
                  </span>
                  <WeatherGlyph symbol={d.symbol} />
                  <span className="text-[10px] font-semibold tabular-nums">
                    {Math.round(d.high)}°/{Math.round(d.low)}°
                  </span>
                </div>
              ))}
        </div>
      </div>
    </div>
  );
};
