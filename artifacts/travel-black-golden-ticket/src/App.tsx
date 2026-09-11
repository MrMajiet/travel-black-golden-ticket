import { type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import {
  getGetAdminPrizesQueryKey,
  getGetAdminSessionQueryKey,
  getGetAdminSettingsQueryKey,
  getGetAdminSnapshotsQueryKey,
  getGetAdminTermsQueryKey,
  getGetPrizesQueryKey,
  getGetStandingsQueryKey,
  getGetTermsQueryKey,
  useAdminLogin,
  useAdminLogout,
  useGetAdminPrizes,
  useGetAdminSession,
  useGetAdminSettings,
  useGetAdminSnapshots,
  useGetAdminTerms,
  useGetPrizes,
  useGetStandings,
  useGetTerms,
  usePreviewStandings,
  usePublishStandings,
  useRevertSnapshot,
  useUpdateAdminPrizes,
  useUpdateAdminSettings,
  useUpdateAdminTerms,
  type Pack,
  type Prize,
  type Settings,
  type Standings,
} from '@workspace/api-client-react';
import { ArrowDown, ArrowUp, Check, CircleAlert, Eye, FileText, KeyRound, LockKeyhole, LogOut, Minus, RotateCcw, Save, Settings2, Trophy, Upload, UsersRound } from 'lucide-react';
import { ErrorBoundary } from '@/components/error-boundary';
import NotFound from '@/pages/not-found';
import { Link, Route, Switch, Router as WouterRouter, useLocation } from 'wouter';
import './index.css';

const queryClient = new QueryClient();

/* ==========================================================================
   BRAND ASSET PATHS
   Drop the supplied PNGs into /public/brand/ using these exact filenames.
   If a file is missing the page falls back to a typographic lockup, so it
   never renders a broken image.
   ========================================================================== */
const ASSET_LOGO = '/brand/travelblackprimarylogopearl.png';
const ASSET_CREST = '/brand/travelblackemblempearl.png';

/* ========================================================================== */

const fallbackStandings: Standings = {
  updatedLabel: 'Standings update · 14 June 2025, 09:00 SAST',
  cadence: 'Updated every Monday at 09:00 SAST',
  closesAt: '2025-12-31T23:59:59+02:00',
  consultantCount: 48,
  agencyCount: 17,
  tightestFight: { a: 'Ava Mokoena', b: 'Liam Botha', km: 8.4 },
  biggestClimber: { name: 'Thando Ndlovu', places: 7 },
  packs: [
    { name: 'The lead pack', count: 3, entries: [{ position: 1, consultant: 'Ava Mokoena', company: 'Luxe Routes', gapKm: null, backKm: 0, xPct: 100, movement: 0, isNew: false, history: [3, 2, 2, 1, 1] }, { position: 2, consultant: 'Liam Botha', company: 'The Travel Atelier', gapKm: 8.4, backKm: 8.4, xPct: 92, movement: 1, isNew: false, history: [1, 1, 3, 3, 2] }, { position: 3, consultant: 'Thando Ndlovu', company: 'Kalahari House', gapKm: 21.8, backKm: 30.2, xPct: 79, movement: 7, isNew: true, history: [10, 9, 7, 5, 3] }] },
    { name: 'The chasing pack', count: 4, entries: [{ position: 4, consultant: 'Mia Jacobs', company: 'North & Wild', gapKm: 39.2, backKm: 69.4, xPct: 62, movement: -1, isNew: false, history: [2, 3, 4, 3, 4] }, { position: 5, consultant: 'Kea Molefe', company: 'Sable & Coast', gapKm: 12.9, backKm: 82.3, xPct: 55, movement: 2, isNew: false, history: [8, 7, 7, 6, 5] }, { position: 6, consultant: 'Owen Naidoo', company: 'Rare Earth Travel', gapKm: 9.1, backKm: 91.4, xPct: 51, movement: -2, isNew: false, history: [4, 4, 5, 5, 6] }, { position: 7, consultant: 'Laila Khan', company: 'Blue Hour Journeys', gapKm: 14.5, backKm: 105.9, xPct: 42, movement: 0, isNew: false, history: [7, 8, 8, 7, 7] }] },
    { name: 'The back of the field', count: 4, entries: [{ position: 8, consultant: 'Sizwe Dlamini', company: 'Contour Travel', gapKm: 80.2, backKm: 186.1, xPct: 30, movement: 3, isNew: false, history: [12, 11, 11, 10, 8] }, { position: 9, consultant: 'Nina van Wyk', company: 'Atlas & Ash', gapKm: 13.3, backKm: 199.4, xPct: 20, movement: -1, isNew: false, history: [6, 6, 9, 9, 9] }, { position: 10, consultant: 'Noah Petersen', company: 'Golden Mile', gapKm: 11.7, backKm: 211.1, xPct: 14, movement: 1, isNew: false, history: [11, 12, 10, 11, 10] }, { position: 11, consultant: 'Zanele Radebe', company: 'Juniper Journeys', gapKm: 15.6, backKm: 226.7, xPct: 7, movement: -3, isNew: false, history: [5, 5, 6, 8, 11] }] },
  ],
};

/* ==========================================================================
   HOOKS
   ========================================================================== */

/** Adds `is-in` to an element the first time it scrolls into view. */
function useReveal<T extends HTMLElement>(threshold = 0.15) {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      node.classList.add('is-in');
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((entry) => { if (entry.isIntersecting) { entry.target.classList.add('is-in'); observer.unobserve(entry.target); } }),
      { threshold, rootMargin: '0px 0px -8% 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [threshold]);
  return ref;
}

/** Counts a number up from zero once `active` turns true. */
function useCountUp(target: number, active: boolean, duration = 1100) {
  const [value, setValue] = useState(active ? target : 0);
  useEffect(() => {
    if (!active) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setValue(target); return; }
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(target * eased);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, active, duration]);
  return value;
}

/** Resolves true only if the brand asset actually loads. */
function useAsset(src: string) {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    const image = new Image();
    image.onload = () => setOk(true);
    image.onerror = () => setOk(false);
    image.src = src;
  }, [src]);
  return ok === true;
}

/* ==========================================================================
   SHARED HELPERS
   ========================================================================== */

const ordinal = (n: number) => {
  const rem100 = n % 100;
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
};
const km = (n: number) => `${n % 1 === 0 ? n.toLocaleString('en-ZA') : n.toFixed(1)} km`;

/* ==========================================================================
   BRAND MARK
   ========================================================================== */

function BrandLockup({ width = 158, gold = false }: { width?: number; gold?: boolean }) {
  const hasLogo = useAsset(ASSET_LOGO);
  if (hasLogo) {
    return (
      <div
        role="img"
        aria-label="Travel Black, Driven by Excellence, South Africa"
        className={`tb-logo-mask ${gold ? 'is-gold' : ''}`}
        style={{
          width, aspectRatio: '440 / 306',
          WebkitMaskImage: `url(${ASSET_LOGO})`,
          maskImage: `url(${ASSET_LOGO})`,
        }}
      />
    );
  }
  return (
    <div className="tb-lockup" style={{ width: width * 1.35 }} data-testid="brand-mark">
      <div className="tb-word" style={{ fontSize: Math.max(13, width * 0.155) }}>TRAVEL BLACK</div>
      <div className="tb-divider" />
      <div className="tb-sub" style={{ fontSize: Math.max(7, width * 0.052) }}>Driven by Excellence</div>
    </div>
  );
}

