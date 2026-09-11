import { type CSSProperties, type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import {
  getGetAdminImportsQueryKey,
  getGetAdminPrizesQueryKey,
  getGetAdminSessionQueryKey,
  getGetAdminSettingsQueryKey,
  getGetAdminSnapshotsQueryKey,
  getGetAdminTermsQueryKey,
  getGetImportReportQueryKey,
  getGetPrizesQueryKey,
  getGetStandingsQueryKey,
  getGetTermsQueryKey,
  useAdminLogin,
  useAdminLogout,
  useCreateImport,
  useGetAdminImports,
  useGetAdminPrizes,
  useGetAdminSession,
  useGetAdminSettings,
  useGetAdminSnapshots,
  useGetAdminTerms,
  useGetImportReport,
  useGetPrizes,
  useGetStandings,
  useGetTerms,
  usePublishImport,
  useRevertSnapshot,
  useUpdateAdminPrizes,
  useUpdateAdminSettings,
  useUpdateAdminTerms,
  useUpdateImportRow,
  type ImportReport,
  type ImportRowReport,
  type ImportRowUpdate,
  type Pack,
  type Prize,
  type Settings,
  type Standings,
} from '@workspace/api-client-react';
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronUp, CircleAlert, FileText, KeyRound, LockKeyhole, LogOut, Minus, RotateCcw, Save, Settings2, Trophy, Upload, UsersRound } from 'lucide-react';
import { ErrorBoundary } from '@/components/error-boundary';
import NotFound from '@/pages/not-found';
import { Link, Route, Switch, Router as WouterRouter, useLocation } from 'wouter';
import './index.css';

const queryClient = new QueryClient();
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
const brandEmblemUrl = `${BASE}/brand/travelblackemblempearl.png`;
const brandLogoUrl = `${BASE}/brand/travelblackprimarylogopearl.png`;
const prefersReducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function sessionSeenOnce(): boolean {
  try {
    if (window.sessionStorage.getItem('tbgt-preloader-seen')) return true;
    window.sessionStorage.setItem('tbgt-preloader-seen', '1');
    return false;
  } catch {
    return true;
  }
}

function parseDate(value: string | null | undefined): number | null {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

function Reveal({ children, className = '', delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersReducedMotion) {
      el.classList.add('in-view');
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          el.classList.add('in-view');
          io.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -8% 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={`reveal ${className}`} style={delay ? { transitionDelay: `${delay}ms` } : undefined}>
      {children}
    </div>
  );
}

function useCountUp(target: number, digits = 0) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [value, setValue] = useState(prefersReducedMotion ? target : 0);
  useEffect(() => {
    if (prefersReducedMotion) {
      setValue(target);
      return;
    }
    let raf = 0;
    let start = 0;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        start = performance.now();
        const tick = (now: number) => {
          const p = Math.min(1, (now - start) / 1500);
          const eased = 1 - Math.pow(1 - p, 3);
          const factor = Math.pow(10, digits);
          setValue(Math.round(target * eased * factor) / factor);
          if (p < 1) raf = requestAnimationFrame(tick);
          else setValue(target);
        };
        raf = requestAnimationFrame(tick);
      },
      { threshold: 0.5 },
    );
    if (ref.current) io.observe(ref.current);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [target, digits]);
  return { ref, value };
}

function useBrandAssets() {
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = (src: string) =>
      new Promise<boolean>((resolve) => {
        const img = new Image();
        img.onload = () => resolve(true);
        img.onerror = () => resolve(false);
        img.src = src;
      });
    void Promise.all([load(brandEmblemUrl), load(brandLogoUrl)]).then(([emblem, logo]) => {
      if (!alive) return;
      if (!emblem || !logo) setMissing(true);
    });
    return () => {
      alive = false;
    };
  }, []);
  return { missing };
}

function maskStyle(src: string): CSSProperties {
  return { ['--mask-src' as string]: `url("${src}")` } as CSSProperties;
}

