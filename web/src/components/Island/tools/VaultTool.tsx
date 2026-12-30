import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  notchApi,
  type VaultPasswordMeta,
  type VaultStatus,
  type VaultTotpItem,
} from '../../../services/notchApi';
import { generatePassword, strengthBits, strengthLabel } from '../../../services/notchVaultUtils';
import { getContrastingInk } from '../../../services/typography';
import type { ColorPalette } from '../../../types/aurastage';

function CountdownRing({ remaining, period, color }: { remaining: number; period: number; color: string }) {
  const r = 10;
  const circ = 2 * Math.PI * r;
  const frac = Math.max(0, Math.min(1, remaining / Math.max(1, period)));
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" className="shrink-0">
      <circle cx="13" cy="13" r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="2.5" />
      <circle
        cx="13"
        cy="13"
        r={r}
        fill="none"
        stroke={remaining <= 5 ? '#ef4444' : color}
        strokeWidth="2.5"
        strokeDasharray={circ}
        strokeDashoffset={circ * (1 - frac)}
        transform="rotate(-90 13 13)"
        strokeLinecap="round"
      />
      <text x="13" y="16" textAnchor="middle" fill="rgba(255,255,255,0.75)" fontSize="8" fontFamily="monospace">
        {remaining}
      </text>
    </svg>
  );
}