function MarkInline({ compact = false }: { compact?: boolean }) {
  const hasCrest = useAsset(ASSET_CREST);
  return (
    <div className="flex items-center gap-3" data-testid="brand-mark">
      {hasCrest ? (
        <div className="tb-crest" style={{ width: 26, margin: 0, animation: 'none', WebkitMaskImage: `url(${ASSET_CREST})`, maskImage: `url(${ASSET_CREST})` }} />
      ) : (
        <div className="tb-crest-fallback" style={{ width: 22, height: 22, margin: 0, animation: 'none' }}><span>TB</span></div>
      )}
      <div className={compact ? 'hidden sm:block' : ''}>
        <p className="font-data text-[9px] tracking-[.28em] text-[var(--gold-200)]">TRAVEL BLACK</p>
        <p className="font-data text-[8px] tracking-[.18em] text-[var(--pearl-faint)]">THE GOLDEN TICKET</p>
      </div>
    </div>
  );
}

/* ==========================================================================
   PRELOADER
   ========================================================================== */

function Preloader() {
  const [out, setOut] = useState(false);
  const [gone, setGone] = useState(() => {
    if (typeof window === 'undefined') return true;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    return sessionStorage.getItem('tb-intro') === 'done';
  });

  useEffect(() => {
    if (gone) return;
    const leave = () => { setOut(true); sessionStorage.setItem('tb-intro', 'done'); window.setTimeout(() => setGone(true), 950); };
    const timer = window.setTimeout(leave, 1400);
    window.addEventListener('keydown', leave, { once: true });
    window.addEventListener('pointerdown', leave, { once: true });
    return () => { window.clearTimeout(timer); window.removeEventListener('keydown', leave); window.removeEventListener('pointerdown', leave); };
  }, [gone]);

  if (gone) return null;
  return (
    <div className={`tb-preloader ${out ? 'is-out' : ''}`} aria-hidden="true">
      <div className="tb-preloader-inner">
        <BrandLockup width={150} />
        <div className="tb-preloader-bar" />
      </div>
    </div>
  );
}

/* ==========================================================================
   SHELL AND NAV
   ========================================================================== */

function Shell({ children }: { children: ReactNode }) {
  return <div className="tb-grain min-h-[100dvh]" style={{ background: 'var(--ink)', color: 'var(--pearl)' }}>{children}</div>;
}

function PublicNav() {
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 80);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <header
      className="fixed top-0 left-0 right-0 z-40 transition-all duration-500"
      style={{
        borderBottom: `1px solid ${solid ? 'var(--hair)' : 'transparent'}`,
        background: solid ? 'rgba(7,6,5,.82)' : 'transparent',
        backdropFilter: solid ? 'blur(14px)' : 'none',
      }}
    >
      <div className="mx-auto flex max-w-[1400px] items-center justify-between px-6 py-4 lg:px-12">
        <MarkInline />
        <nav className="hidden items-center gap-8 md:flex">
          {[['#standings', 'Standings'], ['#prizes', 'Prizes'], ['#terms', 'Terms']].map(([href, label]) => (
            <a key={href} data-testid={`link-${label.toLowerCase()}`} href={href} className="eyebrow eyebrow-quiet transition-colors hover:text-[var(--gold-200)]">{label}</a>
          ))}
        </nav>
        <Link data-testid="link-admin" href="/admin" className="eyebrow eyebrow-quiet transition-colors hover:text-[var(--gold-200)]">
          Admin <span className="ml-1.5 text-[var(--gold-500)]">↗</span>
        </Link>
      </div>
    </header>
  );
}

/* ==========================================================================
   COUNTDOWN
   ========================================================================== */