function Brand({ compact = false }: { compact?: boolean }) {
  const { missing } = useBrandAssets();
  if (missing) {
    return (
      <div className="flex items-center gap-3" data-testid="brand-mark">
        <div className="grid h-8 w-8 place-items-center border border-[var(--gold-600)] font-display text-lg text-[var(--gold-400)]">T</div>
        <div className={compact ? 'hidden sm:block' : ''}>
          <p className="font-data text-[9px] tracking-[.26em] text-[var(--gold-400)]">TRAVEL BLACK</p>
          <p className="font-data text-[8px] tracking-[.16em] text-[var(--pearl-600)]">THE GOLDEN TICKET</p>
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-3" data-testid="brand-mark">
      <span aria-hidden className="brand-mask h-9 w-9" style={maskStyle(brandEmblemUrl)} />
      <div className={compact ? 'hidden sm:block' : ''}>
        <span aria-hidden className="brand-mask block h-3.5 w-[124px]" style={maskStyle(brandLogoUrl)} />
        <p className="mt-1 font-data text-[8px] tracking-[.16em] text-[var(--pearl-600)]">THE GOLDEN TICKET</p>
      </div>
    </div>
  );
}

function Preloader({ leaving }: { leaving: boolean }) {
  return (
    <div className={`preloader ${leaving ? 'preloader--done' : ''}`} aria-hidden="true">
      <div className="preloader-core">
        <span className="preloader-emblem brand-mask block" style={maskStyle(brandEmblemUrl)} />
        <div className="preloader-rule">
          <span />
        </div>
        <span className="preloader-line">
          <b>The Golden Ticket</b>
        </span>
      </div>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return <div className="grain min-h-[100dvh] bg-page text-[var(--pearl-100)]">{children}</div>;
}

function PublicNav() {
  return (
    <header className="absolute top-0 left-0 right-0 z-20 border-b border-line-soft">
      <div className="mx-auto flex max-w-[1400px] items-center justify-between px-6 py-5 lg:px-12">
        <Brand />
        <nav className="hidden items-center gap-8 md:flex">
          <a data-testid="link-standings" href="#standings" className="focus-ring eyebrow ink-grey transition-colors hover:text-[var(--gold-300)]">Standings</a>
          <a data-testid="link-prizes" href="#prizes" className="focus-ring eyebrow ink-grey transition-colors hover:text-[var(--gold-300)]">Prizes</a>
          <a data-testid="link-terms" href="#terms" className="focus-ring eyebrow ink-grey transition-colors hover:text-[var(--gold-300)]">Terms</a>
        </nav>
        <Link data-testid="link-admin" href="/admin" className="focus-ring eyebrow ink-grey transition-colors hover:text-[var(--gold-300)]">Consultant portal <span className="ml-2 text-[var(--gold-600)]">↗</span></Link>
      </div>
    </header>
  );
}

function Countdown({ opensAt, closesAt }: { opensAt: string; closesAt: string }) {
  const closing = parseDate(closesAt);
  const opening = parseDate(opensAt);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);
  const remaining = closing === null ? null : Math.max(0, closing - now);
  const totalSeconds = remaining === null ? null : Math.floor(remaining / 1000);
  const units = totalSeconds === null
    ? [
        { n: '—', l: 'Days' },
        { n: '—', l: 'Hours' },
        { n: '—', l: 'Minutes' },
        { n: '—', l: 'Seconds' },
      ]
    : [
        { n: Math.floor(totalSeconds / 86400), l: 'Days' },
        { n: Math.floor(totalSeconds / 3600) % 24, l: 'Hours' },
        { n: Math.floor(totalSeconds / 60) % 60, l: 'Minutes' },
        { n: totalSeconds % 60, l: 'Seconds' },
      ];
  const formatDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const openingDate = opening === null ? 'to be announced' : formatDate.format(new Date(opening));
  const closingDate = closing === null ? 'to be announced' : formatDate.format(new Date(closing));
  return (
    <div className="mt-12 border-y border-line-soft py-5" aria-live="off">
      <span className="sr-only">Race opens on {openingDate}. Competition closes on {closingDate}.</span>
      <div className="mb-3 flex flex-col items-start justify-between gap-2 sm:flex-row sm:items-center">
        <span className="eyebrow ink-grey">Race opens {openingDate}</span>
        <span className="eyebrow text-[var(--gold-600)]">Race closes {closingDate}</span>
      </div>
      <div className="grid grid-cols-4">
        {units.map((unit, index) => (
          <div className="border-l border-line-soft pl-3 first:border-0" key={unit.l}>
            <p className="font-data text-xl tabular-nums sm:text-3xl">{String(unit.n).padStart(2, '0')}</p>
            <p className="eyebrow mt-1 ink-dim">{unit.l}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function Hero({ standings }: { standings: Standings }) {
  return (
    <section className="relative isolate min-h-[720px] overflow-hidden border-b border-line-soft bg-[radial-gradient(ellipse_at_76%_17%,#402e2840,transparent_38%),linear-gradient(115deg,var(--onyx-900),var(--onyx-850)_64%,var(--onyx-800))]">
      <div className="hero-orbit absolute -right-24 top-28 h-[540px] w-[540px] rounded-full border border-[var(--gold-600)]/20 opacity-70" />
      <div className="hero-orbit-rev absolute -right-10 top-36 h-[420px] w-[420px] rounded-full border border-[var(--gold-200)]/10" />
      <div className="hero-orbit absolute -right-28 top-44 h-[300px] w-[300px] rounded-full border border-[var(--gold-600)]/25" />
      <div className="relative mx-auto flex min-h-[720px] max-w-[1400px] flex-col justify-end px-6 pb-16 pt-36 lg:px-12 lg:pb-24">
        <div className="max-w-3xl">
          <Reveal>
            <p className="eyebrow mb-6 text-[var(--gold-500)]">CONSULTANT COMPETITION</p>
            <h1 className="font-display text-[clamp(4.4rem,10vw,9.4rem)] leading-[.83] tracking-[-.065em]">
              <span className="line-mask"><span>The</span></span>
              <span className="line-mask"><em className="text-[var(--gold-400)]">Golden</em></span>
              <span className="line-mask"><span>Ticket</span></span>
            </h1>
            <div className="mt-10 max-w-lg border-l border-[var(--gold-600)] pl-5">
              <p className="text-lg leading-relaxed ink-grey">A journey measured in kilometres, ambition and the places you take your clients next.</p>
            </div>
          </Reveal>
          <Reveal delay={220}>
            <div className="mt-12 max-w-sm">
              <Countdown opensAt={standings.opensAt} closesAt={standings.closesAt} />
            </div>
          </Reveal>
        </div>
      </div>
      <span className="eyebrow absolute bottom-8 right-6 hidden ink-dim lg:block">Scroll to enter the race ↓</span>
    </section>
  );
}

function PlinthGeometry(place: number) {
  const W = 64;
  const H = 44;
  const cx = 120;
  const cy = 80;
  const depth = place === 1 ? 90 : 72;
  const floor = cy + H + depth;
  const pt = (x: number, y: number) => `${x},${y}`;
  const A: [number, number] = [cx, cy - H];
  const B: [number, number] = [cx + W, cy];
  const C: [number, number] = [cx - W, cy];
  const E: [number, number] = [cx, cy + H];
  const Af: [number, number] = [cx, cy - H + depth];
  const Bf: [number, number] = [cx + W, cy + depth];
  const Cf: [number, number] = [cx - W, cy + depth];
  const Ef: [number, number] = [cx, cy + H + depth];
  const mirror = (p: [number, number]): [number, number] => [p[0], floor + (floor - p[1])];
  return {
    pt,
    A: pt(...A), B: pt(...B), C: pt(...C), E: pt(...E),
    Af: pt(...Af), Bf: pt(...Bf), Cf: pt(...Cf), Ef: pt(...Ef),
    rA: pt(...mirror(A)), rB: pt(...mirror(B)), rC: pt(...mirror(C)), rE: pt(...mirror(E)),
    rBf: pt(...mirror(Bf)), rCf: pt(...mirror(Cf)),
    floor,
    depth,
    top: `M${pt(...A)} L${pt(...B)} L${pt(...E)} L${pt(...C)} Z`,
    right: `M${pt(...E)} L${pt(...B)} L${pt(...Bf)} L${pt(...Ef)} Z`,
    left: `M${pt(...C)} L${pt(...E)} L${pt(...Ef)} L${pt(...Cf)} Z`,
    front: `M${pt(...E)} L${pt(...Ef)}`,
    rTop: `M${pt(...mirror(A))} L${pt(...mirror(B))} L${pt(...mirror(E))} L${pt(...mirror(C))} Z`,
    rRight: `M${pt(...mirror(E))} L${pt(...mirror(B))} L${pt(...mirror(Bf))} L${pt(...mirror(Ef))} Z`,
    rLeft: `M${pt(...mirror(C))} L${pt(...mirror(E))} L${pt(...mirror(Ef))} L${pt(...mirror(Cf))} Z`,
    crest: `M${cx},${cy - H + 14} L${cx + 16},${cy} L${cx},${cy + H - 14} L${cx - 16},${cy} Z`,
  };
}

function Crest({ geo, place, mask }: { geo: ReturnType<typeof PlinthGeometry>; place: number; mask: boolean }) {
  return (
    <g>
      {mask ? (
        <>
          <defs>
            <mask id={`crest-${place}`}>
              <image href={brandEmblemUrl} x="96" y="60" width="48" height="48" preserveAspectRatio="xMidYMid meet" />
            </mask>
          </defs>
          <polygon points={geo.crest.replace(/^M| Z$/g, '')} fill="var(--gold-100)" mask={`url(#crest-${place})`} opacity=".95" />
        </>
      ) : (
        <g>
          <polygon points={geo.crest.replace(/^M| Z$/g, '')} fill="none" stroke="var(--gold-300)" strokeWidth="1" opacity=".8" />
          <text x="120" y="84" textAnchor="middle" fontFamily="var(--app-font-serif)" fontSize="20" fill="var(--gold-100)">T</text>
        </g>
      )}
      <circle cx="120" cy={80 - 44 + 14} r="1.6" fill="var(--gold-100)" opacity=".9" />
    </g>
  );
}

function Plinth({ place, name, company, gapKm, leader, mask }: { place: number; name: string; company: string; gapKm?: number | null; leader: boolean; mask: boolean }) {
  const g = PlinthGeometry(place);
  const id = `p${place}`;
  return (
    <div className="relative">
      <svg viewBox="0 0 240 400" className="w-full" aria-hidden="true">
        <defs>
          <linearGradient id={`${id}-top`} x1="0" y1="0" x2="0" y2="1">
            {leader
              ? <><stop offset="0%" stopColor="var(--gold-300)" /><stop offset="100%" stopColor="var(--gold-500)" /></>
              : <><stop offset="0%" stopColor="#26201a" /><stop offset="100%" stopColor="#1b1614" /></>}
          </linearGradient>
          <linearGradient id={`${id}-right`} x1="0" y1="0" x2="0" y2="1">
            {leader
              ? <><stop offset="0%" stopColor="var(--gold-600)" /><stop offset="100%" stopColor="var(--gold-700)" /></>
              : <><stop offset="0%" stopColor="#241e18" /><stop offset="100%" stopColor="#1c1713" /></>}
          </linearGradient>
          <linearGradient id={`${id}-left`} x1="0" y1="0" x2="0" y2="1">
            {leader
              ? <><stop offset="0%" stopColor="var(--gold-800)" /><stop offset="100%" stopColor="var(--gold-900)" /></>
              : <><stop offset="0%" stopColor="#1a1512" /><stop offset="100%" stopColor="#13100e" /></>}
          </linearGradient>
          <linearGradient id={`${id}-mirror`} gradientUnits="userSpaceOnUse" x1="0" y1={g.floor} x2="0" y2={g.floor + 150}>
            <stop offset="0%" stopColor="var(--gold-500)" stopOpacity=".5" />
            <stop offset="100%" stopColor="var(--gold-500)" stopOpacity="0" />
          </linearGradient>
          {leader && (
            <clipPath id={`${id}-front`}>
              <path d={g.right} />
            </clipPath>
          )}
        </defs>

        <g>
          <path className={leader ? 'plinth-sheen' : undefined} d={g.left} fill={`url(#${id}-left)`} />
          <path d={g.right} fill={`url(#${id}-right)`} />
          <path d={g.top} fill={`url(#${id}-top)`} />
          {leader && (
            <ellipse cx="150" cy="80" rx="34" ry="14" fill="var(--gold-100)" opacity=".18" transform="rotate(-9 150 80)" />
          )}
          <path d={g.front} fill="none" stroke={leader ? 'var(--gold-200)' : 'var(--gold-600)'} strokeOpacity={leader ? '.9' : '.5'} strokeWidth={leader ? 2 : 1} />
          <path d={g.front} fill="none" stroke={leader ? 'var(--gold-300)' : 'var(--gold-700)'} strokeOpacity={leader ? '.4' : '.18'} strokeWidth={leader ? 5 : 2} />
          <path d={leader ? `M${g.B} L${g.E}` : `M${g.B} L${g.E}`} fill="none" stroke="var(--gold-300)" strokeOpacity={leader ? '.65' : '.18'} strokeWidth=".8" />
          <path d={`M${g.E} L${g.C}`} fill="none" stroke="var(--gold-300)" strokeOpacity={leader ? '.65' : '.18'} strokeWidth=".8" />
          {leader && <Crest geo={g} place={place} mask={mask} />}
          {leader && (
            <g clipPath={`url(#${id}-front)`}>
              <rect className="sheen-band" x="-190" width="200" y={g.floor - g.depth - 2} height={g.depth + 6} fill="var(--gold-100)" />
            </g>
          )}
          <line x1={120 - 64 - 18} y1={g.floor} x2={120 + 64 + 18} y2={g.floor} stroke="var(--gold-600)" strokeOpacity=".5" strokeWidth=".8" />
        </g>

        <g className="plinth-mirror">
          <path d={g.rLeft} fill={`url(#${id}-mirror)`} />
          <path d={g.rRight} fill={`url(#${id}-mirror)`} />
          <path d={g.rTop} fill={`url(#${id}-mirror)`} opacity=".5" />
        </g>
      </svg>
    </div>
  );
}

function Podium({ standings }: { standings: Standings }) {
  const { missing } = useBrandAssets();
  const mask = !missing;
  const leaders = standings.packs.flatMap((pack) => pack.entries).slice(0, 3);
  const podium = [leaders[1], leaders[0], leaders[2]];
  return (
    <section className="mx-auto max-w-[1400px] px-6 py-20 lg:px-12 lg:py-28">
      <Reveal>
        <div className="mb-10 flex items-end justify-between">
          <div>
            <p className="eyebrow text-[var(--gold-500)]">At the front</p>
            <h2 className="font-display mt-3 text-5xl tracking-[-.04em] sm:text-6xl">The podium</h2>
          </div>
          <span className="font-data text-xs ink-dim">01 / 03</span>
        </div>
      </Reveal>
      <div className="grid grid-cols-3 items-end gap-2 sm:gap-5 lg:gap-8">
        {podium.map((entry, index) => {
          if (!entry) return <div key={index} className="h-40 border border-line-soft" />;
          const isLeader = index === 1;
          const orderClass = isLeader ? 'podium-first' : index === 0 ? 'podium-second' : 'podium-third';
          return (
            <div key={entry.position} className={`group relative ${orderClass}`}>
              <Plinth place={entry.position} name={entry.consultant} company={entry.company} gapKm={entry.gapKm} leader={isLeader} mask={mask} />
              <div className="mt-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-display text-lg leading-tight sm:text-2xl">{entry.consultant}</p>
                  <span className="font-data text-xs text-[var(--gold-600)]">{String(entry.position).padStart(2, '0')}</span>
                </div>
                <p className="mt-1 truncate font-data text-[8px] uppercase tracking-[.12em] ink-grey sm:text-[10px]">{entry.company}</p>
              </div>
              <div className="mt-4 flex items-end justify-between border-t border-line-soft pt-3">
                <span className="eyebrow ink-dim">{isLeader ? 'Leader' : index === 0 ? 'Second' : 'Third'}</span>
                <span className="font-data text-xs text-[var(--gold-400)]">{entry.position === 1 ? 'Out front' : `${entry.gapKm?.toFixed(1)} km`}</span>
              </div>
              <div className={`mt-4 h-1 ${isLeader ? 'bg-[var(--gold-400)]' : 'bg-[var(--gold-600)]/50'}`} />
            </div>
          );
        })}
      </div>
    </section>
  );
}

function CountUp({ to, digits = 0, className }: { to: number; digits?: number; className?: string }) {
  const { ref, value } = useCountUp(to, digits);
  return (
    <p ref={ref} className={className}>{value.toLocaleString('en-ZA', { minimumFractionDigits: digits, maximumFractionDigits: digits })}</p>
  );
}

function StatStrip({ standings }: { standings: Standings }) {
  return (
    <section className="border-y border-line-soft bg-card">
      <div className="mx-auto grid max-w-[1400px] grid-cols-1 sm:grid-cols-3">
        <Reveal className="border-b border-line-soft px-6 py-8 sm:border-0 sm:border-r sm:px-12 sm:py-10">
          <p className="eyebrow ink-dim">CONSULTANTS IN PLAY</p>
          <CountUp to={standings.consultantCount} className="mt-4 font-display text-3xl text-[var(--gold-400)] sm:text-4xl" />
          <p className="mt-2 truncate text-xs ink-grey">Across {standings.agencyCount} partner agencies</p>
        </Reveal>
        <Reveal delay={90} className="border-b border-line-soft px-6 py-8 sm:border-0 sm:border-r sm:px-12 sm:py-10">
          <p className="eyebrow ink-dim">TIGHTEST FIGHT</p>
          {standings.tightestFight ? (
            <div className="mt-4 flex items-baseline gap-1">
              <CountUp to={standings.tightestFight.km} digits={1} className="font-display text-3xl text-[var(--gold-400)] sm:text-4xl" />
              <span className="font-data text-xs text-[var(--gold-600)]">km</span>
            </div>
          ) : (
            <p className="mt-4 font-display text-3xl text-[var(--gold-400)] sm:text-4xl">Level</p>
          )}
          <p className="mt-2 truncate text-xs ink-grey">{standings.tightestFight ? `${standings.tightestFight.a} / ${standings.tightestFight.b}` : 'No active fight'}</p>
        </Reveal>
        <Reveal delay={180} className="px-6 py-8 sm:px-12 sm:py-10">
          <p className="eyebrow ink-dim">BIGGEST CLIMBER</p>
          {standings.biggestClimber ? (
            <div className="mt-4 flex items-baseline gap-1">
              <span className="font-data text-xs uppercase tracking-[.12em] text-[var(--gold-600)]">Up</span>
              <CountUp to={standings.biggestClimber.places} className="font-display text-3xl text-[var(--gold-400)] sm:text-4xl" />
              <span className="font-data text-xs text-[var(--gold-600)]">place{standings.biggestClimber.places === 1 ? '' : 's'}</span>
            </div>
          ) : (
            <p className="mt-4 font-display text-3xl text-[var(--gold-400)] sm:text-4xl">Level</p>
          )}
          <p className="mt-2 truncate text-xs ink-grey">{standings.biggestClimber?.name ?? 'No movement yet'}</p>
        </Reveal>
      </div>
    </section>
  );
}

function Legend({ body }: { body: string }) {
  return (
    <section aria-label="How to read the board" className="border-b border-line-soft bg-page">
      <div className="mx-auto grid max-w-[1400px] gap-5 px-6 py-10 sm:grid-cols-[auto_1fr] sm:items-start sm:gap-12 lg:px-12 lg:py-14">
        <Reveal>
          <p className="eyebrow shrink-0 pt-1 text-[var(--gold-500)]">How to read this board</p>
        </Reveal>
        <Reveal delay={80}>
          <p className="whitespace-pre-line max-w-3xl text-sm leading-relaxed ink-grey">{body}</p>
        </Reveal>
      </div>
    </section>
  );
}

function Movement({ value }: { value: number }) {
  if (value > 0) return <span className="inline-flex items-center gap-1 font-data text-[10px] text-[var(--gold-400)]"><ArrowUp size={12} />{value}</span>;
  if (value < 0) return <span className="inline-flex items-center gap-1 font-data text-[10px] ink-grey"><ArrowDown size={12} />{Math.abs(value)}</span>;
  return <span className="inline-flex items-center gap-1 font-data text-[10px] ink-dim"><Minus size={12} />-</span>;
}

function History({ points, draw }: { points: number[]; draw?: boolean }) {
  const d = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${index * 25} ${50 - point / 2}`).join(' ');
  return (
    <svg aria-label="Five week position trend" className="h-12 w-28 overflow-visible" viewBox="0 0 100 50">
      <path pathLength={100} className={draw ? 'draw-in' : undefined} d={d} fill="none" stroke="var(--gold-500)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Track({ size, index, seen }: { size: number; index: number; seen: boolean }) {
  if (size <= 1) {
    return (
      <div className="relative h-6">
        <svg viewBox="0 0 100 24" className="h-6 w-full" preserveAspectRatio="none">
          <line x1="0" y1="12" x2="100" y2="12" stroke="var(--gold-600)" strokeOpacity=".22" strokeWidth=".6" />
          <circle cx="50" cy="12" r="2.4" fill="var(--gold-300)" className="track-mark" />
        </svg>
      </div>
    );
  }
  const span = size - 1;
  const x = (index / span) * 100;
  const marks = Array.from({ length: size }, (_, i) => (i / span) * 100);
  return (
    <div className="relative h-6">
      <svg viewBox="0 0 100 24" className="h-6 w-full" preserveAspectRatio="none">
        <line x1="0" y1="12" x2="100" y2="12" stroke="var(--gold-600)" strokeOpacity=".22" strokeWidth=".6" />
        {marks.map((mx, i) => (
          <circle key={i} cx={mx} cy="12" r={i === index ? 2.6 : 1} fill={i === index ? 'var(--gold-300)' : 'var(--gold-400)'} fillOpacity={i === index ? 1 : 0.38} className={i === index ? 'track-mark' : undefined} />
        ))}
        {seen && <path className="draw-in" pathLength={100} d={`M 0 12 H ${x}`} fill="none" stroke="var(--gold-500)" strokeOpacity=".8" strokeWidth="1" />}
      </svg>
      {index === 0 && <span className="absolute -top-0.5 right-0 font-data text-[8px] uppercase tracking-[.14em] text-[var(--gold-500)]">Out front</span>}
    </div>
  );
}

function StandingsRow({ entry, packSize, packIndex, open, highlight, onToggle }: { entry: Pack['entries'][number]; packSize: number; packIndex: number; open: boolean; highlight: boolean; onToggle: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(prefersReducedMotion);
  const [draw, setDraw] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersReducedMotion) {
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (open) {
      const id = setTimeout(() => setDraw(true), 40);
      return () => clearTimeout(id);
    }
    return setDraw(false);
  }, [open]);
  return (
    <div ref={ref} className={`row-sweep border-b border-line-soft transition-colors ${seen ? 'in-view' : ''} ${highlight ? 'bg-hl' : 'hover:bg-card-solid'}`} data-testid={`row-standing-${entry.position}`}>
      <button
        type="button"
        data-testid={`button-expand-${entry.position}`}
        onClick={onToggle}
        aria-expanded={open}
        className="focus-ring grid w-full grid-cols-[34px_1fr_24px] items-center gap-3 px-4 py-5 text-left sm:grid-cols-[52px_1.1fr_1.5fr_110px_90px_24px] sm:px-6"
      >
        <span className="font-data text-xs text-[var(--gold-500)]">{String(entry.position).padStart(2, '0')}</span>
        <span>
          <span data-standing-name={entry.consultant.toLowerCase()} className="block font-display text-xl">{entry.consultant}</span>
          <span className="mt-1 block truncate font-data text-[9px] uppercase tracking-[.12em] ink-dim">{entry.company}</span>
        </span>
        <span className="hidden sm:block"><Track size={packSize} index={packIndex} seen={seen} /></span>
        <span className="hidden font-data text-xs ink-grey sm:block">{entry.position === 1 ? '' : entry.gapKm === 0 ? 'Level' : `+${entry.gapKm} km`}</span>
        <span className="hidden justify-self-start sm:block"><Movement value={entry.movement} /></span>
        {open ? <ChevronUp size={15} className="text-[var(--gold-400)]" /> : <ChevronDown size={15} className="ink-dim" />}
      </button>
      {open && (
        <div className="grid grid-cols-2 gap-4 bg-card px-4 pb-5 pt-1 sm:grid-cols-4 sm:px-20">
          <div>
            <p className="eyebrow ink-dim">Movement</p>
            <p className="mt-2"><Movement value={entry.movement} /></p>
          </div>
          <div>
            <p className="eyebrow ink-dim">Distance to leader</p>
            <p className="mt-2 font-data text-xs">{entry.backKm} km</p>
          </div>
          <div>
            <p className="eyebrow ink-dim">Current run</p>
            <p className="mt-2 font-data text-xs">{entry.xPct.toFixed(0)}% complete</p>
          </div>
          <div>
            <p className="eyebrow ink-dim">Five week line</p>
            <div className="mt-[-8px]"><History points={entry.history} draw={draw || seen} /></div>
          </div>
        </div>
      )}
    </div>
  );
}

function StandingsTable({ standings }: { standings: Standings }) {
  const [open, setOpen] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const normalized = query.trim().toLowerCase();
  const matches = normalized.length >= 2 ? standings.packs.flatMap((pack) => pack.entries).filter((entry) => entry.consultant.toLowerCase().includes(normalized)) : [];
  useEffect(() => {
    if (matches[0]) document.querySelector(`[data-standing-name="${matches[0].consultant.toLowerCase()}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [matches.length, normalized]);
  const helper = normalized.length >= 2 ? (matches.length ? `Sitting ${matches[0].position}${matches[0].position === 1 ? 'st' : matches[0].position === 2 ? 'nd' : matches[0].position === 3 ? 'rd' : 'th'} in the field.` : 'No consultant found by that name.') : 'Tap any name to see who is ahead and who is closing in.';
  return (
    <section id="standings" className="mx-auto max-w-[1400px] scroll-mt-12 px-6 py-20 lg:px-12 lg:py-28">
      <Reveal>
        <div className="mb-12 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="eyebrow text-[var(--gold-500)]">LIVE STANDINGS</p>
            <h2 className="font-display mt-3 text-5xl tracking-[-.04em] sm:text-6xl">The Field</h2>
          </div>
          <div className="text-left sm:text-right">
            <p className="font-data text-[10px] uppercase tracking-[.12em] ink-grey">{standings.updatedLabel}</p>
            <p className="mt-2 text-xs ink-dim">{standings.cadence}</p>
          </div>
        </div>
      </Reveal>
      <Reveal delay={80}>
        <div className="mb-8 max-w-md">
          <label className="eyebrow ink-dim" htmlFor="find-consultant">Find your name</label>
          <input id="find-consultant" data-testid="input-find-name" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find your name" className="focus-ring mt-2 w-full border border-line bg-card-solid px-4 py-3 text-sm outline-none placeholder:ink-dim" />
          <p className="mt-3 text-xs ink-dim">{helper}</p>
        </div>
      </Reveal>
      <Reveal delay={140}>
        <div className="overflow-hidden border border-line-soft">
          <div className="hidden grid-cols-[52px_1.1fr_1.5fr_110px_90px_24px] gap-3 border-b border-line-soft bg-card-solid px-6 py-3 sm:grid">
            <span />
            <span className="eyebrow ink-dim">CONSULTANT</span>
            <span className="eyebrow ink-dim">THE TRACK</span>
            <span className="eyebrow ink-dim">BEHIND</span>
            <span className="eyebrow ink-dim">Movement</span>
            <span />
          </div>
          {standings.packs.map((pack) => (
            <div key={pack.name}>
              <div className="pack-rail bg-card-solid px-2 py-2.5">
                <div className="flex items-center justify-between">
                  <span className="eyebrow text-[var(--gold-500)]">{pack.name}</span>
                  <span className="font-data text-[10px] ink-dim">{pack.count} consultants</span>
                </div>
              </div>
              {pack.entries.map((entry, index) => (
                <StandingsRow
                  entry={entry}
                  key={entry.position}
                  packSize={pack.entries.length}
                  packIndex={index}
                  highlight={matches.some((match) => match.position === entry.position)}
                  open={open === entry.position}
                  onToggle={() => setOpen(open === entry.position ? null : entry.position)}
                />
              ))}
            </div>
          ))}
        </div>
        <div className="gold-rule mt-10" />
      </Reveal>
    </section>
  );
}

function Prizes({ prizes }: { prizes: Prize[] }) {
  return (
    <section id="prizes" className="border-y border-line-soft bg-card">
      <div className="mx-auto max-w-[1400px] px-6 py-20 lg:px-12 lg:py-28">
        <div className="grid gap-14 lg:grid-cols-[.7fr_1.3fr]">
          <Reveal>
            <div>
              <p className="eyebrow text-[var(--gold-500)]">WHAT IS WAITING AT THE END</p>
              <h2 className="font-display mt-3 text-5xl tracking-[-.04em] sm:text-6xl">Three prizes</h2>
              <p className="mt-8 max-w-sm text-sm leading-relaxed ink-grey">The Golden Ticket is a recognition of the people who make extraordinary travel possible. Every kilometre is a client carried further.</p>
            </div>
          </Reveal>
          <Reveal delay={120}>
            <div className="divide-y divide-line-soft border-y border-line-soft">
              {prizes.filter((prize) => !prize.isDraft).sort((a, b) => a.sortOrder - b.sortOrder).map((prize) => (
                <div className="grid grid-cols-[60px_1fr] items-start gap-5 py-7 sm:grid-cols-[90px_1fr]" key={prize.id}>
                  <span className="font-data text-xs text-[var(--gold-600)]">{prize.rankLabel}</span>
                  <div>
                    <p className="eyebrow ink-dim">{prize.tierLabel}</p>
                    <h3 className="font-display mt-2 text-2xl">{prize.title}</h3>
                    <p className="mt-2 max-w-md text-sm ink-grey">{prize.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

function Terms({ terms }: { terms: string[] }) {
  return (
    <section id="terms" className="mx-auto max-w-[1400px] scroll-mt-12 px-6 py-20 lg:px-12 lg:py-28">
      <div className="grid gap-12 lg:grid-cols-[.55fr_1fr]">
        <Reveal>
          <div>
            <p className="eyebrow text-[var(--gold-500)]">THE FINE PRINT</p>
            <h2 className="font-display mt-3 text-5xl tracking-[-.04em]">Terms</h2>
          </div>
        </Reveal>
        <Reveal delay={100}>
          <ol className="space-y-5">
            {terms.map((term, index) => (
              <li className="flex gap-5 border-b border-line-soft pb-5 text-sm leading-relaxed ink-grey" key={`${term}-${index}`}>
                <span className="font-data text-xs text-[var(--gold-600)]">{String(index + 1).padStart(2, '0')}</span>
                <span>{term}</span>
              </li>
            ))}
          </ol>
        </Reveal>
      </div>
    </section>
  );
}

function Footer({ contactEmail }: { contactEmail: string }) {
  return (
    <footer className="border-t border-line-soft bg-foot">
      <div className="mx-auto flex max-w-[1400px] flex-col justify-between gap-10 px-6 py-12 sm:flex-row sm:items-end lg:px-12">
        <div>
          <Brand />
          <p className="mt-6 max-w-xs text-xs leading-relaxed ink-dim">Travel Black creates considered journeys for clients who expect the rare and remarkable.</p>
        </div>
        <div className="text-left sm:text-right">
          <p className="eyebrow ink-grey">Questions about the race?</p>
          <a data-testid="link-contact" className="focus-ring mt-3 inline-block font-data text-xs text-[var(--gold-500)] hover:text-[var(--gold-300)]" href={`mailto:${contactEmail}`}>{contactEmail}</a>
          <p className="mt-8 font-data text-[9px] ink-dim">© {new Date().getFullYear()} TRAVEL BLACK · SOUTH AFRICA</p>
        </div>
      </div>
    </footer>
  );
}

function PublicLoading() {
  return (
    <Shell>
      <div className="min-h-[100dvh] p-6 lg:p-12">
        <div className="h-8 w-40 animate-pulse bg-[var(--onyx-800)]" />
        <div className="mt-44 max-w-2xl space-y-5">
          <div className="h-3 w-44 animate-pulse bg-[var(--cognac-700)]" />
          <div className="h-24 w-full animate-pulse bg-[var(--onyx-800)]" />
          <div className="h-24 w-3/4 animate-pulse bg-[var(--onyx-800)]" />
        </div>
        <p data-testid="status-public-loading" className="mt-16 font-data text-[10px] uppercase tracking-[.14em] ink-dim">Opening the live board</p>
      </div>
    </Shell>
  );
}

function PublicError({ retry }: { retry: () => void }) {
  return (
    <Shell>
      <div className="flex min-h-[100dvh] items-center justify-center px-6">
        <div className="max-w-md border border-[var(--cognac-500)] bg-card p-8 text-center sm:p-12">
          <CircleAlert size={24} className="mx-auto text-[var(--gold-400)]" />
          <p data-testid="status-public-error" className="eyebrow mt-6 text-[var(--gold-400)]">The board is momentarily paused</p>
          <h1 className="font-display mt-4 text-4xl">Please return in a moment.</h1>
          <p className="mt-4 text-sm leading-relaxed ink-grey">We could not load the latest standings. Your place in the race is safe.</p>
          <button data-testid="button-retry-public" onClick={retry} className="focus-ring mt-7 border border-[var(--gold-600)] px-5 py-3 font-data text-[10px] uppercase tracking-[.15em] text-[var(--gold-300)] hover:bg-[var(--cognac-700)]">Try again</button>
        </div>
      </div>
    </Shell>
  );
}

function PublicEmpty({ standings }: { standings: Standings }) {
  return (
    <Shell>
      <PublicNav />
      <main>
        <Hero standings={standings} />
        <section className="mx-auto max-w-[1400px] px-6 py-20 lg:px-12 lg:py-28">
          <Reveal>
            <div className="mx-auto max-w-2xl border border-line-soft bg-card p-10 text-center sm:p-14">
              <p data-testid="status-public-empty" className="eyebrow text-[var(--gold-400)]">The board has not been published yet</p>
              <h2 className="font-display mt-4 text-4xl sm:text-5xl">Standings are not live right now.</h2>
              <p className="mt-5 text-sm leading-relaxed ink-grey">The first leaderboard will appear here as soon as the roster is published. Your place in the race is safe.</p>
            </div>
          </Reveal>
        </section>
      </main>
      <Footer contactEmail={standings.contactEmail} />
    </Shell>
  );
}

function PublicPage() {
  const standingsQuery = useGetStandings();
  const prizesQuery = useGetPrizes();
  const termsQuery = useGetTerms();
  if (standingsQuery.isLoading) return <PublicLoading />;
  if (standingsQuery.isError) return <PublicError retry={() => standingsQuery.refetch()} />;
  const standings = standingsQuery.data;
  if (standings && (standings.consultantCount === 0 || standings.packs.length === 0)) return <PublicEmpty standings={standings} />;
  if (!standings) return <PublicLoading />;
  const prizes = prizesQuery.data ?? [];
  const terms = termsQuery.data?.terms ?? [];
  return (
    <Shell>
      <PublicNav />
      <main>
        <Hero standings={standings} />
        <Podium standings={standings} />
        <StatStrip standings={standings} />
        <Legend body={standings.legendBody} />
        <StandingsTable standings={standings} />
        <Prizes prizes={prizes} />
        <Terms terms={terms} />
      </main>
      <Footer contactEmail={standings.contactEmail} />
    </Shell>
  );
}

type AdminSection = 'roster' | 'settings' | 'prizes' | 'terms' | 'snapshots';

function AdminLogin({ onLoggedIn }: { onLoggedIn: () => void }) {
  const login = useAdminLogin();
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setMessage('');
    login.mutate({ data: { password } }, { onSuccess: onLoggedIn, onError: () => setMessage('That password was not accepted.') });
  };
  return (
    <Shell>
      <div className="flex min-h-[100dvh] items-center justify-center px-6">
        <div className="w-full max-w-md border border-line-soft bg-card p-7 sm:p-12">
          <Brand />
          <div className="my-14">
            <p className="eyebrow text-[var(--gold-500)]">Private access</p>
            <h1 className="font-display mt-4 text-5xl tracking-[-.04em]">The keeper's desk.</h1>
            <p className="mt-5 text-sm leading-relaxed ink-grey">Manage the live race, publish a new snapshot and keep the details in order.</p>
          </div>
          <form onSubmit={submit} className="space-y-4">
            <label className="block">
              <span className="eyebrow ink-dim">Access key</span>
              <div className="relative mt-2">
                <KeyRound size={16} className="absolute left-3 top-3 ink-dim" />
                <input autoComplete="current-password" data-testid="input-admin-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} className="focus-ring w-full border border-line bg-page px-10 py-3 text-sm outline-none placeholder:ink-dim" placeholder="Enter the admin password" required />
              </div>
            </label>
            {message && <p data-testid="status-login-error" className="flex items-center gap-2 text-xs text-[var(--gold-400)]"><CircleAlert size={14} />{message}</p>}
            <button data-testid="button-admin-login" disabled={login.isPending} className="focus-ring mt-4 flex w-full items-center justify-center gap-2 bg-gold py-3 font-data text-[10px] uppercase tracking-[.16em] text-[var(--onyx-900)] transition-colors hover:bg-[var(--gold-400)] disabled:opacity-50">{login.isPending ? 'Checking access' : 'Enter the desk'} <LockKeyhole size={14} /></button>
          </form>
          <Link data-testid="link-back-public" href="/" className="focus-ring mt-8 inline-block font-data text-[10px] uppercase tracking-[.14em] ink-dim hover:text-[var(--gold-300)]">← Return to public board</Link>
        </div>
      </div>
    </Shell>
  );
}

function AdminLayout({ section, setSection, children, onLogout }: { section: AdminSection; setSection: (section: AdminSection) => void; children: ReactNode; onLogout: () => void }) {
  const items: { id: AdminSection; label: string; icon: typeof UsersRound }[] = [
    { id: 'roster', label: 'Roster & publish', icon: UsersRound },
    { id: 'settings', label: 'Competition settings', icon: Settings2 },
    { id: 'prizes', label: 'Prizes', icon: Trophy },
    { id: 'terms', label: 'Terms', icon: FileText },
    { id: 'snapshots', label: 'Snapshot history', icon: RotateCcw },
  ];
  return (
    <Shell>
      <div className="min-h-[100dvh] lg:grid lg:grid-cols-[250px_1fr]">
        <aside className="border-b border-line-soft bg-page p-6 lg:border-0 lg:border-r lg:p-8">
          <div className="flex items-center justify-between lg:block">
            <Brand compact />
            <button data-testid="button-admin-logout-mobile" onClick={onLogout} className="focus-ring p-2 ink-dim hover:text-[var(--gold-400)] lg:hidden"><LogOut size={16} /></button>
          </div>
          <div className="mt-12 hidden lg:block">
            <p className="eyebrow ink-dim">Control room</p>
            <nav className="mt-5 space-y-1">
              {items.map(({ id, label, icon: Icon }) => (
                <button data-testid={`button-admin-section-${id}`} key={id} onClick={() => setSection(id)} className={`focus-ring flex w-full items-center gap-3 border-l px-3 py-3 text-left text-sm transition-colors ${section === id ? 'border-[var(--gold-500)] bg-card-solid ink-pearl' : 'border-transparent ink-dim hover:ink-pearl'}`}>
                  <Icon size={15} strokeWidth={1.5} />{label}
                </button>
              ))}
            </nav>
          </div>
          <button data-testid="button-admin-logout" onClick={onLogout} className="focus-ring mt-16 hidden items-center gap-2 font-data text-[10px] uppercase tracking-[.15em] ink-dim hover:text-[var(--gold-400)] lg:flex"><LogOut size={14} /> Sign out</button>
        </aside>
        <main className="min-w-0">
          <div className="border-b border-line-soft px-6 py-6 lg:px-12">
            <div className="flex items-start justify-between">
              <div>
                <p className="eyebrow text-[var(--gold-500)]">Travel Black · admin</p>
                <h1 className="font-display mt-2 text-4xl tracking-[-.04em]">{items.find((item) => item.id === section)?.label}</h1>
              </div>
              <div className="hidden items-center gap-2 text-xs ink-dim sm:flex">
                <span className="h-2 w-2 rounded-full bg-[var(--gold-400)]" />Private session active
              </div>
            </div>
            <div className="mt-6 flex gap-1 overflow-x-auto lg:hidden">
              {items.map(({ id, label }) => (
                <button data-testid={`button-mobile-section-${id}`} key={id} onClick={() => setSection(id)} className={`focus-ring whitespace-nowrap border-b-2 px-3 py-2 font-data text-[9px] uppercase tracking-[.1em] ${section === id ? 'border-[var(--gold-500)] text-[var(--gold-300)]' : 'border-transparent ink-dim'}`}>{label}</button>
              ))}
            </div>
          </div>
          <div className="p-6 lg:p-12">{children}</div>
        </main>
      </div>
    </Shell>
  );
}

function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return (
    <div className={`mb-6 flex items-center gap-3 border px-4 py-3 text-xs ${error ? 'border-[var(--cognac-500)] text-[var(--gold-400)]' : 'border-[var(--cognac-500)]/50 ink-grey'}`}>
      <span className="h-1.5 w-1.5 bg-[var(--gold-500)]" />{children}
    </div>
  );
}

function RosterPanel() {
  const queryClient = useQueryClient();
  const upload = useCreateImport();
  const patchRow = useUpdateImportRow();
  const publish = usePublishImport();
  const imports = useGetAdminImports({ query: { queryKey: getGetAdminImportsQueryKey() } });
  const [label, setLabel] = useState('');
  const [raw, setRaw] = useState('');
  const [picked, setPicked] = useState<File | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [confirmDropped, setConfirmDropped] = useState(false);
  const [drafts, setDrafts] = useState<Record<number, RowDraft>>({});
  const [openImportId, setOpenImportId] = useState<number | null>(null);
  const resumed = useResumeReport(openImportId);

  useEffect(() => {
    if (!resumed.data) return;
    setReport(resumed.data);
    setFileName(resumed.data.importInfo.sourceFilename);
    setLabel(resumed.data.importInfo.reportingPeriod ?? '');
    setConfirmDropped(false);
    setDrafts({});
    setOpenImportId(null);
  }, [resumed.data]);

  const source = picked ?? (raw.trim().length > 0 ? new File([raw], 'paste.csv', { type: 'text/csv' }) : null);
  const importId = report?.importInfo.id ?? null;
  const needsDropConfirm = (report?.dropped.length ?? 0) > 0;
  const canPublish =
    report != null &&
    report.importInfo.status === 'pending_review' &&
    report.summary.publishable &&
    (!needsDropConfirm || confirmDropped);

  const submitUpload = () => {
    if (!source) return;
    upload.mutate(
      { data: { file: source, reportingPeriod: label } },
      {
        onSuccess: (data) => {
          setReport(data);
          setFileName(source.name);
          setConfirmDropped(false);
          setDrafts({});
          queryClient.invalidateQueries({ queryKey: getGetAdminImportsQueryKey() });
        },
      },
    );
  };

  const saveRow = (row: ImportRowReport) => {
    const draft = drafts[row.id] ?? defaultDraft(row);
    const body: ImportRowUpdate = {};
    if (draft.consultant !== row.consultant) body.consultant = draft.consultant.trim();
    if (draft.company !== row.company) body.company = draft.company.trim();
    if (draft.value !== String(row.value ?? '')) {
      const numeric = Number(draft.value.replace(/[^\d.,-]/g, '').replace(/,/g, ''));
      if (Number.isFinite(numeric)) body.value = numeric;
    }
    if (Object.keys(body).length === 0) return;
    patchRow.mutate(
      { id: importId as number, rowId: row.id, data: body },
      { onSuccess: (data) => { setReport(data); setDrafts((prev) => { const next = { ...prev }; delete next[row.id]; return next; }); } },
    );
  };

  const toggleRejected = (row: ImportRowReport, rejected: boolean) => {
    if (importId == null) return;
    patchRow.mutate(
      { id: importId, rowId: row.id, data: { rejected } },
      { onSuccess: (data) => { setReport(data); setDrafts((prev) => { const next = { ...prev }; delete next[row.id]; return next; }); } },
    );
  };

  const runPublish = () => {
    if (importId == null || !canPublish) return;
    publish.mutate(
      { id: importId, data: { confirmDropped } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetStandingsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetAdminSnapshotsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetAdminImportsQueryKey() });
          setReport(null);
          setDrafts({});
        },
      },
    );
  };

  const pendingReport = report;
  return (
    <div className="max-w-7xl">
      <Notice>Booking values are restricted to this private preview and are never sent to the public board.</Notice>
      <div className="grid gap-8 xl:grid-cols-[1fr_1fr]">
        <section className="border border-line-soft bg-card p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="eyebrow text-[var(--gold-500)]">1 / Import</p>
              <h2 className="font-display mt-2 text-2xl">Upload roster CSV</h2>
            </div>
            <Upload size={18} className="text-[var(--gold-600)]" />
          </div>
          <label className="mt-8 block">
            <span className="eyebrow ink-dim">Reporting period</span>
            <input data-testid="input-reporting-period" value={label} onChange={(event) => setLabel(event.target.value)} placeholder="e.g. September 2026" className="focus-ring mt-2 w-full border border-line bg-page px-3 py-3 text-sm outline-none" />
          </label>
          <label className="mt-5 flex cursor-pointer items-center gap-3 border border-dashed border-[var(--gold-600)]/50 bg-page px-4 py-4 text-xs text-[var(--gold-300)] hover:bg-card-solid">
            <Upload size={15} /><span>{picked ? picked.name : 'Choose a CSV file'}</span>
            <input data-testid="input-import-file" type="file" accept=".csv,text/csv" className="sr-only" onChange={(event) => setPicked(event.target.files?.[0] ?? null)} />
          </label>
          <label className="mt-5 block">
            <span className="eyebrow ink-dim">Or paste the roster</span>
            <textarea data-testid="textarea-roster-csv" value={raw} onChange={(event) => setRaw(event.target.value)} rows={7} placeholder={'Consultant, Company, Booking value\n"Vanessa, Cape Town, 1st", "Travel Co", 420000\nOne consultant per line. Quoted values with commas are supported.'} className="focus-ring mt-2 w-full resize-y border border-line bg-page px-3 py-3 font-data text-xs leading-relaxed outline-none" />
          </label>
          <button data-testid="button-validate-roster" onClick={submitUpload} disabled={upload.isPending || !source} className="focus-ring mt-5 flex items-center gap-2 border border-[var(--gold-600)] px-4 py-3 font-data text-[10px] uppercase tracking-[.14em] text-[var(--gold-300)] hover:bg-[var(--cognac-700)] disabled:opacity-50"><Upload size={14} /> {upload.isPending ? 'Validating on server' : 'Validate & upload'}</button>
        </section>
        <section className="border border-line-soft bg-card p-6">
          <div>
            <p className="eyebrow text-[var(--gold-500)]">2 / Review</p>
            <h2 className="font-display mt-2 text-2xl">Validation report</h2>
          </div>
          {pendingReport ? (
            <>
              <div className="mt-5 flex flex-wrap items-center gap-2 text-xs">
                <span className="border border-line-soft px-2 py-1 font-data ink-dim">{fileName ?? `Import #${pendingReport.importInfo.id}`}</span>
                <StatusChip status={pendingReport.importInfo.status} />
              </div>
              {pendingReport.reportIssues.map((issue, index) => (
                <div key={`${issue.code}-${index}`} className={`mt-3 flex items-start gap-2 border px-3 py-2 text-[11px] ${issue.level === 'error' ? 'border-[var(--cognac-500)] text-[var(--gold-400)]' : 'border-[var(--pearl-600)] text-[var(--gold-300)]'}`}>
                  <CircleAlert size={12} className="mt-0.5 shrink-0" /><span>{issue.message}</span>
                </div>
              ))}
              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {[['Total', pendingReport.summary.total], ['Valid', pendingReport.summary.valid], ['Errors', pendingReport.summary.error], ['New', pendingReport.summary.newCount], ['Changed', pendingReport.summary.changedCount], ['Dropped', pendingReport.summary.droppedCount]].map(([name, value]) => (
                  <div className="border border-line-soft bg-page p-3" key={name as string}>
                    <p className="eyebrow ink-dim">{name}</p>
                    <p className="mt-2 font-display text-2xl text-[var(--gold-500)]">{value}</p>
                  </div>
                ))}
              </div>
              {pendingReport.dropped.length > 0 && (
                <div className="mt-5 border border-[var(--cognac-500)]/50 p-4 text-xs">
                  <p className="eyebrow text-[var(--gold-400)]">Leaving the board</p>
                  <p className="mt-2 leading-relaxed ink-grey">These consultants are on the live board now but are missing from this upload:</p>
                  <p className="mt-2 font-data text-[var(--gold-400)]">{pendingReport.dropped.join(', ')}</p>
                  <label className="mt-4 flex gap-2 text-[var(--gold-400)]">
                    <input data-testid="input-confirm-dropped" type="checkbox" checked={confirmDropped} onChange={(event) => setConfirmDropped(event.target.checked)} /> I confirm the dropped consultants are intentional
                  </label>
                </div>
              )}
            </>
          ) : (
            <div className="mt-8 border border-dashed border-line-soft p-10 text-center">
              <UsersRound size={20} className="mx-auto ink-dim" />
              <p className="mt-4 text-sm ink-grey">No import yet. Validate a roster above to see the server-side report here.</p>
            </div>
          )}
        </section>
      </div>
      {pendingReport && (
        <section className="mt-8 border border-line-soft bg-card p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="eyebrow text-[var(--gold-500)]">3 / Rows</p>
              <h2 className="font-display mt-2 text-2xl">Review every row</h2>
            </div>
            <p className="max-w-md text-right text-[11px] leading-relaxed ink-dim">Fix values on error rows or exclude a row with the toggle. The server re-validates each correction.</p>
          </div>
          <div className="mt-6 max-h-[34rem] overflow-auto border-y border-line-soft">
            {pendingReport.rows.map((row) => <RowRow key={row.id} row={row} draft={drafts[row.id]} setDraft={(draft) => setDrafts((prev) => ({ ...prev, [row.id]: draft }))} onSave={() => saveRow(row)} onReject={(rejected) => toggleRejected(row, rejected)} busy={patchRow.isPending} />)}
            {pendingReport.rows.length === 0 && <div className="p-10 text-center text-sm ink-dim">No data rows were found in the file.</div>}
          </div>
        </section>
      )}
      {pendingReport && (
        <button data-testid="button-publish-import" onClick={runPublish} disabled={!canPublish || publish.isPending} className="focus-ring mt-8 flex w-full items-center justify-center gap-2 bg-gold py-4 font-data text-[10px] uppercase tracking-[.15em] text-[var(--onyx-900)] hover:bg-[var(--gold-400)] disabled:opacity-40"><Check size={14} /> {publish.isPending ? 'Publishing snapshot' : 'Publish this validated roster to the board'}</button>
      )}
      <section className="mt-12 border border-line-soft bg-card p-6">
        <div>
          <p className="eyebrow text-[var(--gold-500)]">Import history</p>
          <p className="mt-3 text-sm ink-grey">Every file, its validation report and the published snapshot are kept for audit.</p>
        </div>
        {imports.data && imports.data.length > 0 ? (
          <div className="mt-5 border-y border-line-soft">
            {imports.data.map((item) => (
              <div className="flex flex-col gap-3 border-b border-line-soft py-4 sm:flex-row sm:items-center sm:justify-between" key={item.id}>
                <div className="flex items-center gap-4">
                  <div>
                    <p className="text-sm text-[var(--gold-300)]">{item.reportingPeriod ?? `Import ${item.id}`}</p>
                    <p className="mt-1 font-data text-[10px] ink-dim">{item.sourceFilename ?? item.id} · {new Date(item.importedAt).toLocaleString('en-ZA')} · {item.validCount} valid / {item.errorCount} errors / {item.rejectedCount} excluded</p>
                    {item.publishedLabel && <p className="mt-1 font-data text-[10px] text-[var(--gold-500)]">Published as {item.publishedLabel}</p>}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <StatusChip status={item.status} />
                  <button data-testid={`button-open-import-${item.id}`} onClick={() => setOpenImportId(item.id)} disabled={item.status === 'published' || item.status === 'pending_review'} className="focus-ring flex items-center gap-2 self-start border border-line-soft px-3 py-2 font-data text-[10px] uppercase tracking-[.12em] ink-grey hover:border-[var(--gold-500)] hover:text-[var(--gold-400)]"><RotateCcw size={13} /> Open</button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-5 border border-dashed border-line-soft p-12 text-center text-sm ink-dim">No imports have been uploaded yet.</div>
        )}
      </section>
    </div>
  );
}

type RowDraft = { consultant: string; company: string; value: string };

function defaultDraft(row: ImportRowReport): RowDraft {
  return { consultant: row.consultant ?? '', company: row.company ?? '', value: row.value != null ? String(row.value) : '' };
}

function StatusChip({ status }: { status: string }) {
  const tone = status === 'published' ? 'bg-[var(--gold-500)]' : status === 'pending_review' ? 'bg-[var(--pearl-600)]' : 'bg-[var(--pearl-700)]';
  return (
    <span className={`px-2 py-1 font-data text-[9px] uppercase tracking-[.12em] text-[var(--onyx-900)] ${tone}`}>{status}</span>
  );
}

function useResumeReport(openImportId: number | null) {
  return useGetImportReport(openImportId ?? 0, {
    query: { enabled: openImportId != null, queryKey: getGetImportReportQueryKey(openImportId ?? 0) },
  });
}

function RowRow({ row, draft, setDraft, onSave, onReject, busy }: {
  row: ImportRowReport;
  draft: RowDraft | undefined;
  setDraft: (draft: RowDraft) => void;
  onSave: () => void;
  onReject: (rejected: boolean) => void;
  busy: boolean;
}) {
  const editing = row.errors.length > 0 || row.status === 'error';
  const excluded = row.status === 'rejected';
  const value = draft?.value ?? defaultDraft(row).value;
  const movementLabel = row.movement > 0 ? `+${row.movement}` : String(row.movement);
  return (
    <div className="border-b border-line-soft py-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <span className="w-12 shrink-0 font-data text-xs text-[var(--gold-600)]">{String(row.rowNumber).padStart(2, '0')}</span>
        {editing ? (
          <>
            <input data-testid={`input-row-consultant-${row.id}`} value={draft?.consultant ?? row.consultant ?? ''} onChange={(event) => setDraft({ consultant: event.target.value, company: draft?.company ?? row.company ?? '', value })} className="focus-ring w-full min-w-0 flex-none basis-1/4 border border-line bg-page px-2 py-2 font-data text-xs outline-none" placeholder="Consultant" />
            <input data-testid={`input-row-company-${row.id}`} value={draft?.company ?? row.company ?? ''} onChange={(event) => setDraft({ consultant: draft?.consultant ?? row.consultant ?? '', company: event.target.value, value })} className="focus-ring w-full min-w-0 flex-none basis-1/4 border border-line bg-page px-2 py-2 font-data text-xs outline-none" placeholder="Company" />
            <input data-testid={`input-row-value-${row.id}`} value={value} onChange={(event) => setDraft({ consultant: draft?.consultant ?? row.consultant ?? '', company: draft?.company ?? row.company ?? '', value: event.target.value })} className="focus-ring w-full min-w-0 flex-none basis-1/5 border border-line bg-page px-2 py-2 font-data text-xs outline-none" placeholder="Value" />
            <button data-testid={`button-save-row-${row.id}`} onClick={onSave} disabled={busy} className="focus-ring shrink-0 border border-[var(--gold-600)] px-3 py-2 font-data text-[9px] uppercase tracking-[.12em] text-[var(--gold-300)] hover:bg-[var(--cognac-700)] disabled:opacity-40"><Save size={12} className="mr-1 inline" /> Save</button>
          </>
        ) : (
          <>
            <span className={`min-w-0 flex-none text-sm ${excluded ? 'text-[var(--pearl-600)] line-through' : 'ink-pearl'}`}>{row.consultant}</span>
            <span className="min-w-0 flex-none basis-1/4 truncate text-xs ink-dim">{row.company}</span>
            <span className="min-w-0 flex-none basis-1/5 font-data text-xs ink-grey">R {row.value != null ? row.value.toLocaleString('en-ZA') : '–'}</span>
            {!excluded && (
              <span className={`hidden flex-none font-data text-[10px] ${row.movement > 0 ? 'text-[var(--gold-400)]' : row.movement < 0 ? 'text-[var(--cognac-300)]' : 'ink-dim'} sm:inline`}>
                {row.position != null ? <>#{row.position} · </> : null}{row.isNew ? 'new' : movementLabel === '0' ? 'no move' : `${movementLabel} ▲`}
              </span>
            )}
          </>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-3">
          {excluded ? (
            <button data-testid={`button-restore-row-${row.id}`} onClick={() => onReject(false)} disabled={busy} className="focus-ring border border-line-soft px-3 py-2 font-data text-[9px] uppercase tracking-[.12em] ink-grey hover:border-[var(--gold-500)] hover:text-[var(--gold-400)]">Restore</button>
          ) : (
            <button data-testid={`button-reject-row-${row.id}`} onClick={() => onReject(true)} disabled={busy} className="focus-ring border border-line-soft px-3 py-2 font-data text-[9px] uppercase tracking-[.12em] ink-grey hover:border-[var(--cognac-500)] hover:text-[var(--gold-400)]">Exclude</button>
          )}
        </span>
      </div>
      {(row.errors.length > 0 || row.warnings.length > 0) && (
        <div className="mt-2 space-y-1 pl-12">
          {row.errors.map((issue) => <p key={issue.code} className="text-[11px] text-[var(--gold-400)]"><CircleAlert size={11} className="mr-1 inline" />{issue.message}</p>)}
          {row.warnings.map((issue) => <p key={issue.code} className="text-[11px] ink-dim">{issue.message}</p>)}
        </div>
      )}
    </div>
  );
}

function toDateTimeLocal(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return value.slice(0, 16);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function SettingsPanel() {
  const query = useGetAdminSettings({ query: { queryKey: getGetAdminSettingsQueryKey() } });
  const update = useUpdateAdminSettings();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<Settings | undefined>(undefined);
  useEffect(() => { if (query.data) setForm({ ...query.data, opensAt: toDateTimeLocal(query.data.opensAt), closesAt: toDateTimeLocal(query.data.closesAt) }); }, [query.data]);
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!form) return;
    update.mutate({ data: form }, { onSuccess: (data) => { setForm({ ...data, opensAt: toDateTimeLocal(data.opensAt), closesAt: toDateTimeLocal(data.closesAt) }); queryClient.invalidateQueries({ queryKey: getGetAdminSettingsQueryKey() }); queryClient.invalidateQueries({ queryKey: getGetStandingsQueryKey() }); } });
  };
  if (query.isError) return <div className="max-w-3xl border border-[var(--cognac-500)] bg-card p-8 text-sm text-[var(--gold-400)]">Could not load the competition settings. Return to the board and try again.</div>;
  if (!form) return (
    <div className="max-w-3xl border border-line-soft bg-card p-6 sm:p-8">
      <div className="h-4 w-44 animate-pulse bg-[var(--onyx-800)]" />
      <div className="mt-8 grid gap-5 sm:grid-cols-2">{[0, 1, 2, 3, 4, 5, 6].map((n) => <div className="h-14 animate-pulse bg-page" key={n} />)}</div>
      <div className="mt-5 h-24 animate-pulse bg-page" />
    </div>
  );
  const fields: { key: keyof Settings; label: string; hint?: string }[] = [
    { key: 'routeKm', label: 'Route distance (km)', hint: 'Sets the full race distance. Longer routes reward consultants who add ground late in the race.' },
    { key: 'packKm', label: 'Pack distance (km)', hint: 'Controls how tightly the board reads. A small pack distance keeps the field close and dramatically contested.' },
    { key: 'cadence', label: 'Update cadence' },
    { key: 'updatedLabel', label: 'Visible update label' },
    { key: 'opensAt', label: 'Competition opens' },
    { key: 'closesAt', label: 'Competition closes' },
    { key: 'contactEmail', label: 'Contact email' },
  ];
  return (
    <form onSubmit={save} className="max-w-3xl border border-line-soft bg-card p-6 sm:p-8">
      <p className="eyebrow text-[var(--gold-500)]">Board configuration</p>
      <p className="mt-3 text-sm leading-relaxed ink-grey">These settings shape the public board without exposing any commercial data.</p>
      <div className="mt-8 grid gap-5 sm:grid-cols-2">
        {fields.map(({ key, label, hint }) => (
          <label className="block" key={key}>
            <span className="eyebrow ink-dim">{label}</span>
            <input
              data-testid={`input-settings-${key}`}
              type={key.endsWith('At') ? 'datetime-local' : key.includes('Km') ? 'number' : 'text'}
              value={String(form[key])}
              onChange={(event) => setForm({ ...form, [key]: key.includes('Km') ? Number(event.target.value) : event.target.value })}
              className="focus-ring mt-2 w-full border border-line bg-page px-3 py-3 text-sm outline-none"
            />
            {hint && <span className="mt-2 block text-[11px] leading-relaxed ink-dim">{hint}</span>}
          </label>
        ))}
      </div>
      <label className="mt-5 block">
        <span className="eyebrow ink-dim">Legend copy</span>
        <textarea data-testid="input-settings-legendBody" rows={4} value={form.legendBody} onChange={(event) => setForm({ ...form, legendBody: event.target.value })} className="focus-ring mt-2 w-full border border-line bg-page px-3 py-3 text-sm leading-relaxed outline-none" />
      </label>
      <button data-testid="button-save-settings" className="focus-ring mt-6 flex items-center gap-2 bg-gold px-5 py-3 font-data text-[10px] uppercase tracking-[.15em] text-[var(--onyx-900)] hover:bg-[var(--gold-400)] disabled:opacity-50" disabled={update.isPending}><Save size={14} />{update.isPending ? 'Saving' : 'Save settings'}</button>
    </form>
  );
}

function PrizesPanel() {
  const query = useGetAdminPrizes({ query: { queryKey: getGetAdminPrizesQueryKey() } });
  const update = useUpdateAdminPrizes();
  const queryClient = useQueryClient();
  const [prizes, setPrizes] = useState<Prize[]>([]);
  const current = prizes.length ? prizes : query.data ?? [];
  const change = (id: number, key: keyof Prize, value: string) => setPrizes(current.map((prize) => prize.id === id ? { ...prize, [key]: key === 'sortOrder' ? Number(value) : value } : prize));
  const save = () => update.mutate({ data: { prizes: current.map(({ id: _id, ...prize }) => prize) } }, { onSuccess: (data) => { setPrizes(data); queryClient.invalidateQueries({ queryKey: getGetAdminPrizesQueryKey() }); queryClient.invalidateQueries({ queryKey: getGetPrizesQueryKey() }); } });
  return (
    <div className="max-w-4xl">
      <div className="mb-6 flex items-end justify-between">
        <div>
          <p className="eyebrow text-[var(--gold-500)]">Published reward list</p>
          <p className="mt-3 text-sm ink-grey">Draft prizes remain private until marked ready.</p>
        </div>
        <button data-testid="button-save-prizes" onClick={save} disabled={!current.length || update.isPending} className="focus-ring flex items-center gap-2 bg-gold px-4 py-3 font-data text-[10px] uppercase tracking-[.15em] text-[var(--onyx-900)] disabled:opacity-40"><Save size={14} /> Save</button>
      </div>
      <div className="space-y-3">
        {current.map((prize) => (
          <div className="border border-line-soft bg-card p-5" key={prize.id}>
            <div className="mb-4 flex items-center justify-between">
              <span className="font-data text-xs text-[var(--gold-600)]">{prize.rankLabel}</span>
              <label className="flex items-center gap-2 font-data text-[9px] uppercase tracking-[.1em] ink-dim">
                <input data-testid={`input-prize-draft-${prize.id}`} type="checkbox" checked={prize.isDraft} onChange={(event) => setPrizes(current.map((item) => item.id === prize.id ? { ...item, isDraft: event.target.checked } : item))} /> Draft
              </label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label>
                <span className="eyebrow ink-dim">Title</span>
                <input data-testid={`input-prize-title-${prize.id}`} value={prize.title} onChange={(event) => change(prize.id, 'title', event.target.value)} className="focus-ring mt-2 w-full border border-line bg-page px-3 py-2 text-sm outline-none" />
              </label>
              <label>
                <span className="eyebrow ink-dim">Tier</span>
                <input data-testid={`input-prize-tier-${prize.id}`} value={prize.tierLabel} onChange={(event) => change(prize.id, 'tierLabel', event.target.value)} className="focus-ring mt-2 w-full border border-line bg-page px-3 py-2 text-sm outline-none" />
              </label>
            </div>
            <label className="mt-4 block">
              <span className="eyebrow ink-dim">Detail</span>
              <textarea data-testid={`input-prize-detail-${prize.id}`} rows={2} value={prize.detail} onChange={(event) => change(prize.id, 'detail', event.target.value)} className="focus-ring mt-2 w-full border border-line bg-page px-3 py-2 text-sm outline-none" />
            </label>
          </div>
        ))}
        {!current.length && <div className="border border-dashed border-line-soft p-12 text-center text-sm ink-dim">No prizes have been configured yet.</div>}
      </div>
    </div>
  );
}

function TermsPanel() {
  const query = useGetAdminTerms({ query: { queryKey: getGetAdminTermsQueryKey() } });
  const update = useUpdateAdminTerms();
  const queryClient = useQueryClient();
  const [terms, setTerms] = useState<string[]>([]);
  const current = terms.length ? terms : query.data?.terms ?? [];
  const save = () => update.mutate({ data: { terms: current } }, { onSuccess: (data) => { setTerms(data.terms); queryClient.invalidateQueries({ queryKey: getGetAdminTermsQueryKey() }); queryClient.invalidateQueries({ queryKey: getGetTermsQueryKey() }); } });
  return (
    <div className="max-w-3xl">
      <div className="mb-6 flex items-end justify-between">
        <div>
          <p className="eyebrow text-[var(--gold-500)]">Public terms</p>
          <p className="mt-3 text-sm ink-grey">One statement per field. Keep them clear and audit-ready.</p>
        </div>
        <button data-testid="button-save-terms" onClick={save} className="focus-ring flex items-center gap-2 bg-gold px-4 py-3 font-data text-[10px] uppercase tracking-[.15em] text-[var(--onyx-900)]"><Save size={14} /> Save</button>
      </div>
      <div className="space-y-3">
        {current.map((term, index) => (
          <div className="flex gap-3" key={index}>
            <span className="pt-3 font-data text-xs text-[var(--gold-600)]">{String(index + 1).padStart(2, '0')}</span>
            <textarea data-testid={`input-term-${index}`} value={term} onChange={(event) => setTerms(current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} rows={3} className="focus-ring w-full border border-line bg-card px-3 py-3 text-sm leading-relaxed outline-none" />
          </div>
        ))}
        {!current.length && <div className="border border-dashed border-line-soft p-12 text-center text-sm ink-dim">No terms have been configured yet.</div>}
      </div>
    </div>
  );
}

function SnapshotsPanel() {
  const query = useGetAdminSnapshots({ query: { queryKey: getGetAdminSnapshotsQueryKey() } });
  const revert = useRevertSnapshot();
  const queryClient = useQueryClient();
  const snapshots = query.data ?? [];
  return (
    <div className="max-w-4xl">
      <div className="mb-6">
        <p className="eyebrow text-[var(--gold-500)]">Publication history</p>
        <p className="mt-3 text-sm ink-grey">Every publish creates a recoverable point in the race.</p>
      </div>
      <div className="border-y border-line-soft">
        {snapshots.map((snapshot) => (
          <div className="flex flex-col gap-4 border-b border-line-soft py-5 sm:flex-row sm:items-center sm:justify-between" key={snapshot.id}>
            <div className="flex items-center gap-4">
              <span className={`h-2 w-2 rounded-full ${snapshot.isLive ? 'bg-[var(--gold-400)]' : 'bg-[var(--pearl-600)]'}`} />
              <div>
                <p className="font-display text-xl">{snapshot.label}</p>
                <p className="mt-1 font-data text-[10px] ink-dim">{new Date(snapshot.publishedAt).toLocaleString('en-ZA')} · {snapshot.entryCount} entries</p>
              </div>
            </div>
            {snapshot.isLive ? (
              <span className="eyebrow text-[var(--gold-400)]">Live now</span>
            ) : (
              <button data-testid={`button-revert-snapshot-${snapshot.id}`} onClick={() => { if (window.confirm(`Revert the public board to ${snapshot.label}?`)) revert.mutate({ id: snapshot.id }, { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getGetStandingsQueryKey() }); queryClient.invalidateQueries({ queryKey: getGetAdminSnapshotsQueryKey() }); } }); }} className="focus-ring flex items-center gap-2 self-start border border-line-soft px-3 py-2 font-data text-[10px] uppercase tracking-[.12em] ink-grey hover:border-[var(--gold-500)] hover:text-[var(--gold-400)]"><RotateCcw size={13} /> Revert</button>
            )}
          </div>
        ))}
        {!snapshots.length && <div className="p-12 text-center text-sm ink-dim">No snapshots have been published.</div>}
      </div>
    </div>
  );
}

function AdminPage() {
  const session = useGetAdminSession({ query: { queryKey: getGetAdminSessionQueryKey() } });
  const logout = useAdminLogout();
  const [section, setSection] = useState<AdminSection>('roster');
  const [, setLocation] = useLocation();
  const client = useQueryClient();
  if (session.isLoading) return <Shell><div className="min-h-[100dvh] p-8"><div className="h-5 w-36 animate-pulse bg-[var(--onyx-800)]" /><div className="mt-16 h-10 w-72 animate-pulse bg-[var(--onyx-800)]" /></div></Shell>;
  if (!session.data?.authenticated) return <AdminLogin onLoggedIn={() => { client.invalidateQueries({ queryKey: getGetAdminSessionQueryKey() }); }} />;
  const logoutNow = () => logout.mutate(undefined, { onSuccess: () => { client.invalidateQueries({ queryKey: getGetAdminSessionQueryKey() }); setLocation('/admin'); } });
  return <AdminLayout section={section} setSection={setSection} onLogout={logoutNow}>{section === 'roster' && <RosterPanel />}{section === 'settings' && <SettingsPanel />}{section === 'prizes' && <PrizesPanel />}{section === 'terms' && <TermsPanel />}{section === 'snapshots' && <SnapshotsPanel />}</AdminLayout>;
}

function Router() {
  return <ErrorBoundary resetKey={useLocation()[0]}><Switch><Route path="/" component={PublicPage} /><Route path="/admin" component={AdminPage} /><Route component={NotFound} /></Switch></ErrorBoundary>;
}

function App() {
  const [boot, setBoot] = useState(() => !prefersReducedMotion && !sessionSeenOnce());
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (!boot) return;
    const timers: number[] = [];
    timers.push(window.setTimeout(() => setLeaving(true), 1150));
    timers.push(window.setTimeout(() => setBoot(false), 1750));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [boot]);
  return (
    <>
      {boot && <Preloader leaving={leaving} />}
      <QueryClientProvider client={queryClient}><WouterRouter base={BASE}><Router /></WouterRouter></QueryClientProvider>
    </>
  );
}

export default App;