export const VaultTool: React.FC<{ palette: ColorPalette; presentationMode?: boolean }> = ({
  palette,
  presentationMode = false,
}) => {
  const [status, setStatus] = useState<VaultStatus | null>(null);
  const [subTab, setSubTab] = useState<'passwords' | 'totp'>('passwords');
  const [pin, setPin] = useState('');
  const [pinErr, setPinErr] = useState<string | null>(null);
  const [passwords, setPasswords] = useState<VaultPasswordMeta[]>([]);
  const [totp, setTotp] = useState<VaultTotpItem[]>([]);
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [addingPw, setAddingPw] = useState(false);
  const [pwName, setPwName] = useState('');
  const [pwUser, setPwUser] = useState('');
  const [pwVal, setPwVal] = useState('');
  const [addingTotp, setAddingTotp] = useState(false);
  const [totpLabel, setTotpLabel] = useState('');
  const [totpSecret, setTotpSecret] = useState('');
  const accentInk = getContrastingInk(palette.accent);

  const refreshItems = async () => {
    const res = await notchApi.getVaultItems();
    setPasswords(res.passwords || []);
    setTotp(res.totp || []);
  };

  const refreshStatus = async () => {
    const st = await notchApi.getVaultStatus();
    setStatus(st);
    if (st?.unlocked) await refreshItems();
  };

  useEffect(() => {
    void refreshStatus();
  }, []);

  // Tick TOTP countdown every second when unlocked & viewing 2FA
  useEffect(() => {
    if (!status?.unlocked || subTab !== 'totp') return;
    const id = window.setInterval(() => void refreshItems(), 1000);
    return () => window.clearInterval(id);
  }, [status?.unlocked, subTab]);

  if (presentationMode) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center gap-1.5 text-white/60">
        <EyeOff className="w-6 h-6 text-amber-300" />
        <p className="text-xs font-semibold text-white">Vault hidden in Presentation Mode</p>
        <p className="text-[10.5px] text-white/45">Passwords and 2FA codes are blocked while sharing screen.</p>
      </div>
    );
  }

  const submitPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinErr(null);
    if (!/^\d{4}$/.test(pin)) {
      setPinErr('Enter a 4-digit PIN');
      return;
    }
    try {
      const next = status?.initialized ? await notchApi.vaultUnlock(pin) : await notchApi.vaultSetup(pin);
      setStatus(next);
      setPin('');
      await refreshItems();
    } catch (err) {
      setPinErr(err instanceof Error ? err.message : 'Unlock failed');
      void refreshStatus();
    }
  };

  if (!status?.unlocked) {
    return (
      <form onSubmit={submitPin} className="flex-1 min-h-0 flex flex-col items-center justify-center gap-2.5 pt-2">
        <div className="w-10 h-10 rounded-2xl bg-white/10 flex items-center justify-center">
          <Lock className="w-5 h-5" style={{ color: palette.accent }} />
        </div>
        <div className="text-center">
          <p className="text-xs font-bold text-white">
            {status?.initialized ? 'Unlock Encrypted Vault' : 'Create 4-Digit Vault PIN'}
          </p>
          <p className="text-[10px] text-white/45 mt-0.5">
            AES-256-GCM · PBKDF2 310k · 2FA secrets never leave backend
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            value={pin}
            onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="••••"
            className="w-28 text-center tracking-[0.45em] text-lg font-bold px-3 py-1.5 rounded-xl bg-white/10 border border-white/20 text-white outline-none"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl text-xs font-bold"
            style={{ backgroundColor: palette.accent, color: accentInk }}
          >
            {status?.initialized ? 'Unlock' : 'Create'}
          </button>
        </div>
        {pinErr && <p className="text-[10.5px] text-red-300">{pinErr}</p>}
      </form>
    );
  }

  const bits = strengthBits(pwVal);
  const strength = strengthLabel(bits);

  const flashCopied = (key: string) => {
    setCopiedId(key);
    window.setTimeout(() => setCopiedId(prev => (prev === key ? null : prev)), 1500);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2 pt-2">
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex p-0.5 rounded-full bg-white/[0.08] border border-white/10">
          {(['passwords', 'totp'] as const).map(t => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setSubTab(t);
                setAddingPw(false);
                setAddingTotp(false);
              }}
              className={`px-2.5 py-1 rounded-full text-[10.5px] font-semibold ${
                subTab === t ? 'bg-white/20 text-white' : 'text-white/50 hover:text-white'
              }`}
            >
              {t === 'passwords' ? `Passwords (${passwords.length})` : `2FA (${totp.length})`}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => (subTab === 'passwords' ? setAddingPw(v => !v) : setAddingTotp(v => !v))}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
            title="Add entry"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={async () => {
              setRevealed({});
              setStatus(await notchApi.vaultLock());
            }}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white/75 hover:text-white"
            title="Lock vault"
          >
            <Lock className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {addingPw && (
        <form
          onSubmit={async e => {
            e.preventDefault();
            if (!pwName.trim() || !pwVal) return;
            const res = await notchApi.upsertPassword({ name: pwName, username: pwUser, password: pwVal });
            setPasswords(res.passwords);
            setPwName('');
            setPwUser('');
            setPwVal('');
            setAddingPw(false);
          }}
          className="p-2.5 rounded-2xl bg-white/[0.07] border border-white/15 space-y-1.5 text-[11px]"
        >
          <div className="grid grid-cols-2 gap-1.5">
            <input value={pwName} onChange={e => setPwName(e.target.value)} placeholder="Site / App" className="px-2 py-1 rounded-lg bg-black/30 text-white outline-none" />
            <input value={pwUser} onChange={e => setPwUser(e.target.value)} placeholder="Username / Email" className="px-2 py-1 rounded-lg bg-black/30 text-white outline-none" />
          </div>
          <div className="flex items-center gap-1.5">
            <input value={pwVal} onChange={e => setPwVal(e.target.value)} placeholder="Password" className="flex-1 px-2 py-1 rounded-lg bg-black/30 text-white font-mono outline-none" />
            <button
              type="button"
              onClick={() => setPwVal(generatePassword({ length: 18, digits: true, symbols: true }))}
              className="p-1.5 rounded-lg bg-white/12 hover:bg-white/20 text-white"
              title="Generate strong password"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button type="submit" className="px-3 py-1 rounded-lg font-bold" style={{ backgroundColor: palette.accent, color: accentInk }}>
              Save
            </button>
          </div>
          {pwVal && (
            <p className="text-[9.5px]" style={{ color: strength.color }}>
              Strength: {strength.label} (~{bits} bits)
            </p>
          )}
        </form>
      )}

      {addingTotp && (
        <form
          onSubmit={async e => {
            e.preventDefault();
            if (!totpSecret.trim()) return;
            const raw = totpSecret.trim();
            const res = raw.startsWith('otpauth://')
              ? await notchApi.addTotp({ label: totpLabel, otpauthUri: raw })
              : await notchApi.addTotp({ label: totpLabel || 'Account', secret: raw });
            setTotp(res.totp);
            setTotpLabel('');
            setTotpSecret('');
            setAddingTotp(false);
          }}
          className="p-2.5 rounded-2xl bg-white/[0.07] border border-white/15 space-y-1.5 text-[11px]"
        >
          <input value={totpLabel} onChange={e => setTotpLabel(e.target.value)} placeholder="Account label (e.g. GitHub)" className="w-full px-2 py-1 rounded-lg bg-black/30 text-white outline-none" />
          <div className="flex gap-1.5">
            <input value={totpSecret} onChange={e => setTotpSecret(e.target.value)} placeholder="Base32 key or otpauth://totp/..." className="flex-1 px-2 py-1 rounded-lg bg-black/30 text-white font-mono outline-none" />
            <button type="submit" className="px-3 py-1 rounded-lg font-bold" style={{ backgroundColor: palette.accent, color: accentInk }}>
              Add
            </button>
          </div>
        </form>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto modal-scrollbar space-y-1.5 pr-0.5">
        {subTab === 'passwords' ? (
          passwords.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-white/40 gap-1">
              <KeyRound className="w-4 h-4 opacity-60" />
              <p className="text-xs">No saved passwords yet</p>
            </div>
          ) : (
            passwords.map(p => (
              <div key={p.id} className="px-2.5 py-2 rounded-xl bg-white/[0.06] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">{p.name}</p>
                  <p className="text-[10px] text-white/50 truncate">{revealed[p.id] ? revealed[p.id] : p.username || '••••••'}</p>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      if (revealed[p.id]) {
                        setRevealed(r => {
                          const c = { ...r };
                          delete c[p.id];
                          return c;
                        });
                      } else {
                        const pw = await notchApi.revealPassword(p.id);
                        setRevealed(r => ({ ...r, [p.id]: pw }));
                      }
                    }}
                    className="p-1.5 rounded-lg hover:bg-white/15 text-white/65 hover:text-white"
                    title="Show / hide password"
                  >
                    {revealed[p.id] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await notchApi.copyPassword(p.id, 'password');
                      flashCopied(`pw_${p.id}`);
                    }}
                    className="p-1.5 rounded-lg hover:bg-white/15 text-white/65 hover:text-white"
                    title="Copy password (clears in 30s)"
                  >
                    {copiedId === `pw_${p.id}` ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={async () => setPasswords((await notchApi.deletePassword(p.id)).passwords)}
                    className="p-1.5 rounded-lg hover:bg-red-500/20 text-white/45 hover:text-red-300"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )
        ) : totp.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-white/40 gap-1">
            <ShieldCheck className="w-4 h-4 opacity-60" />
            <p className="text-xs">No 2FA codes yet</p>
          </div>
        ) : (
          totp.map(t => (
            <div key={t.id} className="px-2.5 py-2 rounded-xl bg-white/[0.06] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <CountdownRing remaining={t.remaining} period={t.period} color={palette.accent} />
                <div className="min-w-0">
                  <p className="text-[10.5px] font-semibold text-white/80 truncate">{t.issuer ? `${t.issuer} · ${t.label}` : t.label}</p>
                  <p className="text-base font-mono font-bold tracking-[0.16em] text-white tabular-nums leading-tight">
                    {t.code.slice(0, 3)} {t.code.slice(3)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    await notchApi.copyTotp(t.id);
                    flashCopied(`totp_${t.id}`);
                  }}
                  className="p-1.5 rounded-lg hover:bg-white/15 text-white/65 hover:text-white"
                  title="Copy 2FA code (clears in 30s)"
                >
                  {copiedId === `totp_${t.id}` ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={async () => setTotp((await notchApi.deleteTotp(t.id)).totp)}
                  className="p-1.5 rounded-lg hover:bg-red-500/20 text-white/45 hover:text-red-300"
                  title="Delete"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <p className="text-[9.5px] text-white/35 text-center">
        Copied secrets skip clipboard history & auto-clear in 30s
      </p>
    </div>
  );
};