function Countdown({ closesAt }: { closesAt: string }) {
  const target = useMemo(() => new Date(closesAt).getTime(), [closesAt]);
  const valid = Number.isFinite(target);
  const [remaining, setRemaining] = useState(() => (valid ? Math.max(0, target - Date.now()) : 0));

  useEffect(() => {
    if (!valid) return;
    const timer = window.setInterval(() => setRemaining(Math.max(0, target - Date.now())), 1000);
    return () => window.clearInterval(timer);
  }, [target, valid]);

  const seconds = Math.floor(remaining / 1000);
  const units = [
    { n: Math.floor(seconds / 86400), l: 'Days', pad: false },
    { n: Math.floor(seconds / 3600) % 24, l: 'Hrs', pad: true },
    { n: Math.floor(seconds / 60) % 60, l: 'Min', pad: true },
    { n: seconds % 60, l: 'Sec', pad: true },
  ];
  const closingDate = valid
    ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(target))
    : closesAt;

  /* If the API hands back a display string rather than a date the clock would
     sit on zeros, which looks broken. Show the closing date instead. */
  if (!valid) {
    return (
      <p className="font-data text-[13px] uppercase tracking-[.18em]" style={{ color: 'var(--gold-300)' }}>
        Closes {closingDate}
      </p>
    );
  }

  return (
    <div aria-live="off">
      <span className="sr-only">Competition closes on {closingDate}</span>
      <div className="tb-clock">
        {units.map((unit, index) => (
          <div key={unit.l} className="contents">
            {index > 0 && <span className="tb-clock-sep">&bull;</span>}
            <div className="tb-clock-u">
              <span key={`${unit.l}-${unit.n}`} className={`tb-clock-n ${index === 0 ? 'is-gold' : ''} ${unit.l === 'Sec' ? 'tb-tick' : ''}`}>
                {unit.pad ? String(unit.n).padStart(2, '0') : unit.n}
              </span>
              <span className="tb-clock-l">{unit.l}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ==========================================================================
   HERO
   ========================================================================== */

function Hero({ standings }: { standings: Standings }) {
  const ref = useReveal<HTMLDivElement>(0.05);
  useEffect(() => { const node = ref.current; if (node) window.setTimeout(() => node.classList.add('is-in'), 60); }, [ref]);

  return (
    <section className="relative isolate overflow-hidden" style={{ minHeight: '92vh' }}>
      <div className="tb-aura" style={{ top: '-8%' }} />
      <div className="tb-halftone" />
      {/* concentric rings, a quiet nod to a compass rose */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-40 top-24 hidden h-[600px] w-[600px] rounded-full lg:block"
        style={{ border: '1px solid rgba(201,162,39,.16)', transform: 'rotate(30deg)' }}
      >
        <div className="absolute inset-12 rounded-full" style={{ border: '1px solid rgba(230,200,104,.10)' }} />
        <div className="absolute inset-32 rounded-full" style={{ border: '1px solid rgba(201,162,39,.13)' }} />
      </div>

      <div ref={ref} className="tb-reveal relative mx-auto flex min-h-[92vh] max-w-[1400px] flex-col justify-center px-6 pb-20 pt-32 lg:px-12">
        <div className="mx-auto max-w-4xl text-center">
          <BrandLockup width={150} />
          <p className="eyebrow mt-8">Consultant Competition</p>

          <h1 className="font-display mt-5 text-[clamp(3.2rem,10vw,8.5rem)] leading-[.9] tracking-[-.03em]">
            <span className="tb-line"><span>The</span></span>
            <span className="tb-line">
              <span style={{ color: 'var(--gold-200)', fontStyle: 'italic', textShadow: '0 0 70px rgba(230,200,104,.4)' }}>Golden Ticket</span>
            </span>
          </h1>

          <p className="mx-auto mt-8 max-w-md text-base leading-relaxed" style={{ color: 'var(--pearl-dim)' }}>
            Every booking you send us moves you up the field. Three consultants finish in front.
          </p>

          <div className="mx-auto mt-10 max-w-lg">
            <Countdown closesAt={standings.closesAt} />
          </div>
        </div>
      </div>

      <span className="eyebrow eyebrow-quiet absolute bottom-7 left-1/2 hidden -translate-x-1/2 lg:block">Scroll</span>
      <div className="tb-rule absolute bottom-0 left-0 right-0" />
    </section>
  );
}

/* ==========================================================================
   PODIUM
   ========================================================================== */

const PLINTH_HEIGHT: Record<number, number> = { 1: 118, 2: 88, 3: 70 };

function Plinth({ place }: { place: number }) {
  const h = PLINTH_HEIGHT[place] ?? 70;
  const W = 100, dx = 17, dy = -13, pad = 2;
  const x0 = pad, y0 = pad - dy;
  const vbW = W + dx + pad * 2, vbH = h - dy + pad * 2;
  const front = `${x0},${y0} ${x0 + W},${y0} ${x0 + W},${y0 + h} ${x0},${y0 + h}`;
  const top = `${x0},${y0} ${x0 + W},${y0} ${x0 + W + dx},${y0 + dy} ${x0 + dx},${y0 + dy}`;
  const side = `${x0 + W},${y0} ${x0 + W + dx},${y0 + dy} ${x0 + W + dx},${y0 + dy + h} ${x0 + W},${y0 + h}`;
  const g = `tbp${place}`;

  return (
    <svg viewBox={`0 0 ${vbW} ${vbH}`} role="presentation" aria-hidden="true">
      <defs>
        <linearGradient id={`${g}f`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6E5416" /><stop offset="42%" stopColor="#241B08" /><stop offset="100%" stopColor="#060504" />
        </linearGradient>
        <linearGradient id={`${g}sh`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="rgba(247,236,196,0)" />
          <stop offset="26%" stopColor="rgba(247,236,196,.16)" />
          <stop offset="44%" stopColor="rgba(247,236,196,0)" />
          <stop offset="100%" stopColor="rgba(247,236,196,0)" />
        </linearGradient>
        <linearGradient id={`${g}t`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#E0C25C" /><stop offset="100%" stopColor="#8A6A22" />
        </linearGradient>
        <linearGradient id={`${g}s`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#33270C" /><stop offset="100%" stopColor="#080604" />
        </linearGradient>
        <linearGradient id={`${g}e`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="rgba(247,236,196,.15)" /><stop offset="42%" stopColor="rgba(247,236,196,.95)" /><stop offset="100%" stopColor="rgba(247,236,196,.2)" />
        </linearGradient>
        <linearGradient id={`${g}r`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(247,236,196,.6)" /><stop offset="100%" stopColor="rgba(247,236,196,0)" />
        </linearGradient>
      </defs>
      <polygon points={side} fill={`url(#${g}s)`} />
      <polygon points={front} fill={`url(#${g}f)`} />
      <polygon points={front} fill={`url(#${g}sh)`} />
      <polygon points={top} fill={`url(#${g}t)`} />
      <line x1={x0} y1={y0} x2={x0 + W} y2={y0} stroke={`url(#${g}e)`} strokeWidth="1.2" />
      <line x1={x0} y1={y0} x2={x0} y2={y0 + h} stroke={`url(#${g}r)`} strokeWidth="1" />
      <text
        x={x0 + W / 2} y={y0 + h * 0.62} textAnchor="middle"
        fontFamily="Bodoni Moda, serif" fontSize={Math.min(h * 0.66, 54)}
        fill="#F7ECC4" fillOpacity="0.15"
      >{place}</text>
    </svg>
  );
}

function PodiumColumn({ entry, place }: { entry: Pack['entries'][number]; place: number }) {
  const hasCrest = useAsset(ASSET_CREST);
  const label = entry.gapKm === null || entry.position === 1 ? 'Out front' : `+${km(entry.gapKm)}`;
  const delay = place === 3 ? 0 : place === 2 ? 0.15 : 0.3;
  return (
    <div className={`tb-col tb-col--${place} tb-rise`} style={{ animationDelay: `${delay}s` }}>
      {place === 1 && (hasCrest
        ? <div className="tb-crest" style={{ WebkitMaskImage: `url(${ASSET_CREST})`, maskImage: `url(${ASSET_CREST})` }} />
        : <div className="tb-crest-fallback"><span>TB</span></div>)}
      <div className="tb-pname">{entry.consultant}</div>
      <div className="tb-pco">{entry.company}</div>
      <div className="tb-pill">{label}</div>
      <div className="tb-plinth-wrap">
        <Plinth place={place} />
        {place === 1 && <div className="tb-glint" />}
        <div className="tb-reflect"><Plinth place={place} /></div>
      </div>
    </div>
  );
}

function Podium({ standings }: { standings: Standings }) {
  const ref = useReveal<HTMLDivElement>(0.2);
  const leaders = standings.packs.flatMap((pack) => pack.entries).slice(0, 3);
  if (!leaders.length) return null;

  return (
    <section className="relative overflow-hidden pb-14 pt-16 lg:pb-20 lg:pt-24">
      <div className="tb-aura" style={{ top: '-30%' }} />
      <div className="tb-halftone" />
      <div ref={ref} className="tb-reveal relative mx-auto max-w-[1400px] px-6 lg:px-12">
        <div className="mb-12 text-center">
          <p className="eyebrow">At the front</p>
          <h2 className="font-display mt-3 text-5xl tracking-[-.035em] sm:text-6xl">The podium</h2>
        </div>
        <div className="tb-podium">
          {leaders[1] ? <PodiumColumn entry={leaders[1]} place={2} /> : <div />}
          {leaders[0] ? <PodiumColumn entry={leaders[0]} place={1} /> : <div />}
          {leaders[2] ? <PodiumColumn entry={leaders[2]} place={3} /> : <div />}
        </div>
      </div>
      <div className="tb-floor mt-0" />
    </section>
  );
}

/* ==========================================================================
   STAT STRIP
   ========================================================================== */

function StatCell({ k, value, meta, numeric }: { k: string; value: string; meta: string; numeric?: number }) {
  const ref = useReveal<HTMLDivElement>(0.4);
  const [live, setLive] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver((entries) => entries.forEach((entry) => { if (entry.isIntersecting) { setLive(true); observer.disconnect(); } }), { threshold: 0.4 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
  const counted = useCountUp(numeric ?? 0, live && numeric !== undefined);
  return (
    <div ref={ref} className="tb-stat tb-reveal">
      <span className="tb-stat-k">{k}</span>
      <span className="tb-stat-v tnum">{numeric !== undefined ? Math.round(counted).toLocaleString('en-ZA') : value}</span>
      <span className="tb-stat-m">{meta}</span>
    </div>
  );
}

function StatStrip({ standings }: { standings: Standings }) {
  const fight = standings.tightestFight;
  const climber = standings.biggestClimber;
  return (
    <section className="tb-stats">
      <StatCell k="Consultants in play" value={String(standings.consultantCount)} numeric={standings.consultantCount} meta={`Across ${standings.agencyCount} partner agencies`} />
      <StatCell
        k="Tightest fight"
        value={fight ? `${fight.a.split(' ')[0]} & ${fight.b.split(' ')[0]}` : 'Level'}
        meta={fight ? `${km(fight.km)} apart` : 'No active fight'}
      />
      <StatCell
        k="Biggest climber"
        value={climber ? climber.name : 'No movement yet'}
        meta={climber ? `Up ${climber.places} place${climber.places === 1 ? '' : 's'} this month` : 'First standings published'}
      />
    </section>
  );
}

/* ==========================================================================
   STANDINGS
   ========================================================================== */

function Movement({ value, isNew }: { value: number; isNew?: boolean }) {
  if (isNew) return <span className="tb-mv">New</span>;
  if (value > 0) return <span className="tb-mv up"><ArrowUp size={11} strokeWidth={2} />{value}</span>;
  if (value < 0) return <span className="tb-mv"><ArrowDown size={11} strokeWidth={2} />{Math.abs(value)}</span>;
  return <span className="tb-mv"><Minus size={11} strokeWidth={2} /></span>;
}

function Sparkline({ points, total }: { points: number[]; total: number }) {
  if (points.length < 2) return null;
  const W = 124, H = 36, P = 5;
  const coords = points.map((rank, index) => [
    P + (index / (points.length - 1)) * (W - 2 * P),
    P + ((rank - 1) / Math.max(1, total - 1)) * (H - 2 * P),
  ]);
  const last = coords[coords.length - 1];
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Position over the last ${points.length} updates`}>
      <line x1="0" y1={P} x2={W} y2={P} stroke="var(--hair)" strokeWidth="1" />
      <polyline className="tb-spark-path" points={coords.map((c) => c.join(',')).join(' ')} fill="none" stroke="var(--gold-400)" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r="3.2" fill="var(--gold-200)" />
    </svg>
  );
}

function StandingsRow({ entry, ahead, behind, total, tight, open, highlight, onToggle }: {
  entry: Pack['entries'][number];
  ahead?: Pack['entries'][number];
  behind?: Pack['entries'][number];
  total: number;
  tight: boolean;
  open: boolean;
  highlight: boolean;
  onToggle: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { setLive(true); observer.disconnect(); } }), { threshold: 0.35 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const x = Math.max(8, Math.min(100, entry.xPct));
  const gapLabel = entry.gapKm === null || entry.position === 1 ? 'Out front' : entry.gapKm === 0 ? 'Level' : `+${km(entry.gapKm)}`;
  const history = entry.history ?? [];

  return (
    <div ref={ref} data-testid={`row-standing-${entry.position}`}>
      <button
        type="button"
        data-testid={`button-expand-${entry.position}`}
        onClick={onToggle}
        aria-expanded={open}
        data-standing-name={entry.consultant.toLowerCase()}
        className={`tb-row tb-grid ${entry.position === 1 ? 'tb-row--lead' : ''} ${entry.position <= 3 ? 'tb-row--podium' : ''} ${highlight ? 'is-hit' : ''}`}
      >
        <span className="tb-pos">{String(entry.position).padStart(2, '0')}</span>
        <span className="tb-who">
          <span className="tb-name">{entry.consultant}</span>
          <span className="tb-co">{entry.company}</span>
        </span>
        <span className="tb-mv-c"><Movement value={entry.movement} isNew={entry.isNew} /></span>
        <span className="tb-track">
          <span className="tb-track-base" />
          <span className="tb-trail" style={{ width: live ? `${x}%` : 0 }} />
          <span className="tb-dot" style={{ left: live ? `${x}%` : 0 }} />
        </span>
        <span className={`tb-gap ${tight ? 'is-tight' : ''}`}>{gapLabel}</span>
      </button>

      {open && (
        <div className="tb-detail">
          <div className="grid gap-1.5" style={{ minWidth: '15rem' }}>
            {ahead
              ? <div><b>{ahead.consultant}</b> is {km(entry.gapKm ?? 0)} up the road.</div>
              : <div>Nobody ahead. {entry.consultant.split(' ')[0]} sets the pace.</div>}
            {behind && behind.gapKm !== null
              ? <div><b>{behind.consultant}</b> is {km(behind.gapKm)} back.</div>
              : <div>Last on the road. Everything to gain.</div>}
            <div>{entry.backKm === 0 ? 'At the front of the field.' : `${km(entry.backKm)} from the front.`}</div>
          </div>
          {history.length > 1 && (
            <div className="grid gap-1.5">
              <span className="tb-cap">Position, last {history.length} updates</span>
              <Sparkline points={history} total={total} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function StandingsTable({ standings }: { standings: Standings }) {
  const ref = useReveal<HTMLDivElement>(0.05);
  const [open, setOpen] = useState<number | null>(null);
  const [query, setQuery] = useState('');

  const flat = useMemo(() => standings.packs.flatMap((pack) => pack.entries), [standings]);
  const normalized = query.trim().toLowerCase();
  const matches = normalized.length >= 2
    ? flat.filter((entry) => `${entry.consultant} ${entry.company}`.toLowerCase().includes(normalized))
    : [];

  useEffect(() => {
    if (matches[0]) document.querySelector(`[data-standing-name="${matches[0].consultant.toLowerCase()}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [matches.length, normalized]);

  const helper = normalized.length >= 2
    ? (matches.length ? `Sitting ${ordinal(matches[0].position)} in the field.` : 'No consultant found by that name.')
    : 'Tap any name to see who is ahead and who is closing in.';

  return (
    <section id="standings" className="mx-auto max-w-[1400px] scroll-mt-24 px-6 py-16 lg:px-12 lg:py-24">
      <div ref={ref} className="tb-reveal">
        <div className="mb-10 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="eyebrow">Live standings</p>
            <h2 className="font-display mt-3 text-5xl tracking-[-.035em] sm:text-6xl">The Field</h2>
          </div>
          <div className="text-left sm:text-right">
            <p className="font-data text-[11px] uppercase tracking-[.14em]" style={{ color: 'var(--pearl-dim)' }}>{standings.updatedLabel}</p>
            <p className="mt-1.5 font-data text-[11px]" style={{ color: 'var(--pearl-faint)' }}>{standings.cadence}</p>
          </div>
        </div>

        <div className="mb-7 flex flex-wrap items-center gap-4">
          <input
            id="find-consultant"
            data-testid="input-find-name"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Find your name"
            aria-label="Find your name"
            className="tb-input"
            style={{ width: '14rem' }}
          />
          <p className="text-[13px]" style={{ color: 'var(--pearl-faint)' }}>{helper}</p>
        </div>

        <div className="tb-panel px-3 py-2 sm:px-5 sm:py-3">
          <div className="tb-grid tb-axis" aria-hidden="true">
            <div />
            <div className="tb-axis-l">Consultant</div>
            <div />
            <div className="tb-scale"><span className="l">Back of the field</span><span className="r">Front</span></div>
            <div className="tb-axis-l" style={{ textAlign: 'right' }}>Behind</div>
          </div>

          {standings.packs.map((pack) => {
            const solo = pack.entries.length < 2;
            return (
              <div key={pack.name} className={`tb-pack ${solo ? 'tb-pack--solo' : ''}`}>
                <div className="tb-pack-name">
                  {solo ? (pack.entries[0]?.position === 1 ? 'Out on their own' : 'Running alone') : `${pack.name} · ${pack.entries.length} consultants`}
                </div>
                {pack.entries.map((entry, index) => {
                  const globalIndex = flat.findIndex((item) => item.position === entry.position);
                  return (
                    <StandingsRow
                      key={entry.position}
                      entry={entry}
                      ahead={globalIndex > 0 ? flat[globalIndex - 1] : undefined}
                      behind={flat[globalIndex + 1]}
                      total={flat.length}
                      tight={!solo && index > 0}
                      highlight={matches.some((match) => match.position === entry.position)}
                      open={open === entry.position}
                      onToggle={() => setOpen(open === entry.position ? null : entry.position)}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>

        <div className="mt-7 grid gap-3 border p-5 sm:grid-cols-[11rem_1fr] sm:gap-10" style={{ borderColor: 'var(--hair-soft)', background: 'var(--surface)' }}>
          <div className="tb-cap" style={{ color: 'var(--gold-400)' }}>How to read this</div>
          <div className="max-w-[64ch] text-[13px] leading-relaxed" style={{ color: 'var(--pearl-dim)' }}>
            <p className="mb-2">No booking values appear anywhere on this page, not yours and not anyone else's. Your marker sits on the road according to how far you are from the consultant out front.</p>
            <p>The figure on the right is the distance to the one place directly ahead of you. Where markers bunch together, that stretch of road is a real fight.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ==========================================================================
   PRIZES, TERMS, FOOTER
   ========================================================================== */

function Prizes({ prizes }: { prizes: Prize[] }) {
  const ref = useReveal<HTMLDivElement>(0.1);
  const visible = prizes.filter((prize) => !prize.isDraft).sort((a, b) => a.sortOrder - b.sortOrder);
  return (
    <section id="prizes" className="scroll-mt-24 border-y" style={{ borderColor: 'var(--hair-soft)', background: 'var(--ink-2)' }}>
      <div ref={ref} className="tb-reveal mx-auto max-w-[1400px] px-6 py-16 lg:px-12 lg:py-24">
        <p className="eyebrow">What is waiting at the end</p>
        <h2 className="font-display mt-3 text-5xl tracking-[-.035em] sm:text-6xl">Three prizes</h2>
        <div className="mt-9 grid gap-2.5">
          {visible.map((prize, index) => (
            <div key={prize.id} className={`tb-reward ${index === 0 ? 'tb-reward--1' : ''}`}>
              <div className="tb-reward-r">{prize.rankLabel}</div>
              <div className="min-w-0 flex-1" style={{ flexBasis: '14rem' }}>
                <div className="tb-cap">{prize.tierLabel}</div>
                <h3 className="font-display mt-1 text-[1.35rem] leading-tight">{prize.title}</h3>
                <p className="mt-1 text-[13px]" style={{ color: 'var(--pearl-dim)' }}>{prize.detail}</p>
              </div>
            </div>
          ))}
          {!visible.length && (
            <div className="border border-dashed p-12 text-center text-sm" style={{ borderColor: 'var(--hair)', color: 'var(--pearl-faint)' }}>
              The prize list is being finalised.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function Terms({ terms }: { terms: string[] }) {
  const ref = useReveal<HTMLDivElement>(0.1);
  return (
    <section id="terms" className="mx-auto max-w-[1400px] scroll-mt-24 px-6 py-16 lg:px-12 lg:py-24">
      <div ref={ref} className="tb-reveal grid gap-10 lg:grid-cols-[.5fr_1fr]">
        <div>
          <p className="eyebrow">The fine print</p>
          <h2 className="font-display mt-3 text-5xl tracking-[-.035em]">Terms</h2>
        </div>
        <ol className="space-y-4">
          {terms.map((term, index) => (
            <li key={`${term}-${index}`} className="flex gap-5 border-b pb-4 text-[13px] leading-relaxed" style={{ borderColor: 'var(--hair-soft)', color: 'var(--pearl-dim)' }}>
              <span className="font-data text-[11px]" style={{ color: 'var(--gold-500)' }}>{String(index + 1).padStart(2, '0')}</span>
              <span>{term}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t" style={{ borderColor: 'var(--hair)', background: 'var(--ink)' }}>
      <div className="mx-auto flex max-w-[1400px] flex-col items-center gap-8 px-6 py-14 text-center lg:px-12">
        <BrandLockup width={128} />
        <div className="tb-rule w-full max-w-md" />
        <p className="font-data text-[10px] uppercase tracking-[.3em]" style={{ color: 'var(--pearl-faint)' }}>Travel Black · Driven by Excellence</p>
        <p className="text-[13px]" style={{ color: 'var(--pearl-dim)' }}>
          Questions on your position, speak to your Travel Black contact or write to{' '}
          <a data-testid="link-contact" className="hover:underline" style={{ color: 'var(--gold-300)' }} href="mailto:goldenticket@travelblack.co.za">goldenticket@travelblack.co.za</a>.
        </p>
        <p className="font-data text-[9px]" style={{ color: 'var(--pearl-faint)' }}>© {new Date().getFullYear()} TRAVEL BLACK · SOUTH AFRICA</p>
      </div>
    </footer>
  );
}

/* ==========================================================================
   PUBLIC PAGE
   ========================================================================== */

function PublicLoading() {
  return (
    <Shell>
      <div className="grid min-h-[100dvh] place-items-center px-6">
        <div className="text-center">
          <BrandLockup width={150} />
          <div className="tb-preloader-bar" />
          <p data-testid="status-public-loading" className="eyebrow eyebrow-quiet mt-6">Opening the live board</p>
        </div>
      </div>
    </Shell>
  );
}

function PublicError({ retry }: { retry: () => void }) {
  return (
    <Shell>
      <div className="flex min-h-[100dvh] items-center justify-center px-6">
        <div className="max-w-md border p-8 text-center sm:p-12" style={{ borderColor: 'var(--gold-800)', background: 'var(--surface)' }}>
          <CircleAlert size={24} className="mx-auto" style={{ color: 'var(--gold-300)' }} />
          <p data-testid="status-public-error" className="eyebrow mt-6">The board is momentarily paused</p>
          <h1 className="font-display mt-4 text-4xl">Please return in a moment.</h1>
          <p className="mt-4 text-sm leading-relaxed" style={{ color: 'var(--pearl-dim)' }}>We could not load the latest standings. Your place in the race is safe.</p>
          <button data-testid="button-retry-public" onClick={retry} className="tb-btn tb-btn-ghost mt-7">Try again</button>
        </div>
      </div>
    </Shell>
  );
}

function PublicPage() {
  const standingsQuery = useGetStandings();
  const prizesQuery = useGetPrizes();
  const termsQuery = useGetTerms();
  if (standingsQuery.isLoading) return <PublicLoading />;
  if (standingsQuery.isError) return <PublicError retry={() => standingsQuery.refetch()} />;
  const standings = standingsQuery.data ?? fallbackStandings;
  const prizes = prizesQuery.data ?? [];
  const terms = termsQuery.data?.terms ?? [
    'Open to consultants at active Travel Black trade partners for the full competition period.',
    'Position is determined by cumulative confirmed booking value. Values are never published on this page.',
    'Where two consultants finish level, the position goes to whoever reached that total first.',
    'Prizes are not transferable and carry no cash alternative.',
    'Positions shown here are indicative. Final standings are confirmed against the Travel Black booking system on the closing date.',
  ];
  return (
    <Shell>
      <Preloader />
      <PublicNav />
      <main>
        <Hero standings={standings} />
        <Podium standings={standings} />
        <StatStrip standings={standings} />
        <StandingsTable standings={standings} />
        <Prizes prizes={prizes} />
        <Terms terms={terms} />
      </main>
      <Footer />
    </Shell>
  );
}

/* ==========================================================================
   ADMIN
   ========================================================================== */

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
      <div className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden px-6">
        <div className="tb-aura" style={{ top: '-20%' }} />
        <div className="tb-halftone" />
        <div className="relative w-full max-w-md border p-7 sm:p-12" style={{ borderColor: 'var(--hair)', background: 'var(--surface)' }}>
          <MarkInline />
          <div className="my-12">
            <p className="eyebrow">Private access</p>
            <h1 className="font-display mt-4 text-5xl tracking-[-.035em]">The keeper's desk.</h1>
            <p className="mt-5 text-sm leading-relaxed" style={{ color: 'var(--pearl-dim)' }}>Manage the live race, publish a new snapshot and keep the details in order.</p>
          </div>
          <form onSubmit={submit} className="space-y-4">
            <label className="block">
              <span className="tb-cap">Access key</span>
              <div className="relative mt-2">
                <KeyRound size={15} className="absolute left-3 top-3" style={{ color: 'var(--pearl-faint)' }} />
                <input autoComplete="current-password" data-testid="input-admin-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} className="tb-input" style={{ paddingLeft: '2.4rem' }} placeholder="Enter the admin password" required />
              </div>
            </label>
            {message && <p data-testid="status-login-error" className="flex items-center gap-2 text-xs" style={{ color: 'var(--gold-300)' }}><CircleAlert size={14} />{message}</p>}
            <button data-testid="button-admin-login" disabled={login.isPending} className="tb-btn tb-btn-primary mt-4 w-full">
              {login.isPending ? 'Checking access' : 'Enter the desk'} <LockKeyhole size={14} />
            </button>
          </form>
          <Link data-testid="link-back-public" href="/" className="eyebrow eyebrow-quiet mt-8 inline-block hover:text-[var(--gold-200)]">← Return to public board</Link>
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
        <aside className="border-b p-6 lg:border-b-0 lg:border-r lg:p-8" style={{ borderColor: 'var(--hair-soft)', background: 'var(--ink-2)' }}>
          <div className="flex items-center justify-between lg:block">
            <MarkInline compact />
            <button data-testid="button-admin-logout-mobile" onClick={onLogout} className="p-2 lg:hidden" style={{ color: 'var(--pearl-faint)' }}><LogOut size={16} /></button>
          </div>
          <div className="mt-12 hidden lg:block">
            <p className="tb-cap">Control room</p>
            <nav className="mt-5 space-y-1">
              {items.map(({ id, label, icon: Icon }) => (
                <button
                  data-testid={`button-admin-section-${id}`}
                  key={id}
                  onClick={() => setSection(id)}
                  className="flex w-full items-center gap-3 border-l px-3 py-3 text-left text-sm transition-colors"
                  style={{
                    borderColor: section === id ? 'var(--gold-400)' : 'transparent',
                    background: section === id ? 'var(--surface-2)' : 'transparent',
                    color: section === id ? 'var(--pearl)' : 'var(--pearl-faint)',
                  }}
                >
                  <Icon size={15} strokeWidth={1.5} />{label}
                </button>
              ))}
            </nav>
          </div>
          <button data-testid="button-admin-logout" onClick={onLogout} className="eyebrow eyebrow-quiet mt-16 hidden items-center gap-2 hover:text-[var(--gold-200)] lg:flex"><LogOut size={14} /> Sign out</button>
        </aside>
        <main className="min-w-0">
          <div className="border-b px-6 py-6 lg:px-12" style={{ borderColor: 'var(--hair-soft)' }}>
            <div className="flex items-start justify-between">
              <div>
                <p className="eyebrow">Travel Black · admin</p>
                <h1 className="font-display mt-2 text-4xl tracking-[-.035em]">{items.find((item) => item.id === section)?.label}</h1>
              </div>
              <div className="hidden items-center gap-2 text-xs sm:flex" style={{ color: 'var(--pearl-faint)' }}>
                <span className="h-2 w-2 rounded-full" style={{ background: 'var(--gold-400)' }} />Private session active
              </div>
            </div>
            <div className="mt-6 flex gap-1 overflow-x-auto lg:hidden">
              {items.map(({ id, label }) => (
                <button
                  data-testid={`button-mobile-section-${id}`}
                  key={id}
                  onClick={() => setSection(id)}
                  className="whitespace-nowrap border-b-2 px-3 py-2 font-data text-[9px] uppercase tracking-[.1em]"
                  style={{ borderColor: section === id ? 'var(--gold-400)' : 'transparent', color: section === id ? 'var(--gold-200)' : 'var(--pearl-faint)' }}
                >{label}</button>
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
    <div className="mb-6 flex items-center gap-3 border px-4 py-3 text-xs" style={{ borderColor: error ? 'var(--gold-600)' : 'var(--hair)', color: error ? 'var(--gold-300)' : 'var(--pearl-dim)' }}>
      <span className="h-1.5 w-1.5" style={{ background: 'var(--gold-400)' }} />{children}
    </div>
  );
}

function RosterPanel() {
  const preview = usePreviewStandings();
  const publish = usePublishStandings();
  const client = useQueryClient();
  const [label, setLabel] = useState('June 2025 standings');
  const [raw, setRaw] = useState('Consultant, Company, Booking value\nAva Mokoena, Luxe Routes, 182500\nLiam Botha, The Travel Atelier, 175200\nThando Ndlovu, Kalahari House, 163850');
  const [confirmDropped, setConfirmDropped] = useState(false);
  const loadFile = (file: File | undefined) => { if (file) void file.text().then(setRaw); };
  const parse = () => raw.trim().split('\n').slice(1).filter(Boolean).map((line) => {
    const [consultant, company, value] = line.split(',').map((part) => part.trim());
    return { consultant, company, value: Number((value ?? '').replace(/[^0-9.]/g, '')) };
  });
  const runPreview = () => preview.mutate({ data: { label, entries: parse() } });
  const runPublish = () => publish.mutate({ data: { label, entries: parse(), confirmDropped } }, {
    onSuccess: () => {
      client.invalidateQueries({ queryKey: getGetStandingsQueryKey() });
      client.invalidateQueries({ queryKey: getGetAdminSnapshotsQueryKey() });
    },
  });

  return (
    <div className="max-w-5xl">
      <Notice>Booking values are restricted to this private preview and are never sent to the public board.</Notice>
      <div className="grid gap-8 xl:grid-cols-2">
        <section className="border p-6" style={{ borderColor: 'var(--hair)', background: 'var(--surface)' }}>
          <div className="flex items-center justify-between">
            <div>
              <p className="eyebrow">1 / Prepare</p>
              <h2 className="font-display mt-2 text-2xl">Upload roster</h2>
            </div>
            <Upload size={18} style={{ color: 'var(--gold-500)' }} />
          </div>
          <label className="mt-8 block">
            <span className="tb-cap">Snapshot label</span>
            <input data-testid="input-snapshot-label" value={label} onChange={(event) => setLabel(event.target.value)} className="tb-input mt-2" />
          </label>
          <label className="mt-5 flex cursor-pointer items-center gap-3 border border-dashed px-4 py-4 text-xs" style={{ borderColor: 'var(--gold-700)', background: 'var(--ink-2)', color: 'var(--gold-200)' }}>
            <Upload size={15} /><span>Choose a CSV file</span>
            <input data-testid="input-roster-file" type="file" accept=".csv,text/csv" className="sr-only" onChange={(event) => loadFile(event.target.files?.[0])} />
          </label>
          <label className="mt-5 block">
            <span className="tb-cap">CSV roster</span>
            <textarea data-testid="input-roster-csv" value={raw} onChange={(event) => setRaw(event.target.value)} rows={9} className="tb-input mt-2 resize-y leading-relaxed" />
          </label>
          <button data-testid="button-preview-roster" onClick={runPreview} disabled={preview.isPending} className="tb-btn tb-btn-ghost mt-5">
            <Eye size={14} /> {preview.isPending ? 'Building preview' : 'Preview changes'}
          </button>
        </section>

        <section className="border p-6" style={{ borderColor: 'var(--hair)', background: 'var(--surface)' }}>
          <p className="eyebrow">2 / Review</p>
          <h2 className="font-display mt-2 text-2xl">Before it goes live</h2>
          {preview.data ? (
            <>
              <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[['Entries', preview.data.summary.consultantCount], ['New', preview.data.summary.newCount], ['Changed', preview.data.summary.changedCount], ['Dropped', preview.data.summary.droppedCount]].map(([name, value]) => (
                  <div key={name as string} className="border p-3" style={{ borderColor: 'var(--hair-soft)', background: 'var(--ink-2)' }}>
                    <p className="tb-cap">{name}</p>
                    <p className="font-display mt-2 text-2xl" style={{ color: 'var(--gold-200)' }}>{value}</p>
                  </div>
                ))}
              </div>
              <div className="mt-6 max-h-64 overflow-auto border-y" style={{ borderColor: 'var(--hair-soft)' }}>
                {preview.data.entries.map((entry) => (
                  <div key={`${entry.position}-${entry.consultant}`} className="flex items-center justify-between border-b py-3 text-xs" style={{ borderColor: 'var(--hair-soft)' }}>
                    <span><b className="mr-3 font-data" style={{ color: 'var(--gold-500)' }}>{String(entry.position).padStart(2, '0')}</b>{entry.consultant}<span className="ml-2" style={{ color: 'var(--pearl-faint)' }}>{entry.company}</span></span>
                    <span className="font-data" style={{ color: 'var(--pearl-dim)' }}>R {entry.value.toLocaleString('en-ZA')}</span>
                  </div>
                ))}
              </div>
              {preview.data.dropped.length > 0 && (
                <label className="mt-5 flex gap-2 text-xs" style={{ color: 'var(--gold-300)' }}>
                  <input data-testid="input-confirm-dropped" type="checkbox" checked={confirmDropped} onChange={(event) => setConfirmDropped(event.target.checked)} /> I confirm the dropped consultants are intentional
                </label>
              )}
              <button data-testid="button-publish-roster" onClick={runPublish} disabled={publish.isPending || (preview.data.dropped.length > 0 && !confirmDropped)} className="tb-btn tb-btn-primary mt-6 w-full">
                <Check size={14} /> {publish.isPending ? 'Publishing snapshot' : 'Publish to the board'}
              </button>
            </>
          ) : (
            <div className="mt-8 border border-dashed p-10 text-center" style={{ borderColor: 'var(--hair)' }}>
              <UsersRound size={20} className="mx-auto" style={{ color: 'var(--pearl-faint)' }} />
              <p className="mt-4 text-sm" style={{ color: 'var(--pearl-dim)' }}>Preview a roster to see the proposed board here.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function SettingsPanel() {
  const query = useGetAdminSettings({ query: { queryKey: getGetAdminSettingsQueryKey() } });
  const update = useUpdateAdminSettings();
  const client = useQueryClient();
  const defaults: Settings = { routeKm: 1600, packKm: 130, opensAt: '2025-01-01T00:00', closesAt: '2025-12-31T23:59', cadence: 'Refreshed monthly', updatedLabel: 'Standings update', contactEmail: 'goldenticket@travelblack.co.za', legendBody: 'Distance is calculated from confirmed booking value converted to kilometres.' };
  const [form, setForm] = useState<Settings>(query.data ?? defaults);
  useEffect(() => { if (query.data) setForm(query.data); }, [query.data]);
  const save = (event: FormEvent) => {
    event.preventDefault();
    update.mutate({ data: form }, { onSuccess: (data) => { setForm(data); client.invalidateQueries({ queryKey: getGetAdminSettingsQueryKey() }); client.invalidateQueries({ queryKey: getGetStandingsQueryKey() }); } });
  };
  const helper: Record<string, string> = {
    routeKm: 'Route length sets how spread out the field feels. Shorter bunches everyone together and keeps the back of the field feeling in the race. Longer stretches it and makes the leaders look untouchable.',
    packKm: 'Pack distance decides how close two consultants must be to be drawn as one group. Widen it and more people see themselves inside a fight.',
  };

  return (
    <form onSubmit={save} className="max-w-3xl border p-6 sm:p-8" style={{ borderColor: 'var(--hair)', background: 'var(--surface)' }}>
      <p className="eyebrow">Board configuration</p>
      <p className="mt-3 text-sm leading-relaxed" style={{ color: 'var(--pearl-dim)' }}>These settings shape the public board without exposing any commercial data.</p>
      <div className="mt-8 grid gap-5 sm:grid-cols-2">
        {([['routeKm', 'Route distance (km)'], ['packKm', 'Pack distance (km)'], ['cadence', 'Update cadence'], ['updatedLabel', 'Visible update label'], ['opensAt', 'Competition opens'], ['closesAt', 'Competition closes'], ['contactEmail', 'Contact email']] as const).map(([key, label]) => (
          <label className="block" key={key}>
            <span className="tb-cap">{label}</span>
            <input
              data-testid={`input-settings-${key}`}
              type={key.endsWith('At') ? 'datetime-local' : key.includes('Km') ? 'number' : 'text'}
              value={String(form[key as keyof Settings] ?? '')}
              onChange={(event) => setForm({ ...form, [key]: key.includes('Km') ? Number(event.target.value) : event.target.value })}
              className="tb-input mt-2"
            />
            {helper[key] && <span className="mt-2 block text-[11px] leading-relaxed" style={{ color: 'var(--pearl-faint)' }}>{helper[key]}</span>}
          </label>
        ))}
      </div>
      <label className="mt-5 block">
        <span className="tb-cap">Legend copy</span>
        <textarea data-testid="input-settings-legendBody" rows={4} value={form.legendBody} onChange={(event) => setForm({ ...form, legendBody: event.target.value })} className="tb-input mt-2 leading-relaxed" />
      </label>
      <button data-testid="button-save-settings" className="tb-btn tb-btn-primary mt-6" disabled={update.isPending}><Save size={14} />{update.isPending ? 'Saving' : 'Save settings'}</button>
    </form>
  );
}

function PrizesPanel() {
  const query = useGetAdminPrizes({ query: { queryKey: getGetAdminPrizesQueryKey() } });
  const update = useUpdateAdminPrizes();
  const client = useQueryClient();
  const [prizes, setPrizes] = useState<Prize[]>([]);
  const current = prizes.length ? prizes : query.data ?? [];
  const change = (id: number, key: keyof Prize, value: string) => setPrizes(current.map((prize) => prize.id === id ? { ...prize, [key]: key === 'sortOrder' ? Number(value) : value } : prize));
  const save = () => update.mutate({ data: { prizes: current.map(({ id: _id, ...prize }) => prize) } }, {
    onSuccess: (data) => { setPrizes(data); client.invalidateQueries({ queryKey: getGetAdminPrizesQueryKey() }); client.invalidateQueries({ queryKey: getGetPrizesQueryKey() }); },
  });

  return (
    <div className="max-w-4xl">
      <div className="mb-6 flex items-end justify-between">
        <div>
          <p className="eyebrow">Published reward list</p>
          <p className="mt-3 text-sm" style={{ color: 'var(--pearl-dim)' }}>Draft prizes remain private until marked ready.</p>
        </div>
        <button data-testid="button-save-prizes" onClick={save} disabled={!current.length || update.isPending} className="tb-btn tb-btn-primary"><Save size={14} /> Save</button>
      </div>
      <div className="space-y-3">
        {current.map((prize) => (
          <div key={prize.id} className="border p-5" style={{ borderColor: 'var(--hair)', background: 'var(--surface)' }}>
            <div className="mb-4 flex items-center justify-between">
              <span className="font-data text-xs" style={{ color: 'var(--gold-500)' }}>{prize.rankLabel}</span>
              <label className="flex items-center gap-2 font-data text-[9px] uppercase tracking-[.1em]" style={{ color: 'var(--pearl-faint)' }}>
                <input data-testid={`input-prize-draft-${prize.id}`} type="checkbox" checked={prize.isDraft} onChange={(event) => setPrizes(current.map((item) => item.id === prize.id ? { ...item, isDraft: event.target.checked } : item))} /> Draft
              </label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label><span className="tb-cap">Title</span><input data-testid={`input-prize-title-${prize.id}`} value={prize.title} onChange={(event) => change(prize.id, 'title', event.target.value)} className="tb-input mt-2" /></label>
              <label><span className="tb-cap">Tier</span><input data-testid={`input-prize-tier-${prize.id}`} value={prize.tierLabel} onChange={(event) => change(prize.id, 'tierLabel', event.target.value)} className="tb-input mt-2" /></label>
            </div>
            <label className="mt-4 block"><span className="tb-cap">Detail</span><textarea data-testid={`input-prize-detail-${prize.id}`} rows={2} value={prize.detail} onChange={(event) => change(prize.id, 'detail', event.target.value)} className="tb-input mt-2" /></label>
          </div>
        ))}
        {!current.length && <div className="border border-dashed p-12 text-center text-sm" style={{ borderColor: 'var(--hair)', color: 'var(--pearl-faint)' }}>No prizes have been configured yet.</div>}
      </div>
    </div>
  );
}

function TermsPanel() {
  const query = useGetAdminTerms({ query: { queryKey: getGetAdminTermsQueryKey() } });
  const update = useUpdateAdminTerms();
  const client = useQueryClient();
  const [terms, setTerms] = useState<string[]>([]);
  const current = terms.length ? terms : query.data?.terms ?? [];
  const save = () => update.mutate({ data: { terms: current } }, {
    onSuccess: (data) => { setTerms(data.terms); client.invalidateQueries({ queryKey: getGetAdminTermsQueryKey() }); client.invalidateQueries({ queryKey: getGetTermsQueryKey() }); },
  });
  return (
    <div className="max-w-3xl">
      <div className="mb-6 flex items-end justify-between">
        <div>
          <p className="eyebrow">Public terms</p>
          <p className="mt-3 text-sm" style={{ color: 'var(--pearl-dim)' }}>One statement per field. Keep them clear and audit-ready.</p>
        </div>
        <button data-testid="button-save-terms" onClick={save} className="tb-btn tb-btn-primary"><Save size={14} /> Save</button>
      </div>
      <div className="space-y-3">
        {current.map((term, index) => (
          <div className="flex gap-3" key={index}>
            <span className="pt-3 font-data text-xs" style={{ color: 'var(--gold-500)' }}>{String(index + 1).padStart(2, '0')}</span>
            <textarea data-testid={`input-term-${index}`} value={term} onChange={(event) => setTerms(current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} rows={3} className="tb-input leading-relaxed" />
          </div>
        ))}
        {!current.length && <div className="border border-dashed p-12 text-center text-sm" style={{ borderColor: 'var(--hair)', color: 'var(--pearl-faint)' }}>No terms have been configured yet.</div>}
      </div>
    </div>
  );
}

function SnapshotsPanel() {
  const query = useGetAdminSnapshots({ query: { queryKey: getGetAdminSnapshotsQueryKey() } });
  const revert = useRevertSnapshot();
  const client = useQueryClient();
  const snapshots = query.data ?? [];
  return (
    <div className="max-w-4xl">
      <div className="mb-6">
        <p className="eyebrow">Publication history</p>
        <p className="mt-3 text-sm" style={{ color: 'var(--pearl-dim)' }}>Every publish creates a recoverable point in the race.</p>
      </div>
      <div className="border-y" style={{ borderColor: 'var(--hair-soft)' }}>
        {snapshots.map((snapshot) => (
          <div key={snapshot.id} className="flex flex-col gap-4 border-b py-5 sm:flex-row sm:items-center sm:justify-between" style={{ borderColor: 'var(--hair-soft)' }}>
            <div className="flex items-center gap-4">
              <span className="h-2 w-2 rounded-full" style={{ background: snapshot.isLive ? 'var(--gold-300)' : 'var(--pearl-faint)' }} />
              <div>
                <p className="font-display text-xl">{snapshot.label}</p>
                <p className="mt-1 font-data text-[10px]" style={{ color: 'var(--pearl-faint)' }}>{new Date(snapshot.publishedAt).toLocaleString('en-ZA')} · {snapshot.entryCount} entries</p>
              </div>
            </div>
            {snapshot.isLive
              ? <span className="eyebrow">Live now</span>
              : <button data-testid={`button-revert-snapshot-${snapshot.id}`} onClick={() => { if (window.confirm(`Revert the public board to ${snapshot.label}?`)) revert.mutate({ id: snapshot.id }, { onSuccess: () => { client.invalidateQueries({ queryKey: getGetStandingsQueryKey() }); client.invalidateQueries({ queryKey: getGetAdminSnapshotsQueryKey() }); } }); }} className="tb-btn tb-btn-ghost self-start"><RotateCcw size={13} /> Revert</button>}
          </div>
        ))}
        {!snapshots.length && <div className="p-12 text-center text-sm" style={{ color: 'var(--pearl-faint)' }}>No snapshots have been published.</div>}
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
  if (session.isLoading) return <Shell><div className="min-h-[100dvh] p-8"><div className="h-5 w-36 animate-pulse" style={{ background: 'var(--surface-2)' }} /><div className="mt-16 h-10 w-72 animate-pulse" style={{ background: 'var(--surface-2)' }} /></div></Shell>;
  if (!session.data?.authenticated) return <AdminLogin onLoggedIn={() => { client.invalidateQueries({ queryKey: getGetAdminSessionQueryKey() }); }} />;
  const logoutNow = () => logout.mutate(undefined, { onSuccess: () => { client.invalidateQueries({ queryKey: getGetAdminSessionQueryKey() }); setLocation('/admin'); } });
  return (
    <AdminLayout section={section} setSection={setSection} onLogout={logoutNow}>
      {section === 'roster' && <RosterPanel />}
      {section === 'settings' && <SettingsPanel />}
      {section === 'prizes' && <PrizesPanel />}
      {section === 'terms' && <TermsPanel />}
      {section === 'snapshots' && <SnapshotsPanel />}
    </AdminLayout>
  );
}

function Router() {
  return (
    <ErrorBoundary resetKey={useLocation()[0]}>
      <Switch>
        <Route path="/" component={PublicPage} />
        <Route path="/admin" component={AdminPage} />
        <Route component={NotFound} />
      </Switch>
    </ErrorBoundary>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
        <Router />
      </WouterRouter>
    </QueryClientProvider>
  );
}

export default App;
