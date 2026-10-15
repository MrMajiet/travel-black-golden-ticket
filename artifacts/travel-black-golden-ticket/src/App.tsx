import { type FormEvent, type MouseEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import {
  getGetAdminAuditQueryKey,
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
  useDeleteImport,
  useGetAdminAudit,
  useGetAdminImports,
  useGetAdminPrizes,
  useGetAdminSession,
  useGetAdminSettings,
  useGetAdminSnapshots,
  useGetAdminTerms,
  useGetContact,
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
  setCsrfTokenGetter,
  type AdminSession,
  type AuditEntry,
  type ImportReport,
  type ImportRowReport,
  type ImportRowUpdate,
  type Pack,
  type Prize,
  type Settings,
  type Standings,
} from '@workspace/api-client-react';
import { ArrowDown, ArrowRight, ArrowUp, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, FileText, History, KeyRound, LockKeyhole, LogOut, Minus, Plus, RotateCcw, Save, Search, SearchX, Settings2, Trash2, Trophy, Upload, UsersRound, X } from 'lucide-react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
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
  opensAt: '2025-01-01T00:00:00+02:00',
  closesAt: '2025-12-31T23:59:59+02:00',
  contactEmail: 'goldenticket@travelblack.co.za',
  legendBody: 'No booking values appear anywhere on this page. Your marker sits on the road according to how far you are from the consultant out front.',
  consultantCount: 48,
  agencyCount: 17,
  tightestFight: { a: 'Ava Mokoena', b: 'Liam Botha', km: 8.4 },
  biggestClimber: { name: 'Thando Ndlovu', places: 7 },
  packs: [
    { name: 'The lead pack', count: 3, entries: [{ position: 1, consultant: 'Ava Mokoena', company: 'Luxe Routes', gapKm: null, backKm: 0, xPct: 100, movement: 0, isNew: false }, { position: 2, consultant: 'Liam Botha', company: 'The Travel Atelier', gapKm: 8.4, backKm: 8.4, xPct: 92, movement: 1, isNew: false }, { position: 3, consultant: 'Thando Ndlovu', company: 'Kalahari House', gapKm: 21.8, backKm: 30.2, xPct: 79, movement: 7, isNew: true }] },
    { name: 'The chasing pack', count: 4, entries: [{ position: 4, consultant: 'Mia Jacobs', company: 'North & Wild', gapKm: 39.2, backKm: 69.4, xPct: 62, movement: -1, isNew: false }, { position: 5, consultant: 'Kea Molefe', company: 'Sable & Coast', gapKm: 12.9, backKm: 82.3, xPct: 55, movement: 2, isNew: false }, { position: 6, consultant: 'Owen Naidoo', company: 'Rare Earth Travel', gapKm: 9.1, backKm: 91.4, xPct: 51, movement: -2, isNew: false }, { position: 7, consultant: 'Laila Khan', company: 'Blue Hour Journeys', gapKm: 14.5, backKm: 105.9, xPct: 42, movement: 0, isNew: false }] },
    { name: 'The back of the field', count: 4, entries: [{ position: 8, consultant: 'Sizwe Dlamini', company: 'Contour Travel', gapKm: 80.2, backKm: 186.1, xPct: 30, movement: 3, isNew: false }, { position: 9, consultant: 'Nina van Wyk', company: 'Atlas & Ash', gapKm: 13.3, backKm: 199.4, xPct: 20, movement: -1, isNew: false }, { position: 10, consultant: 'Noah Petersen', company: 'Golden Mile', gapKm: 11.7, backKm: 211.1, xPct: 14, movement: 1, isNew: false }, { position: 11, consultant: 'Zanele Radebe', company: 'Juniper Journeys', gapKm: 15.6, backKm: 226.7, xPct: 7, movement: -3, isNew: false }] },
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
const searchableText = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();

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
        <p className="font-data text-[8px] tracking-[.18em] text-[var(--pearl-quiet)]">THE GOLDEN TICKET</p>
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
      <div className="tb-preloader-inner flex flex-col items-center">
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
      <div className="relative mx-auto flex max-w-[1400px] items-center justify-between px-6 py-4 lg:px-12">
        <MarkInline />
        <nav className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-8 md:flex">
          {[['#standings', 'Standings'], ['#prizes', 'Prizes'], ['#terms', 'Terms']].map(([href, label]) => (
            <a key={href} data-testid={`link-${label.toLowerCase()}`} href={href} className="eyebrow eyebrow-quiet tb-navlink">{label}</a>
          ))}
        </nav>
        <Link data-testid="link-admin" href="/admin" className="eyebrow eyebrow-quiet tb-navlink">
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
        {units.map((unit, index) => {
          const text = String(unit.pad ? String(unit.n).padStart(2, '0') : unit.n);
          return (
            <div key={unit.l} className="contents">
              {index > 0 && <span className="tb-clock-sep">&bull;</span>}
              <div className="tb-clock-u">
                <span className={`tb-clock-n ${index === 0 ? 'is-gold' : ''}`}>
                  {[...text].map((digit, dIndex) => (
                    <span
                      key={`${unit.l}-${dIndex}-${digit}`}
                      className="tb-clock-d tb-tick"
                    >
                      {digit}
                    </span>
                  ))}
                </span>
                <span className="tb-clock-l">{unit.l}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ==========================================================================
   HERO
   ========================================================================== */

/**
 * compass-ring clusters: one tucked into the hero's top-right corner, a
 * slightly smaller twin floating just above the rule that closes the title
 * screen, bottom-left. Each entry carries its size and the functions that
 * locate its centre so hover detection stays in step with the CSS position.
 */
const RING_SETS = [
  {
    id: 'top-right',
    cls: 'absolute -right-32 top-12 hidden h-[600px] w-[600px] lg:block',
    r: 300,
    cx: (b: DOMRect) => b.right - 172,
    cy: (b: DOMRect) => b.top + 348,
  },
  {
    id: 'bottom-left',
    cls: 'absolute -left-32 bottom-6 hidden h-[500px] w-[500px] lg:block',
    r: 250,
    cx: (b: DOMRect) => b.left + 122,
    cy: (b: DOMRect) => b.bottom - 274,
  },
] as const;

function Hero({ standings }: { standings: Standings }) {
  const ref = useReveal<HTMLDivElement>(0.05);
  const sectionRef = useRef<HTMLElement | null>(null);
  const overRings = useRef<Record<string, boolean>>({});
  const [bursts, setBursts] = useState<Record<string, number>>({});

  useEffect(() => {
    const node = ref.current;
    if (node) window.setTimeout(() => node.classList.add('is-in'), 60);
    const timer = window.setTimeout(() => {
      RING_SETS.forEach((s) => setBursts((p) => ({ ...p, [s.id]: (p[s.id] ?? 0) + 1 })));
    }, 420);
    return () => window.clearTimeout(timer);
  }, [ref]);

  /**
   * Re-fire a set's cascade whenever the pointer crosses into its disc
   * (rising edge), once per hover-in. Detection is distance-based, so no
   * pointer capture and nothing gets blocked underneath.
   */
  const onRingsHover = (e: MouseEvent<HTMLElement>) => {
    const node = sectionRef.current;
    if (!node || node.getBoundingClientRect().width < 1024) return;
    const box = node.getBoundingClientRect();
    for (const s of RING_SETS) {
      const inside = Math.hypot(e.clientX - s.cx(box), e.clientY - s.cy(box)) <= s.r;
      if (inside && !overRings.current[s.id]) {
        overRings.current[s.id] = true;
        setBursts((p) => ({ ...p, [s.id]: (p[s.id] ?? 0) + 1 }));
      } else if (!inside && overRings.current[s.id]) {
        overRings.current[s.id] = false;
      }
    }
  };

  return (
    <section ref={sectionRef} onMouseMove={onRingsHover} className="relative isolate overflow-hidden" style={{ minHeight: '92vh' }}>
      <div className="tb-aura" style={{ top: '-8%' }} />
      <div className="tb-halftone" />
      {/* compass-ring clusters; they ring out in a cascade on load and each
          time the pointer crosses into one of them */}
      {RING_SETS.map((s) => (
        <div
          key={`tb-rings-${s.id}-${bursts[s.id] ?? 0}`}
          aria-hidden="true"
          className={`tb-rings ${s.cls}`}
        >
          <span className="tb-ring tb-ring--a" />
          <span className="tb-ring tb-ring--b" />
          <span className="tb-ring tb-ring--c" />
        </div>
      ))}

      <div ref={ref} className="tb-reveal relative mx-auto flex min-h-[92vh] max-w-[1400px] flex-col justify-center px-6 pb-20 pt-32 lg:px-12">
        <div className="mx-auto max-w-4xl text-center">
          <p className="eyebrow">Consultant Competition</p>

          <h1 className="font-display mt-5 text-[clamp(3.2rem,10vw,8.5rem)] leading-[.9] tracking-[-.03em]">
            <span className="tb-line"><span className="tb-line-mask"><span>The</span></span></span>
            <span className="tb-line tb-line--gold">
              <span className="tb-line-glow" aria-hidden="true">Golden Ticket</span>
              <span className="tb-line-mask"><span style={{ color: 'var(--gold-200)', fontStyle: 'italic' }}>Golden Ticket</span></span>
            </span>
          </h1>

          <p className="mx-auto mt-5 max-w-md text-base leading-relaxed" style={{ color: 'var(--pearl-dim)' }}>
            Every booking you send us moves you up the field. Three consultants finish in front.
          </p>

          <div className="mx-auto mt-8 max-w-lg">
            <Countdown closesAt={standings.closesAt} />
          </div>

          <p className="mx-auto mt-10 max-w-md text-[15px] leading-relaxed" style={{ color: 'var(--pearl-dim)' }}>
            This site closes 2 weeks before the competition ends.
          </p>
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

/** Two weeks out the leaders' names come down, ahead of the announcement. */
const FINAL_TWO_WEEKS_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * True once the countdown is inside the final two weeks. Driven off the same
 * closesAt as the hero clock so the names come down exactly when it reads 14 days.
 */
function useFinalTwoWeeks(closesAt: string | null | undefined): boolean {
  const target = useMemo(() => (closesAt ? new Date(closesAt).getTime() : Number.NaN), [closesAt]);
  const valid = Number.isFinite(target);
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!valid) {
      setActive(false);
      return;
    }
    const check = () => setActive(target - Date.now() <= FINAL_TWO_WEEKS_MS);
    check();
    const timer = window.setInterval(check, 1000);
    return () => window.clearInterval(timer);
  }, [target, valid]);

  return active;
}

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
          <stop offset="0%" stopColor="#6B4E0C" /><stop offset="42%" stopColor="#241B08" /><stop offset="100%" stopColor="#060504" />
        </linearGradient>
        <linearGradient id={`${g}sh`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="rgba(246,219,141,0)" />
          <stop offset="26%" stopColor="rgba(246,219,141,.16)" />
          <stop offset="44%" stopColor="rgba(246,219,141,0)" />
          <stop offset="100%" stopColor="rgba(246,219,141,0)" />
        </linearGradient>
        <linearGradient id={`${g}t`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F2CF6F" /><stop offset="100%" stopColor="#AD841E" />
        </linearGradient>
        <linearGradient id={`${g}s`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#4A380D" /><stop offset="100%" stopColor="#080604" />
        </linearGradient>
        <linearGradient id={`${g}e`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="rgba(246,219,141,.15)" /><stop offset="42%" stopColor="rgba(246,219,141,.95)" /><stop offset="100%" stopColor="rgba(246,219,141,.2)" />
        </linearGradient>
        <linearGradient id={`${g}r`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="rgba(246,219,141,.6)" /><stop offset="100%" stopColor="rgba(246,219,141,0)" />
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
        fill="#F6DB8D" fillOpacity="0.15"
      >{place}</text>
    </svg>
  );
}

function PodiumColumn({ entry, place, concealed }: { entry: Pack['entries'][number]; place: number; concealed: boolean }) {
  const hasCrest = useAsset(ASSET_CREST);
  const label = entry.gapKm === null || entry.position === 1 ? 'Out front' : `+${km(entry.gapKm)}`;
  const delay = place === 3 ? 0 : place === 2 ? 0.15 : 0.3;
  /* Hidden rather than removed so the plinths keep their exact position when the names come down. */
  const veil = concealed ? { visibility: 'hidden' as const } : {};
  return (
    <div className={`tb-col tb-col--${place} tb-rise`} style={{ animationDelay: `${delay}s` }}>
      {place === 1 && (hasCrest
        ? <div className="tb-crest" aria-hidden={concealed} style={{ WebkitMaskImage: `url(${ASSET_CREST})`, maskImage: `url(${ASSET_CREST})`, ...veil }} />
        : <div className="tb-crest-fallback" aria-hidden={concealed} style={veil}><span>TB</span></div>)}
      <div className="tb-pname" aria-hidden={concealed} style={veil}>{entry.consultant}</div>
      <div className="tb-pco" aria-hidden={concealed} style={veil}>{entry.company}</div>
      <div className="tb-pill" aria-hidden={concealed} style={veil}>{label}</div>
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
  const concealed = useFinalTwoWeeks(standings.closesAt);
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
          {leaders[1] ? <PodiumColumn entry={leaders[1]} place={2} concealed={concealed} /> : <div />}
          {leaders[0] ? <PodiumColumn entry={leaders[0]} place={1} concealed={concealed} /> : <div />}
          {leaders[2] ? <PodiumColumn entry={leaders[2]} place={3} concealed={concealed} /> : <div />}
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

function StandingsRow({ entry, ahead, behind, tight, open, highlight, onToggle, concealed }: {
  entry: Pack['entries'][number];
  ahead?: Pack['entries'][number];
  behind?: Pack['entries'][number];
  tight: boolean;
  open: boolean;
  highlight: boolean;
  onToggle: () => void;
  concealed: boolean;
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
  const who = concealed ? 'TBA' : entry.consultant;

  return (
    <div ref={ref} data-testid={`row-standing-${entry.position}`} data-standing-block="true" data-standing-position={entry.position}>
      <button
        type="button"
        data-testid={`button-expand-${entry.position}`}
        onClick={onToggle}
        aria-expanded={open}
        data-standing-name={concealed ? `tba-${entry.position}` : entry.consultant.toLowerCase()}
        className={`tb-row tb-grid ${entry.position === 1 ? 'tb-row--lead' : ''} ${entry.position <= 3 ? 'tb-row--podium' : ''} ${highlight ? 'is-hit' : ''} ${open ? 'is-open' : ''}`}
      >
        <span className="tb-pos">{String(entry.position).padStart(2, '0')}</span>
        <span className="tb-who">
          <span className="tb-name">{who}</span>
          <span className="tb-co">{concealed ? '' : entry.company}</span>
        </span>
        <span className="tb-mv-c"><Movement value={entry.movement} isNew={entry.isNew} /></span>
        <span className="tb-track" style={{ '--x-frac': `${live ? x / 100 : 0}` } as React.CSSProperties}>
          <span className="tb-track-base" />
          <span className="tb-trail" />
          <span className="tb-dot" />
        </span>
        <span className={`tb-gap ${tight ? 'is-tight' : ''}`}>{gapLabel}</span>
      </button>

      {open && !concealed && (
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
        </div>
      )}
    </div>
  );
}

function StandingsTable({ standings }: { standings: Standings }) {
  const ref = useReveal<HTMLDivElement>(0.05);
  const concealed = useFinalTwoWeeks(standings.closesAt);
  const [open, setOpen] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [guideOpen, setGuideOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [focus, setFocus] = useState<{ lo: number; hi: number } | null>(null);
  const [searchFailed, setSearchFailed] = useState(false);
  const PAGE_SIZE = 20;

  const flat = useMemo(() => standings.packs.flatMap((pack) => pack.entries), [standings]);
  const normalized = searchableText(query);
  const matches = normalized.length >= 2
    ? flat.filter((entry) => searchableText(`${entry.consultant} ${entry.company}`).includes(normalized))
    : [];
  const notFound = searchFailed && normalized.length >= 2 && matches.length === 0;

  const pageCount = Math.max(1, Math.ceil(flat.length / PAGE_SIZE));
  const pageIndex = Math.min(Math.max(1, page), pageCount);
  const windowLo = flat[(pageIndex - 1) * PAGE_SIZE]?.position ?? -1;
  const windowHi = flat[Math.min(pageIndex * PAGE_SIZE, flat.length) - 1]?.position ?? -1;
  const lo = focus ? focus.lo : windowLo;
  const hi = focus ? focus.hi : windowHi;
  const goToStandingsTop = () => document.getElementById('standings')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  /**
   * The search only acts on Enter. Typing narrows the highlights and the
   * helper text, but pressing Enter opens the top match and centres it in
   * the viewport, the same way a click expands a row. Each Enter press
   * re-centres even if the row is already expanded. Clearing the search
   * closes whatever is expanded.
   */
  const [jumpToken, setJumpToken] = useState(0);
  const jumpTarget = useRef<number | null>(null);
  const jumpRange = useRef<{ lo: number; hi: number } | null>(null);
  const jumpBlock = useRef<'center' | 'end'>('center');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [inputFocused, setInputFocused] = useState(false);
  const jumpTo = (position: number) => {
    const index = flat.findIndex((item) => item.position === position);
    if (index >= 0) {
      const isFirst = index === 0;
      const isLast = index === flat.length - 1;
      const focusRange = isLast
        ? { lo: Math.max(1, position - 9), hi: position }
        : isFirst
          ? { lo: position, hi: Math.min(flat.length, position + 9) }
          : { lo: Math.max(1, position - 5), hi: Math.min(flat.length, position + 5) };
      jumpTarget.current = position;
      jumpRange.current = isFirst || isLast ? focusRange : null;
      jumpBlock.current = isLast ? 'end' : 'center';
      setFocus(focusRange);
      setPage(Math.floor(index / PAGE_SIZE) + 1);
    } else {
      jumpTarget.current = position;
      jumpRange.current = null;
    }
    setOpen(position);
    setJumpToken((token) => token + 1);
  };
  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      const target = matches[0];
      if (target) {
        setSearchFailed(false);
        jumpTo(target.position);
      } else {
        setSearchFailed(true);
      }
      inputRef.current?.blur();
    } else if (event.key === 'Escape') {
      inputRef.current?.blur();
    }
  };
  useEffect(() => {
    const position = jumpTarget.current;
    if (position === null) return;
    const range = jumpRange.current;
    jumpRange.current = null;
    const frames: number[] = [];
    frames.push(requestAnimationFrame(() => {
      frames.push(requestAnimationFrame(() => {
        if (range) {
          const first = document.querySelector(`[data-standing-block="true"][data-standing-position="${range.lo}"]`);
          const last = document.querySelector(`[data-standing-block="true"][data-standing-position="${range.hi}"]`);
          if (first && last) {
            const firstRect = first.getBoundingClientRect();
            const lastRect = last.getBoundingClientRect();
            const midpoint = (firstRect.top + lastRect.bottom) / 2;
            window.scrollBy({ top: midpoint - window.innerHeight / 2, behavior: 'smooth' });
            return;
          }
        }
        document.querySelector(`[data-standing-block="true"][data-standing-position="${position}"]`)
          ?.scrollIntoView({ behavior: 'smooth', block: jumpBlock.current });
      }));
    }));
    return () => frames.forEach((frame) => cancelAnimationFrame(frame));
  }, [jumpToken]);

  const helper = normalized.length >= 2
    ? (matches.length ? `Sitting ${ordinal(matches[0].position)} in the field.` : searchFailed ? 'No match for that name.' : 'Keep typing to narrow it down.')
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
            <p className="font-data text-[12px] uppercase tracking-[.14em]" style={{ color: 'var(--pearl-dim)' }}>{standings.updatedLabel}</p>
            <p className="mt-1.5 font-data text-[12px]" style={{ color: 'var(--pearl-faint)' }}>{standings.cadence}</p>
          </div>
        </div>

        <div className="mb-7 flex flex-wrap items-center gap-4">
          <div className="relative" style={{ width: '14rem' }}>
            <input
              ref={inputRef}
              id="find-consultant"
              data-testid="input-find-name"
              value={query}
              disabled={concealed}
              onChange={(event) => { setQuery(event.target.value); setSearchFailed(false); }}
              onKeyDown={handleSearchKeyDown}
              onFocus={() => setInputFocused(true)}
              onBlur={() => setInputFocused(false)}
              placeholder={concealed ? 'Search closes with the competition' : 'Find your name'}
              aria-label={concealed ? 'Search closes with the competition' : 'Find your name'}
              aria-expanded={inputFocused && matches.length > 0}
              aria-controls="list-find-results"
              className="tb-input w-full disabled:cursor-not-allowed disabled:opacity-55"
              style={{ paddingRight: query ? '2rem' : undefined }}
            />
            {query && (
              <button
                type="button"
                data-testid="button-clear-find"
                aria-label="Clear search"
                onClick={() => { setQuery(''); setSearchFailed(false); setOpen(null); setFocus(null); inputRef.current?.focus(); }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2"
                style={{ color: 'var(--pearl-faint)' }}
              >
                <X size={14} />
              </button>
            )}
            {inputFocused && matches.length > 0 && (
              <div
                id="list-find-results"
                role="listbox"
                data-testid="list-find-results"
                className="tb-findlist"
                onMouseDown={(event) => event.preventDefault()}
              >
                <div className="tb-findlist-cap">
                  {matches.length === 1 ? '1 match' : `${matches.length} matches`} · tap a name to open it
                </div>
                {matches.map((entry) => (
                  <button
                    key={entry.position}
                    type="button"
                    role="option"
                    data-testid={`option-find-${entry.position}`}
                    onClick={() => { jumpTo(entry.position); inputRef.current?.blur(); }}
                    className="tb-finditem"
                  >
                    <span className="tb-finditem-name">{entry.consultant}</span>
                    <span className="tb-finditem-co">{entry.company}</span>
                    <span className="tb-finditem-pos">{String(entry.position).padStart(2, '0')}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <p className="text-[13px]" style={{ color: 'var(--pearl-dim)' }}>{helper}</p>
        </div>

        {notFound && (
          <div role="status" data-testid="status-no-match" className="tb-notfound">
            <SearchX size={15} />
            <span>
              <b>{query.trim()}</b> isn’t on the road. Check the spelling, or try a company like “Blue Hour Journeys”.
            </span>
          </div>
        )}

        <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
          <div>
            <button
              type="button"
              data-testid="toggle-guide"
              onClick={() => setGuideOpen((current) => !current)}
              aria-expanded={guideOpen}
              aria-controls="list-read-the-board"
              className="tb-cap flex items-center gap-2"
              style={{ color: 'var(--gold-400)', background: 'transparent', border: 0, padding: 0, cursor: 'pointer' }}
            >
              How to read this
              <ChevronDown size={13} className={`transition-transform duration-300 ${guideOpen ? 'rotate-180' : ''}`} />
            </button>
            {guideOpen && (
              <ul id="list-read-the-board" className="tb-guide mt-3 max-w-[64ch] list-disc space-y-1 pl-5 text-[13px] leading-relaxed" style={{ color: 'var(--pearl-dim)' }}>
                <li>Front: Your marker sits on the road according to how far you are from the consultant out front.</li>
                <li>Behind: How many km's behind you are to the person infront of you.</li>
                <li>Where markers bunch together, that stretch of road is a real fight.</li>
                <li>The up/down arrow is how many places you've moved up/down in the race.</li>
                <li>The dash means you've maintained your place in the race.</li>
                <li>No booking values appear anywhere on this page, not yours and not anyone else's.</li>
              </ul>
            )}
          </div>
          {pageCount > 1 && (
<nav className="flex items-center gap-3" aria-label="Leaderboard pages top">
              <button
                type="button"
                data-testid="button-page-prev-top"
                onClick={() => { setFocus(null); setPage(pageIndex - 1); goToStandingsTop(); }}
                disabled={pageIndex <= 1}
                aria-label="Previous page"
                className="tb-pager tb-pager-arrow"
              >
                <ChevronLeft size={15} />
              </button>
              <span className="tb-cap" style={{ color: 'var(--gold-400)' }}>Page {pageIndex} of {pageCount}</span>
              <button
                type="button"
                data-testid="button-page-next-top"
                onClick={() => { setFocus(null); setPage(pageIndex + 1); goToStandingsTop(); }}
                disabled={pageIndex >= pageCount}
                aria-label="Next page"
                className="tb-pager tb-pager-arrow"
              >
                <ChevronRight size={15} />
              </button>
            </nav>
          )}
        </div>

        <div className="tb-panel px-3 py-2 sm:px-5 sm:py-3">
          <div className="tb-grid tb-axis" aria-hidden="true">
            <div className="tb-axis-pos" />
            <div className="tb-axis-l tb-axis-who">Consultant</div>
            <div className="tb-axis-mv" />
            <div className="tb-scale tb-axis-scale"><span className="l">Back of the field</span><span className="r">Front</span></div>
            <div className="tb-axis-l tb-axis-gap">Behind</div>
          </div>

          {standings.packs.map((pack) => {
            const visible = pack.entries.filter((entry) => entry.position >= lo && entry.position <= hi);
            if (visible.length === 0) return null;
            const startsHere = pack.entries[0].position >= lo;
            const solo = pack.entries.length < 2;
            return (
              <div key={pack.name} className={`tb-pack ${solo ? 'tb-pack--solo' : ''}`}>
                {startsHere && (
                  <div className="tb-pack-name">
                    {solo ? (pack.entries[0]?.position === 1 ? 'Out on their own' : 'Running alone') : `${pack.name} · ${pack.entries.length} consultants`}
                  </div>
                )}
                {visible.map((entry, index) => {
                  const globalIndex = flat.findIndex((item) => item.position === entry.position);
                  return (
                    <StandingsRow
                      key={entry.position}
                      entry={entry}
                      ahead={globalIndex > 0 ? flat[globalIndex - 1] : undefined}
                      behind={flat[globalIndex + 1]}
                      tight={!solo && index > 0}
                      highlight={matches.some((match) => match.position === entry.position)}
                      open={open === entry.position}
                      onToggle={() => setOpen(open === entry.position ? null : entry.position)}
                      concealed={concealed}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>

        {pageCount > 1 && (
          <nav className="mt-7 flex items-center justify-center gap-3" aria-label="Leaderboard pages">
            <button
              type="button"
              data-testid="button-page-prev"
              onClick={() => { setFocus(null); setPage(pageIndex - 1); goToStandingsTop(); }}
              disabled={pageIndex <= 1}
              aria-label="Previous page"
              className="tb-pager tb-pager-arrow"
            >
              <ChevronLeft size={15} />
            </button>
            <span className="tb-cap" style={{ color: 'var(--gold-400)' }}>Page {pageIndex} of {pageCount}</span>
            <button
              type="button"
              data-testid="button-page-next"
              onClick={() => { setFocus(null); setPage(pageIndex + 1); goToStandingsTop(); }}
              disabled={pageIndex >= pageCount}
              aria-label="Next page"
              className="tb-pager tb-pager-arrow"
            >
              <ChevronRight size={15} />
            </button>
          </nav>
        )}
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
      <div ref={ref} className="tb-reveal flex flex-col items-center text-center">
        <p className="eyebrow">The fine print</p>
        <h2 className="font-display mt-3 text-5xl tracking-[-.035em]">Terms</h2>
        <div className="mt-12 grid w-full gap-x-10 gap-y-10 text-left md:grid-cols-2 lg:gap-x-16">
          <ol className="mx-auto w-full max-w-[26rem] space-y-4">
            {terms.slice(0, 3).map((term, index) => (
              <li key={`${term}-${index}`} className="flex gap-5 border-b pb-4 text-[13px] leading-relaxed" style={{ borderColor: 'var(--hair-soft)', color: 'var(--pearl-dim)' }}>
                <span className="font-data w-6 shrink-0 text-right text-[11px]" style={{ color: 'var(--gold-500)' }}>{String(index + 1).padStart(2, '0')}</span>
                <span>{term}</span>
              </li>
            ))}
          </ol>
          <ol className="mx-auto w-full max-w-[26rem] space-y-4">
            {terms.slice(3, 6).map((term, index) => (
              <li key={`${term}-${index}`} className="flex gap-5 border-b pb-4 text-[13px] leading-relaxed" style={{ borderColor: 'var(--hair-soft)', color: 'var(--pearl-dim)' }}>
                <span className="font-data w-6 shrink-0 text-right text-[11px]" style={{ color: 'var(--gold-500)' }}>{String(index + 4).padStart(2, '0')}</span>
                <span>{term}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  const contactQuery = useGetContact();
  const contactEmail = contactQuery.data?.contactEmail ?? 'goldenticket@travelblack.co.za';
  return (
    <footer className="border-t" style={{ borderColor: 'var(--hair)', background: 'var(--ink)' }}>
      <div className="mx-auto flex max-w-[1400px] flex-col items-center gap-8 px-6 py-14 text-center lg:px-12">
        <BrandLockup width={128} />
        <div className="tb-rule w-full max-w-md" />
        <p className="font-data text-[10px] uppercase tracking-[.3em]" style={{ color: 'var(--pearl-faint)' }}>Travel Black · Driven by Excellence</p>
        <p className="text-[13px]" style={{ color: 'var(--pearl-dim)' }}>
          Questions on your position, speak to your Travel Black contact or write to{' '}
          <a data-testid="link-contact" className="hover:underline" style={{ color: 'var(--gold-300)' }} href={`mailto:${contactEmail}`}>{contactEmail}</a>.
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
        <div className="flex flex-col items-center text-center">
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

type AdminSection = 'roster' | 'settings' | 'prizes' | 'terms' | 'snapshots' | 'audit';

function AdminLogin({ onLoggedIn }: { onLoggedIn: (session: AdminSession) => void }) {
  const login = useAdminLogin();
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setMessage('');
    login.mutate(
      { data: { password } },
      {
        onSuccess: (data) => {
          setCsrfTokenGetter(() => data.csrfToken ?? null);
          onLoggedIn(data);
        },
        onError: () => setMessage('That password was not accepted.'),
      },
    );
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

function AdminLayout({ section, setSection, children, onLogout, logoutPending }: { section: AdminSection; setSection: (section: AdminSection) => void; children: ReactNode; onLogout: () => void; logoutPending?: boolean }) {
  const items: { id: AdminSection; label: string; icon: typeof UsersRound }[] = [
    { id: 'roster', label: 'Roster & publish', icon: UsersRound },
    { id: 'settings', label: 'Competition settings', icon: Settings2 },
    { id: 'prizes', label: 'Prizes', icon: Trophy },
    { id: 'terms', label: 'Terms', icon: FileText },
    { id: 'snapshots', label: 'Snapshot history', icon: RotateCcw },
    { id: 'audit', label: 'Audit history', icon: History },
  ];
  const ribbonRef = useRef<HTMLDivElement | null>(null);
  const activeTabRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const ribbon = ribbonRef.current;
    const active = activeTabRef.current;
    if (!ribbon || !active) return;
    const centred = active.offsetLeft - (ribbon.clientWidth - active.offsetWidth) / 2;
    ribbon.scrollTo({ left: Math.max(0, centred), behavior: 'smooth' });
  }, [section]);
  return (
    <Shell>
      <div className="min-h-[100dvh] lg:grid lg:grid-cols-[250px_1fr]">
        <aside className="border-b p-6 lg:border-b-0 lg:border-r lg:p-8" style={{ borderColor: 'var(--hair-soft)', background: 'var(--ink-2)' }}>
          <div className="flex items-center justify-between lg:block">
            <MarkInline compact />
            <button data-testid="button-admin-logout-mobile" onClick={onLogout} disabled={logoutPending} className="rounded-[2px] border border-transparent p-2 transition-colors hover:border-[var(--gold-600)] hover:bg-[rgba(201,153,34,0.10)] hover:text-[var(--gold-200)] disabled:cursor-not-allowed disabled:opacity-50 lg:hidden" style={{ color: 'var(--pearl-faint)' }}><LogOut size={16} /></button>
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
          <button data-testid="button-admin-logout" onClick={onLogout} disabled={logoutPending} className="eyebrow eyebrow-quiet mt-16 hidden items-center gap-2 rounded-[2px] border border-transparent px-3 py-2 transition-colors hover:border-[var(--gold-600)] hover:bg-[rgba(201,153,34,0.10)] hover:text-[var(--gold-200)] disabled:cursor-not-allowed disabled:opacity-50 lg:flex"><LogOut size={14} /> Sign out</button>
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
            <div ref={ribbonRef} className="tb-ribbon mt-6 lg:hidden" role="tablist" aria-label="Admin sections">
              {items.map(({ id, label }) => (
                <button
                  data-testid={`button-mobile-section-${id}`}
                  key={id}
                  ref={section === id ? activeTabRef : undefined}
                  role="tab"
                  aria-selected={section === id}
                  onClick={() => setSection(id)}
                  className="tb-ribbon-tab"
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

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function Notice({ children, error = false, success = false, className = 'text-xs' }: { children: ReactNode; error?: boolean; success?: boolean; className?: string }) {
  const tone = error
    ? { borderColor: 'var(--gold-600)', color: 'var(--gold-300)' }
    : success
      ? { borderColor: 'var(--gold-500)', color: 'var(--gold-200)' }
      : { borderColor: 'var(--hair)', color: 'var(--pearl-dim)' };
  return (
    <div className={`mb-6 flex items-center gap-3 border px-4 py-3 ${className}`} style={tone}>
      {success ? <Check size={14} style={{ color: 'var(--gold-300)', flexShrink: 0 }} /> : <span className="h-1.5 w-1.5" style={{ background: 'var(--gold-400)' }} />}{children}
    </div>
  );
}

/** Every reporting period starts here; the admin can only choose the end date. */
const REPORTING_PERIOD_START = new Date(2026, 0, 1);

/** Renders a reporting period label in the stored format, e.g. "January 1 to September 15 2026". */
function reportingPeriodFromRange(from: Date, to: Date): string {
  const monthDay = (date: Date) => `${date.toLocaleString('en-GB', { month: 'long' })} ${date.getDate()}`;
  return `${monthDay(from)} to ${monthDay(to)} ${to.getFullYear()}`;
}

type ReportingPeriodRange = { from: Date; to: Date };

/** Parses a stored "January 10 to September 15 2026" label back into dates for the calendar. Returns undefined when unreadable. */
function reportingPeriodToRange(label: string): ReportingPeriodRange | undefined {
  const range = /^([A-Za-z]{3,9})\s+(\d{1,2})\s+to\s+([A-Za-z]{3,9})\s+(\d{1,2})\s+(\d{4})$/.exec(label.trim());
  if (range) {
    const from = new Date(`${range[1]} ${range[2]}, ${range[5]}`);
    const to = new Date(`${range[3]} ${range[4]}, ${range[5]}`);
    if (!Number.isNaN(from.getTime()) && !Number.isNaN(to.getTime())) return { from, to };
    return undefined;
  }
  const single = /^([A-Za-z]{3,9})\s+(\d{4})$/.exec(label.trim());
  if (single) {
    const date = new Date(`${single[1]} 1, ${single[2]}`);
    if (!Number.isNaN(date.getTime())) return { from: date, to: date };
  }
  return undefined;
}

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function monthName(month: number): string {
  return new Date(2000, month, 1).toLocaleString('en-GB', { month: 'long' });
}

function formatDayShort(date: Date): string {
  return `${date.getDate()} ${date.toLocaleString('en-GB', { month: 'short' })}`;
}

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function ReportingPeriodCalendar({ value, onSelect, onClose }: { value: ReportingPeriodRange | undefined; onSelect: (from: Date, to: Date) => void; onClose: () => void }) {
  const now = new Date();
  const from = REPORTING_PERIOD_START;
  /** The only browsable months: the current month and the one before it. Each keeps its own year, so December resolves to the previous year. */
  const months = [
    new Date(now.getFullYear(), now.getMonth() - 1, 1),
    new Date(now.getFullYear(), now.getMonth(), 1),
  ];
  const requested = value?.to ?? months[1];
  const storedMonth = months.findIndex((month) => month.getTime() === new Date(requested.getFullYear(), requested.getMonth(), 1).getTime());
  const [monthIndex, setMonthIndex] = useState(storedMonth === -1 ? 1 : storedMonth);
  const [to, setTo] = useState<Date | null>(value?.to ?? null);
  const viewMonth = months[monthIndex].getMonth();
  const viewYear = months[monthIndex].getFullYear();
  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const cells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
  const days = Array.from({ length: cells }, (_, index) => {
    const day = index - firstWeekday + 1;
    return day >= 1 && day <= daysInMonth ? day : null;
  });
  const rangeEnd = to && to.getTime() > from.getTime() ? to : null;
  const isBeforeStart = (day: number) => new Date(viewYear, viewMonth, day).getTime() < from.getTime();
  const pick = (day: number) => {
    if (isBeforeStart(day)) return;
    const date = new Date(viewYear, viewMonth, day);
    setTo(date);
    onSelect(from, date);
    onClose();
  };
  const dayCell = (day: number): { background: string; color: string } => {
    const date = new Date(viewYear, viewMonth, day);
    const isEdge = isSameDay(date, from) || (to !== null && isSameDay(date, to));
    if (isEdge) return { background: 'linear-gradient(120deg, var(--gold-500), var(--gold-300))', color: 'var(--ink)' };
    if (isBeforeStart(day)) return { background: 'transparent', color: 'var(--gold-700)' };
    if (rangeEnd && date.getTime() > from.getTime() && date.getTime() <= rangeEnd.getTime()) {
      return { background: 'rgba(201, 153, 34, 0.16)', color: 'var(--pearl-dim)' };
    }
    return { background: 'transparent', color: 'var(--pearl-dim)' };
  };
  return (
    <div className="w-[19.5rem]">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <select
            aria-label="Month"
            value={monthIndex}
            onChange={(event) => setMonthIndex(Number(event.target.value))}
            className="tb-input appearance-none pr-8"
            style={{ cursor: 'pointer' }}
          >
            {months.map((month, index) => (
              <option key={index} value={index}>{monthName(month.getMonth())} {month.getFullYear()}</option>
            ))}
          </select>
          <ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--gold-500)' }} />
        </div>
      </div>
      <div className="mt-5 flex items-center justify-between gap-2 font-data text-[10px] uppercase tracking-[.08em]" style={{ color: 'var(--pearl-faint)' }}>
        <span>From <b style={{ color: 'var(--gold-300)' }}>{formatDayShort(from)} {from.getFullYear()}</b></span>
        <ArrowRight size={12} className="shrink-0" style={{ color: 'var(--gold-600)' }} />
        <span className="text-right">To <b style={{ color: to ? 'var(--gold-300)' : 'var(--gold-700)' }}>{to ? formatDayShort(to) : 'select'}</b></span>
      </div>
      <div className="mt-4 grid grid-cols-7 gap-1">
        {WEEKDAY_NAMES.map((name) => (
          <div key={name} className="text-center font-data text-[10px] uppercase tracking-[.08em]" style={{ color: 'var(--pearl-faint)' }}>{name.slice(0, 1)}</div>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-7 gap-1">
        {days.map((day, index) => (
          day == null ? (
            <div key={index} className="h-10" />
          ) : (
            <button
              key={index}
              type="button"
              disabled={isBeforeStart(day)}
              onClick={() => pick(day)}
              className="h-10 rounded-sm text-sm transition-colors enabled:hover:bg-[var(--wash)] enabled:hover:text-[var(--gold-200)] disabled:cursor-not-allowed"
              style={{
                fontFamily: 'var(--app-font-mono)',
                ...dayCell(day),
                ...(now.getFullYear() === viewYear && now.getMonth() === viewMonth && now.getDate() === day
                  ? { boxShadow: 'inset 0 0 0 1px var(--gold-600)' }
                  : {}),
              }}
            >{day}</button>
          )
        ))}
      </div>
    </div>
  );
}

function RosterPanel() {
  const queryClient = useQueryClient();
  const upload = useCreateImport();
  const patchRow = useUpdateImportRow();
  const publish = usePublishImport();
  const deleteImport = useDeleteImport();
  const imports = useGetAdminImports({ query: { queryKey: getGetAdminImportsQueryKey() } });
  const settings = useGetAdminSettings({ query: { queryKey: getGetAdminSettingsQueryKey() } });
  const [label, setLabel] = useState('');
  const [raw, setRaw] = useState('');
  const [picked, setPicked] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [confirmDropped, setConfirmDropped] = useState(false);
  const [confirmEarlierCutoff, setConfirmEarlierCutoff] = useState(false);
  const [overrideWhenClosed, setOverrideWhenClosed] = useState(false);
  const [drafts, setDrafts] = useState<Record<number, RowDraft>>({});
  const [openImportId, setOpenImportId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; label: string } | null>(null);
  const [pickOpen, setPickOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [rowQuery, setRowQuery] = useState('');
  const successRef = useRef<HTMLDivElement | null>(null);
  const scrollToSuccessRef = useRef(false);
  const insertedRange = useMemo(() => reportingPeriodToRange(label), [label]);
  const resumed = useResumeReport(openImportId);

  useEffect(() => {
    if (!resumed.data) return;
    setReport(resumed.data);
    setFileName(resumed.data.importInfo.sourceFilename);
    setLabel(resumed.data.importInfo.reportingPeriod ?? '');
    setConfirmDropped(false);
    setConfirmEarlierCutoff(false);
    setDrafts({});
    setOpenImportId(null);
    setActionError(null);
  }, [resumed.data]);

  useEffect(() => {
    if (!successMessage || !scrollToSuccessRef.current) return;
    scrollToSuccessRef.current = false;
    successRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [successMessage]);

  const source = picked ?? (raw.trim().length > 0 ? new File([raw], 'paste.csv', { type: 'text/csv' }) : null);
  const importId = report?.importInfo.id ?? null;
  const needsDropConfirm = (report?.dropped.length ?? 0) > 0;
  const windowClosed =
    settings.data?.opensAt != null &&
    settings.data.closesAt != null &&
    (Date.now() < new Date(settings.data.opensAt).getTime() || Date.now() > new Date(settings.data.closesAt).getTime());
  const needsCutoffConfirm = report?.coverage.cutoffIsBehindLive ?? false;
  const canPublish =
    report != null &&
    report.importInfo.status === 'pending_review' &&
    report.summary.publishable &&
    (!needsDropConfirm || confirmDropped) &&
    (!needsCutoffConfirm || confirmEarlierCutoff) &&
    (!windowClosed || overrideWhenClosed);

  const clearImportForm = () => {
    setLabel('');
    setRaw('');
    setPicked(null);
    setPickOpen(false);
    setSuccessMessage(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const clearImportState = () => {
    clearImportForm();
    setReport(null);
    setFileName(null);
    setConfirmDropped(false);
    setOverrideWhenClosed(false);
    setConfirmEarlierCutoff(false);
    setDrafts({});
    setOpenImportId(null);
    setActionError(null);
    setSuccessMessage(null);
    setRowQuery('');
  };

  const submitUpload = () => {
    if (!source) return;
    setSuccessMessage(null);
    upload.mutate(
      { data: { file: source, reportingPeriod: label } },
      {
        onSuccess: (data) => {
          setReport(data);
          setFileName(source.name);
          setConfirmDropped(false);
          setOverrideWhenClosed(false);
          setDrafts({});
          setActionError(null);
          setRowQuery('');
          queryClient.invalidateQueries({ queryKey: getGetAdminImportsQueryKey() });
          const name = data.importInfo.sourceFilename ?? source.name;
          setSuccessMessage(`Roster "${name}" uploaded and validated: ${data.summary.valid} valid, ${data.summary.error} error${data.summary.error === 1 ? '' : 's'}.`);
        },
        onError: (error) => { setSuccessMessage(null); setActionError(errorMessage(error, 'Could not validate the roster.')); },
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
      {
        onSuccess: (data) => {
          setReport(data);
          setDrafts((prev) => { const next = { ...prev }; delete next[row.id]; return next; });
          setActionError(null);
        },
        onError: (error) => setActionError(errorMessage(error, 'Could not save that row.')),
      },
    );
  };

  const toggleRejected = (row: ImportRowReport, rejected: boolean) => {
    if (importId == null) return;
    patchRow.mutate(
      { id: importId, rowId: row.id, data: { rejected } },
      {
        onSuccess: (data) => {
          setReport(data);
          setDrafts((prev) => { const next = { ...prev }; delete next[row.id]; return next; });
          setActionError(null);
        },
        onError: (error) => setActionError(errorMessage(error, 'Could not update that row.')),
      },
    );
  };

  const runPublish = () => {
    if (importId == null || !canPublish) return;
    setSuccessMessage(null);
    publish.mutate(
      { id: importId, data: { confirmDropped, ...(needsCutoffConfirm ? { confirmEarlierCutoff } : {}), ...(windowClosed ? { overrideWhenClosed } : {}) } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetStandingsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetAdminSnapshotsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetAdminImportsQueryKey() });
          setActionError(null);
          clearImportState();
          scrollToSuccessRef.current = true;
          setSuccessMessage(`Roster published to the live board${label ? ` for ${label}` : ''}.`);
        },
        onError: (error) => { setSuccessMessage(null); setActionError(errorMessage(error, 'Could not publish this report.')); },
      },
    );
  };

  const requestDelete = (id: number, label: string) => {
    deleteImport.reset();
    setDeleteTarget({ id, label });
  };

  const confirmDelete = () => {
    if (!deleteTarget || deleteImport.isPending) return;
    const deletedId = deleteTarget.id;
    deleteImport.mutate(
      { id: deletedId },
      {
        onSuccess: () => {
          queryClient.removeQueries({ queryKey: getGetImportReportQueryKey(deletedId) });
          queryClient.invalidateQueries({ queryKey: getGetAdminImportsQueryKey() });
          queryClient.invalidateQueries({ queryKey: getGetAdminAuditQueryKey() });
          if (openImportId === deletedId || report?.importInfo.id === deletedId) clearImportState();
          setDeleteTarget(null);
        },
      },
    );
  };

  const pendingReport = report;
  const errorRows = pendingReport ? pendingReport.rows.filter((row) => row.errors.length > 0) : [];
  const cleanRows = pendingReport ? pendingReport.rows.filter((row) => row.errors.length === 0) : [];
  const rowSearch = rowQuery.trim().toLowerCase();
  const matchesRowSearch = (row: ImportRowReport) => !rowSearch || `${row.consultant ?? ''} ${row.company ?? ''}`.toLowerCase().includes(rowSearch);
  const filteredErrorRows = errorRows.filter(matchesRowSearch);
  const filteredCleanRows = cleanRows.filter(matchesRowSearch);
  const noRowMatches = rowSearch.length > 0 && (!pendingReport || pendingReport.rows.length > 0) && filteredErrorRows.length === 0 && filteredCleanRows.length === 0;
  return (
    <div className="max-w-6xl">
      <Notice className="text-sm">Booking values are restricted to this private admin preview and are never sent to the public board.</Notice>
      {successMessage && <div ref={successRef}><Notice success className="text-sm"><span data-testid="status-roster-success" role="status">{successMessage}</span></Notice></div>}
      {actionError && <Notice error className="text-sm">{actionError}</Notice>}
      <div className="grid gap-8 xl:grid-cols-2">
        <section className="border p-6 sm:p-8" style={{ borderColor: 'var(--hair)', background: 'var(--surface)' }}>
          <div className="flex items-center justify-between">
            <div>
              <p className="eyebrow">1 · Import</p>
              <h2 className="font-display mt-2 text-2xl tracking-[-.03em]">Upload roster CSV</h2>
            </div>
            <Upload size={18} style={{ color: 'var(--gold-500)' }} />
          </div>
          <label className="mt-8 block">
            <span className="tb-cap">Reporting period (optional)</span>
            <Popover open={pickOpen} onOpenChange={setPickOpen}>
              <PopoverTrigger asChild>
                <button data-testid="input-reporting-period" type="button" className="tb-input mt-2 flex items-center justify-between gap-2 text-left" style={{ cursor: 'pointer' }}>
                  <span className="truncate" style={{ color: label ? 'var(--pearl)' : 'var(--pearl-faint)' }}>{label || 'Taken from the last booking date'}</span>
                  <CalendarDays size={15} style={{ color: 'var(--gold-500)', flexShrink: 0 }} />
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" sideOffset={6} className="w-auto" style={{ background: 'var(--ink-2)', borderColor: 'var(--gold-700)', color: 'var(--pearl)' }}>
                <ReportingPeriodCalendar value={insertedRange} onSelect={(from, to) => setLabel(reportingPeriodFromRange(from, to))} onClose={() => setPickOpen(false)} />
              </PopoverContent>
            </Popover>
            <p className="mt-2 text-[11px] leading-relaxed" style={{ color: 'var(--pearl-faint)' }}>Leave this blank and the label is taken from the last booking date in the file. Every reporting period starts on 1 January 2026, so the calendar only lets you set the end date, within the current or previous month.</p>
          </label>
          <label className="mt-5 flex cursor-pointer items-center gap-3 border border-dashed px-4 py-4 text-xs" style={{ borderColor: 'var(--gold-700)', background: 'var(--ink-2)', color: 'var(--gold-200)' }}>
            <Upload size={15} /><span>{picked ? picked.name : 'Choose a CSV file'}</span>
            <input ref={fileInputRef} data-testid="input-import-file" type="file" accept=".csv,text/csv" className="sr-only" onChange={(event) => setPicked(event.target.files?.[0] ?? null)} />
          </label>
          <label className="mt-5 block">
            <span className="tb-cap">Or paste the roster</span>
            <textarea data-testid="textarea-roster-csv" value={raw} onChange={(event) => setRaw(event.target.value)} rows={7} placeholder={'Consultant, Company, Date, Booking value\n"Vanessa, Cape Town, 1st", "Travel Co", 05/09/2026, 420000\nOne booking per line. The date sets the month the booking counts towards.'} className="tb-input mt-2 resize-y leading-relaxed" />
          </label>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button data-testid="button-validate-roster" onClick={submitUpload} disabled={upload.isPending || !source} className="tb-btn tb-btn-primary"><Upload size={14} /> {upload.isPending ? 'Validating on server' : 'Validate & upload'}</button>
            <button data-testid="button-cancel-roster" type="button" onClick={clearImportForm} disabled={upload.isPending} className="tb-btn tb-btn-ghost">Cancel</button>
          </div>
        </section>

        <section className="border p-6 sm:p-8" style={{ borderColor: 'var(--hair)', background: 'var(--surface)' }}>
          <div>
            <p className="eyebrow">2 · Review</p>
            <h2 className="font-display mt-2 text-2xl tracking-[-.03em]">Validation report</h2>
          </div>
          {pendingReport ? (
            <>
              <div className="mt-5 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-data" style={{ color: 'var(--pearl-faint)' }}>{fileName ?? `Import #${pendingReport.importInfo.id}`}</span>
                <StatusChip status={pendingReport.importInfo.status} />
              </div>
              {pendingReport.reportIssues.map((issue, index) => (
                <div key={`${issue.code}-${index}`} className="mt-3 flex items-start gap-2 border px-3 py-2 text-[11px]" style={{ borderColor: issue.level === 'error' ? 'var(--gold-700)' : 'var(--hair)', color: issue.level === 'error' ? 'var(--gold-300)' : 'var(--pearl-dim)' }}>
                  <CircleAlert size={12} className="mt-0.5 shrink-0" /><span>{issue.message}</span>
                </div>
              ))}
              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {[['Total', pendingReport.summary.total], ['Valid', pendingReport.summary.valid], ['Errors', pendingReport.summary.error], ['New', pendingReport.summary.newCount], ['Changed', pendingReport.summary.changedCount], ['Dropped', pendingReport.summary.droppedCount]].map(([name, value]) => (
                  <div key={name as string} className="border p-3" style={{ borderColor: 'var(--hair-soft)', background: 'var(--ink-2)' }}>
                    <p className="tb-cap">{name}</p>
                    <p className="font-display mt-2 text-2xl" style={{ color: 'var(--gold-200)' }}>{value}</p>
                  </div>
                ))}
              </div>
              {pendingReport.coverage.cutoffDate !== null && (
                <div className="mt-5 border p-4" style={{ borderColor: 'var(--gold-700)', background: 'var(--ink-2)' }}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="tb-cap" style={{ color: 'var(--gold-300)' }}>What this file covers</p>
                    <p className="font-data text-xs" style={{ color: 'var(--gold-400)' }}>
                      {pendingReport.coverage.startLabel ?? 'no start'} to {pendingReport.coverage.cutoffLabel}
                    </p>
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed" style={{ color: 'var(--pearl-dim)' }}>
                    {pendingReport.coverage.totalLines} booking line{pendingReport.coverage.totalLines === 1 ? '' : 's'} across{' '}
                    {pendingReport.coverage.monthLabels.length} month{pendingReport.coverage.monthLabels.length === 1 ? '' : 's'}. The cut-off is read from the last booking date, so the board always matches the file.
                  </p>
                  {pendingReport.coverage.monthLabels.length > 0 && (
                    <p className="mt-2 font-data text-[10px] leading-relaxed" style={{ color: 'var(--pearl-faint)' }}>
                      {pendingReport.coverage.monthLabels.join(' · ')}
                    </p>
                  )}
                </div>
              )}
              {pendingReport.coverage.cutoffIsBehindLive && (
                <div className="mt-3 border p-4" style={{ borderColor: 'var(--gold-700)' }}>
                  <p className="tb-cap flex items-center gap-2" style={{ color: 'var(--gold-300)' }}>
                    <CircleAlert size={12} /> This file ends before the live board
                  </p>
                  <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--pearl-dim)' }}>
                    The live board runs to a later month. Publishing this file will rewind the race and can erase months of movement history.
                  </p>
                  <label className="mt-3 flex gap-2 text-xs" style={{ color: 'var(--gold-200)' }}>
                    <input data-testid="input-confirm-earlier-cutoff" type="checkbox" checked={confirmEarlierCutoff} onChange={(event) => setConfirmEarlierCutoff(event.target.checked)} /> I understand this rewinds the board
                  </label>
                </div>
              )}
              {pendingReport.dropped.length > 0 && (
                <div className="mt-5 border p-4 text-xs" style={{ borderColor: 'var(--gold-700)' }}>
                  <p className="tb-cap" style={{ color: 'var(--gold-300)' }}>Leaving the board</p>
                  <p className="mt-2 leading-relaxed" style={{ color: 'var(--pearl-dim)' }}>These consultants are on the live board now but are missing from this upload:</p>
                  <p className="mt-2 font-data" style={{ color: 'var(--gold-400)' }}>{pendingReport.dropped.join(', ')}</p>
                  <label className="mt-4 flex gap-2 text-xs" style={{ color: 'var(--gold-200)' }}>
                    <input data-testid="input-confirm-dropped" type="checkbox" checked={confirmDropped} onChange={(event) => setConfirmDropped(event.target.checked)} /> I confirm the dropped consultants are intentional
                  </label>
                </div>
              )}
            </>
          ) : (
            <div className="mt-8 border border-dashed p-10 text-center" style={{ borderColor: 'var(--hair)' }}>
              <UsersRound size={20} className="mx-auto" style={{ color: 'var(--pearl-faint)' }} />
              <p className="mt-4 text-sm" style={{ color: 'var(--pearl-dim)' }}>No import yet. Validate a roster above to see the server-side report here.</p>
            </div>
          )}
        </section>
      </div>
      {pendingReport && (
        <section className="mt-8 border p-6 sm:p-8" style={{ borderColor: 'var(--hair)', background: 'var(--surface)' }}>
          <div className="flex items-center justify-between">
            <div>
              <p className="eyebrow">3 · Rows</p>
              <h2 className="font-display mt-2 text-2xl tracking-[-.03em]">Review every row</h2>
            </div>
            <p className="max-w-md text-right text-[11px] leading-relaxed" style={{ color: 'var(--pearl-faint)' }}>Fix values on error rows or exclude a row with the toggle. The server re-validates each correction.</p>
          </div>
          <label className="mt-6 flex items-center gap-3 border px-4 py-3" style={{ borderColor: 'var(--hair)', background: 'var(--ink-2)' }}>
            <Search size={15} style={{ color: 'var(--pearl-faint)', flexShrink: 0 }} />
            <input data-testid="input-roster-search" value={rowQuery} onChange={(event) => setRowQuery(event.target.value)} placeholder="Search consultants or companies" className="w-full min-w-0 bg-transparent text-sm outline-none" style={{ color: 'var(--pearl)' }} />
            {rowQuery && <button data-testid="button-clear-roster-search" type="button" onClick={() => setRowQuery('')} aria-label="Clear search" className="shrink-0" style={{ color: 'var(--pearl-faint)' }}><X size={14} /></button>}
          </label>
          {filteredErrorRows.length > 0 && (
            <div className="mt-6 border p-4" style={{ borderColor: 'var(--gold-700)', background: 'var(--ink-2)' }}>
              <div className="flex items-center justify-between gap-3">
                <p className="tb-cap flex items-center gap-2" style={{ color: 'var(--gold-300)' }}>
                  <CircleAlert size={12} /> Identified errors
                </p>
                <p className="font-data text-[10px] uppercase tracking-[.12em]" style={{ color: 'var(--pearl-faint)' }}>{filteredErrorRows.length} row{filteredErrorRows.length === 1 ? '' : 's'}</p>
              </div>
              <div className="mt-3 max-h-[26rem] overflow-auto border-y" style={{ borderColor: 'var(--hair-soft)' }}>
                {filteredErrorRows.map((row) => <RowRow key={row.id} row={row} draft={drafts[row.id]} setDraft={(draft) => setDrafts((prev) => ({ ...prev, [row.id]: draft }))} onSave={() => saveRow(row)} onReject={(rejected) => toggleRejected(row, rejected)} busy={patchRow.isPending} />)}
              </div>
            </div>
          )}
          {filteredCleanRows.length > 0 && (
            <div className="mt-6">
              <div className="flex items-center justify-between gap-3">
                <p className="tb-cap" style={{ color: 'var(--pearl-faint)' }}>Valid rows</p>
                <p className="font-data text-[10px] uppercase tracking-[.12em]" style={{ color: 'var(--pearl-faint)' }}>{filteredCleanRows.length} row{filteredCleanRows.length === 1 ? '' : 's'}</p>
              </div>
              <div className="mt-3 max-h-[34rem] overflow-auto border-y" style={{ borderColor: 'var(--hair-soft)' }}>
                {filteredCleanRows.map((row) => <RowRow key={row.id} row={row} draft={drafts[row.id]} setDraft={(draft) => setDrafts((prev) => ({ ...prev, [row.id]: draft }))} onSave={() => saveRow(row)} onReject={(rejected) => toggleRejected(row, rejected)} busy={patchRow.isPending} />)}
              </div>
            </div>
          )}
          {noRowMatches && <div className="mt-6 border border-dashed p-10 text-center text-sm" style={{ borderColor: 'var(--hair)', color: 'var(--pearl-faint)' }}>No consultants or companies match "{rowQuery.trim()}".</div>}
          {pendingReport.rows.length === 0 && <div className="mt-6 border border-dashed p-10 text-center text-sm" style={{ borderColor: 'var(--hair)', color: 'var(--pearl-faint)' }}>No data rows were found in the file.</div>}
        </section>
      )}
      {pendingReport && (
        <div className="mt-8">
          {windowClosed && (
            <label className="mb-3 flex items-center gap-2 border px-4 py-3 text-xs" style={{ borderColor: 'var(--gold-700)', color: 'var(--gold-200)' }}>
              <input data-testid="input-override-when-closed" type="checkbox" checked={overrideWhenClosed} onChange={(event) => setOverrideWhenClosed(event.target.checked)} /> Publish anyway while the competition window is closed (override)
            </label>
          )}
          <button data-testid="button-publish-import" onClick={runPublish} disabled={!canPublish || publish.isPending} className="tb-btn tb-btn-primary w-full"><Check size={14} /> {publish.isPending ? 'Publishing snapshot' : 'Publish this validated roster to the board'}</button>
        </div>
      )}
      <section className="mt-12 border p-6 sm:p-8" style={{ borderColor: 'var(--hair)', background: 'var(--surface)' }}>
        <div>
          <p className="eyebrow">Import history</p>
          <p className="mt-3 text-sm" style={{ color: 'var(--pearl-dim)' }}>Review uploaded files and their validation reports. Deleting an import removes its file record while keeping any published snapshot intact.</p>
        </div>
        {imports.data && imports.data.length > 0 ? (
          <div className="mt-5 border-y" style={{ borderColor: 'var(--hair-soft)' }}>
            {imports.data.map((item) => (
              <div className="flex flex-col gap-3 border-b py-4 sm:flex-row sm:items-center sm:justify-between" style={{ borderColor: 'var(--hair-soft)' }} key={item.id}>
                <div>
                  <p className="font-data text-xs" style={{ color: 'var(--gold-400)' }}>{item.reportingPeriod ?? `Import ${item.id}`}</p>
                  {item.cutoffDate && <p className="mt-1 font-data text-[10px]" style={{ color: 'var(--gold-500)' }}>Cut-off {item.cutoffDate}{item.coverageStart ? ` · from ${item.coverageStart}` : ''}</p>}
                  <p className="mt-1 font-data text-[10px]" style={{ color: 'var(--pearl-faint)' }}>{item.sourceFilename ?? item.id} · {new Date(item.importedAt).toLocaleString('en-ZA')} · {item.validCount} valid / {item.errorCount} errors / {item.rejectedCount} excluded</p>
                  {item.publishedLabel && <p className="mt-1 font-data text-[10px]" style={{ color: 'var(--gold-500)' }}>Published as {item.publishedLabel}</p>}
                </div>
                <div className="flex items-center gap-3">
                  <StatusChip status={item.status} />
                  <button data-testid={`button-open-import-${item.id}`} type="button" onClick={() => setOpenImportId(item.id)} disabled={item.status === 'published' || item.status === 'pending_review'} className="tb-btn tb-btn-ghost self-start"><RotateCcw size={13} /> Open</button>
                  <button data-testid={`button-delete-import-${item.id}`} type="button" onClick={() => requestDelete(item.id, item.sourceFilename ?? `Import ${item.id}`)} disabled={deleteImport.isPending} className="tb-btn tb-btn-delete self-start"><Trash2 size={13} /> Delete</button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-5 border border-dashed p-12 text-center text-sm" style={{ borderColor: 'var(--hair)', color: 'var(--pearl-faint)' }}>No imports have been uploaded yet.</div>
        )}
      </section>
      {deleteTarget && (
        <AlertDialog
          open
          onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        >
          <AlertDialogContent style={{ background: 'var(--surface)', borderColor: 'var(--hair)', color: 'var(--pearl)' }}>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this import?</AlertDialogTitle>
              <AlertDialogDescription>
                This permanently deletes {deleteTarget.label} and its validation rows. Published snapshots are kept intact and detached from the import.
              </AlertDialogDescription>
            </AlertDialogHeader>
            {deleteImport.isError && (
              <p role="alert" className="text-xs" style={{ color: 'var(--gold-300)' }}>
                {deleteImport.error instanceof Error ? deleteImport.error.message : 'Could not delete this import.'}
              </p>
            )}
            <AlertDialogFooter>
              <AlertDialogCancel type="button" className="tb-btn tb-btn-ghost">Keep import</AlertDialogCancel>
              <AlertDialogAction type="button" className="tb-btn tb-btn-primary" disabled={deleteImport.isPending} onClick={(event) => { event.preventDefault(); confirmDelete(); }}>
                {deleteImport.isPending ? 'Deleting…' : 'Delete permanently'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}

type RowDraft = { consultant: string; company: string; value: string };

function defaultDraft(row: ImportRowReport): RowDraft {
  return { consultant: row.consultant ?? '', company: row.company ?? '', value: row.value != null ? String(row.value) : '' };
}

function StatusChip({ status }: { status: string }) {
  const label = status === 'pending_review' ? 'Pending review' : status === 'published' ? 'Published' : 'Accepted';
  const style = status === 'published'
    ? { color: 'var(--gold-200)', borderColor: 'var(--gold-600)', background: 'rgba(201, 153, 34, 0.10)' }
    : { color: 'var(--pearl-dim)', borderColor: 'var(--hair)', background: 'transparent' };
  return (
    <span className="rounded-[2px] border px-2 py-1 font-data text-[9px] uppercase tracking-[.12em]" style={style}>{label}</span>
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
  const field = 'w-full min-w-0 flex-none border bg-[var(--ink-2)] px-2 py-2 font-data text-xs outline-none';
  return (
    <div className="border-b py-3" style={{ borderColor: 'var(--hair-soft)' }}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <span className="w-12 shrink-0 font-data text-xs" style={{ color: 'var(--gold-600)' }}>{String(row.rowNumber).padStart(2, '0')}</span>
        {editing ? (
          <>
            <input data-testid={`input-row-consultant-${row.id}`} value={draft?.consultant ?? row.consultant ?? ''} onChange={(event) => setDraft({ consultant: event.target.value, company: draft?.company ?? row.company ?? '', value })} className={`${field} basis-1/4`} style={{ borderColor: 'var(--hair)' }} placeholder="Consultant" />
            <input data-testid={`input-row-company-${row.id}`} value={draft?.company ?? row.company ?? ''} onChange={(event) => setDraft({ consultant: draft?.consultant ?? row.consultant ?? '', company: event.target.value, value })} className={`${field} basis-1/4`} style={{ borderColor: 'var(--hair)' }} placeholder="Company" />
            <input data-testid={`input-row-value-${row.id}`} value={value} onChange={(event) => setDraft({ consultant: draft?.consultant ?? row.consultant ?? '', company: draft?.company ?? row.company ?? '', value: event.target.value })} className={`${field} basis-1/5`} style={{ borderColor: 'var(--hair)' }} placeholder="Value" />
            <button data-testid={`button-save-row-${row.id}`} onClick={onSave} disabled={busy} className="tb-btn tb-btn-ghost shrink-0"><Save size={12} className="mr-1 inline" /> Save</button>
          </>
        ) : (
          <>
            <span className={`min-w-0 flex-none text-sm ${excluded ? 'line-through' : ''}`} style={{ color: excluded ? 'var(--pearl-faint)' : 'var(--pearl)' }}>{row.consultant}</span>
            <span className="min-w-0 flex-none basis-1/4 truncate text-xs" style={{ color: 'var(--pearl-faint)' }}>{row.company}</span>
            <span className="min-w-0 flex-none basis-1/5 font-data text-xs" style={{ color: 'var(--pearl-dim)' }}>R {row.value != null ? row.value.toLocaleString('en-ZA') : '–'}</span>
            <span className="hidden min-w-0 flex-1 truncate font-data text-[10px] lg:inline" style={{ color: 'var(--pearl-faint)' }}>
              {row.lineCount > 1 ? `${row.lineCount} bookings · ${row.months.length} mo · to ${row.latestDate ?? '–'}` : row.latestDate ?? ''}
            </span>
            {!excluded && (
              <span className="hidden flex-none font-data text-[10px] sm:inline" style={{ color: row.movement > 0 ? 'var(--gold-400)' : row.movement < 0 ? 'var(--gold-600)' : 'var(--pearl-faint)' }}>
                {row.position != null ? <>#{row.position} · </> : null}
                {row.isNew ? 'new' : row.movement === 0 ? 'no move' : row.movement > 0 ? `+${row.movement} ▲` : `${Math.abs(row.movement)} ▼`}
              </span>
            )}
          </>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-3">
          {excluded ? (
            <button data-testid={`button-restore-row-${row.id}`} onClick={() => onReject(false)} disabled={busy} className="tb-btn tb-btn-ghost"><RotateCcw size={12} className="mr-1 inline" /> Restore</button>
          ) : (
            <button data-testid={`button-reject-row-${row.id}`} onClick={() => onReject(true)} disabled={busy} className="tb-btn tb-btn-ghost">Exclude</button>
          )}
        </span>
      </div>
      {(row.errors.length > 0 || row.warnings.length > 0) && (
        <div className="mt-2 space-y-1 pl-12">
          {row.errors.map((issue) => <p key={issue.code} className="text-[11px]" style={{ color: 'var(--gold-400)' }}><CircleAlert size={11} className="mr-1 inline" />{issue.message}</p>)}
          {row.warnings.map((issue) => <p key={issue.code} className="text-[11px]" style={{ color: 'var(--pearl-faint)' }}>{issue.message}</p>)}
        </div>
      )}
    </div>
  );
}

/** Format an ISO instant for a datetime-local input, shown in the browser's local timezone. */
function toDatetimeLocal(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Parse a datetime-local value (local time) back into the UTC ISO string the API expects. */
function fromDatetimeLocal(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toISOString();
}

function SettingsPanel() {
  const query = useGetAdminSettings({ query: { queryKey: getGetAdminSettingsQueryKey() } });
  const update = useUpdateAdminSettings();
  const client = useQueryClient();
  const defaults: Settings = { routeKm: 1600, packKm: 130, opensAt: '2025-01-01T00:00', closesAt: '2025-12-31T23:59', cadence: 'Refreshed monthly', updatedLabel: 'Standings update', contactEmail: 'goldenticket@travelblack.co.za', legendBody: 'Distance is calculated from confirmed booking value converted to kilometres.' };
  const [form, setForm] = useState<Settings>(query.data ?? defaults);
  const [saveError, setSaveError] = useState<string | null>(null);
  useEffect(() => { if (query.data) setForm(query.data); }, [query.data]);
  const save = (event: FormEvent) => {
    event.preventDefault();
    update.mutate({ data: form }, {
      onSuccess: (data) => { setForm(data); setSaveError(null); client.invalidateQueries({ queryKey: getGetAdminSettingsQueryKey() }); client.invalidateQueries({ queryKey: getGetStandingsQueryKey() }); },
      onError: (error) => setSaveError(errorMessage(error, 'Could not save these settings.')),
    });
  };
  const helper: Record<string, string> = {
    routeKm: 'Route length sets how spread out the field feels. Shorter bunches everyone together and keeps the back of the field feeling in the race. Longer stretches it and makes the leaders look untouchable.',
  };

  return (
    <form onSubmit={save} className="max-w-3xl border p-6 sm:p-8" style={{ borderColor: 'var(--hair)', background: 'var(--surface)' }}>
      <p className="eyebrow">Board configuration</p>
      <p className="mt-3 text-sm leading-relaxed" style={{ color: 'var(--pearl-dim)' }}>These settings shape the public board without exposing any commercial data.</p>
      {saveError && <Notice error>{saveError}</Notice>}
      <div className="mt-8 grid gap-5 sm:grid-cols-2">
        {([['routeKm', 'Route distance (km)'], ['cadence', 'Update cadence'], ['updatedLabel', 'Visible update label'], ['opensAt', 'Competition opens'], ['closesAt', 'Competition closes'], ['contactEmail', 'Contact email']] as const).map(([key, label]) => (
          <label className="block" key={key}>
            <span className="tb-cap">{label}</span>
            <input
              data-testid={`input-settings-${key}`}
              type={key.endsWith('At') ? 'datetime-local' : key.includes('Km') ? 'number' : 'text'}
              value={key.endsWith('At') ? toDatetimeLocal(String(form[key as keyof Settings] ?? '')) : String(form[key as keyof Settings] ?? '')}
              onChange={(event) => setForm({ ...form, [key]: key.includes('Km') ? Number(event.target.value) : key.endsWith('At') ? fromDatetimeLocal(event.target.value) : event.target.value })}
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
  const [prizes, setPrizes] = useState<Prize[] | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const current = prizes ?? query.data ?? [];
  const nextPrizeId = useRef(-1);
  const change = (id: number, key: keyof Prize, value: string) => setPrizes(current.map((prize) => prize.id === id ? { ...prize, [key]: key === 'sortOrder' ? Number(value) : value } : prize));
  const addPrize = () => {
    if (current.length >= 100) return;
    nextPrizeId.current -= 1;
    const sortOrder = current.reduce((max, prize) => Math.max(max, prize.sortOrder), -1) + 1;
    setPrizes([...current, { id: nextPrizeId.current, rankLabel: `${current.length + 1}`, tierLabel: 'New tier', title: 'New prize', detail: '', isDraft: true, sortOrder }]);
  };
  const removePrize = (id: number) => setPrizes(current.filter((prize) => prize.id !== id));
  const save = () => update.mutate({ data: { prizes: current.map(({ id: _id, ...prize }) => prize) } }, {
    onSuccess: (data) => { setPrizes(data); setSaveError(null); client.invalidateQueries({ queryKey: getGetAdminPrizesQueryKey() }); client.invalidateQueries({ queryKey: getGetPrizesQueryKey() }); },
    onError: (error) => setSaveError(errorMessage(error, 'Could not save the prizes.')),
  });

  return (
    <div className="max-w-4xl">
      <div className="mb-6 flex items-end justify-between">
        <div>
          <p className="eyebrow">Published reward list</p>
          <p className="mt-3 text-sm" style={{ color: 'var(--pearl-dim)' }}>Draft prizes remain private until marked ready.</p>
        </div>
        <div className="flex items-center gap-2">
          <button data-testid="button-add-prize" onClick={addPrize} disabled={current.length >= 100} className="tb-btn tb-btn-ghost"><Plus size={14} /> Add prize</button>
          <button data-testid="button-save-prizes" onClick={save} disabled={!current.length || update.isPending} className="tb-btn tb-btn-primary"><Save size={14} /> Save</button>
        </div>
      </div>
      {saveError && <Notice error>{saveError}</Notice>}
      <div className="space-y-3">
        {current.map((prize) => (
          <div key={prize.id} className="border p-5" style={{ borderColor: 'var(--hair)', background: 'var(--surface)' }}>
            <div className="mb-4 flex items-center justify-between">
              <span className="font-data text-xs" style={{ color: 'var(--gold-500)' }}>{prize.rankLabel}</span>
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 font-data text-[9px] uppercase tracking-[.1em]" style={{ color: 'var(--pearl-faint)' }}>
                  <input data-testid={`input-prize-draft-${prize.id}`} type="checkbox" checked={prize.isDraft} onChange={(event) => setPrizes(current.map((item) => item.id === prize.id ? { ...item, isDraft: event.target.checked } : item))} /> Draft
                </label>
                <button data-testid={`button-remove-prize-${prize.id}`} onClick={() => removePrize(prize.id)} aria-label="Remove prize" title="Remove prize" className="rounded-[2px] border border-transparent p-1.5 transition-colors hover:border-[var(--gold-600)] hover:bg-[rgba(201,153,34,0.10)] hover:text-[var(--gold-200)]" style={{ color: 'var(--pearl-faint)' }}><Trash2 size={14} /></button>
              </div>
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
  const [saveError, setSaveError] = useState<string | null>(null);
  const current = terms.length ? terms : query.data?.terms ?? [];
  const save = () => update.mutate({ data: { terms: current } }, {
    onSuccess: (data) => { setTerms(data.terms); setSaveError(null); client.invalidateQueries({ queryKey: getGetAdminTermsQueryKey() }); client.invalidateQueries({ queryKey: getGetTermsQueryKey() }); },
    onError: (error) => setSaveError(errorMessage(error, 'Could not save the terms.')),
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
      {saveError && <Notice error>{saveError}</Notice>}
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
  const [revertError, setRevertError] = useState<string | null>(null);
  return (
    <div className="max-w-4xl">
      <div className="mb-6">
        <p className="eyebrow">Publication history</p>
        <p className="mt-3 text-sm" style={{ color: 'var(--pearl-dim)' }}>Every publish creates a recoverable point in the race.</p>
      </div>
      {revertError && <Notice error>{revertError}</Notice>}
      <div className="border-y" style={{ borderColor: 'var(--hair-soft)' }}>
        {snapshots.map((snapshot) => (
          <div key={snapshot.id} className="flex flex-col gap-4 border-b py-5 sm:flex-row sm:items-center sm:justify-between" style={{ borderColor: 'var(--hair-soft)' }}>
            <div className="flex items-center gap-4">
              <span className="h-2 w-2 rounded-full" style={{ background: snapshot.isLive ? 'var(--gold-300)' : 'var(--pearl-faint)' }} />
              <div>
                <p className="font-display text-xl">{snapshot.label}</p>
                <p className="mt-1 font-data text-[10px]" style={{ color: 'var(--pearl-faint)' }}>
                  {new Date(snapshot.publishedAt).toLocaleString('en-ZA')} · {snapshot.entryCount} entries · by {snapshot.createdBy}
                  {snapshot.restoredFromSnapshotId != null ? ` ·  revert of ${snapshot.restoredFromSnapshotId}` : ''}
                </p>
              </div>
            </div>
            {snapshot.isLive
              ? <span className="eyebrow">Live now</span>
              : <button data-testid={`button-revert-snapshot-${snapshot.id}`} onClick={() => {
                const reason = window.prompt(`Why revert the public board to ${snapshot.label}? (required)`);
                if (reason == null) return;
                if (reason.trim().length < 12) { window.alert('Please provide a reason of at least 12 characters.'); return; }
                revert.mutate({ id: snapshot.id, data: { reason: reason.trim() } }, {
                  onSuccess: () => { setRevertError(null); client.invalidateQueries({ queryKey: getGetStandingsQueryKey() }); client.invalidateQueries({ queryKey: getGetAdminSnapshotsQueryKey() }); },
                  onError: (error) => setRevertError(errorMessage(error, 'Could not revert the public board.')),
                });
              }} className="tb-btn tb-btn-ghost self-start"><RotateCcw size={13} /> Revert</button>}
          </div>
        ))}
        {!snapshots.length && <div className="p-12 text-center text-sm" style={{ color: 'var(--pearl-faint)' }}>No snapshots have been published.</div>}
      </div>
    </div>
  );
}

function formatAuditValue(value: AuditEntry['before']): string {
  if (value == null) return '—';
  const entries = Object.entries(value);
  if (!entries.length) return '—';
  return entries.map(([key, item]) => `${key}: ${typeof item === 'object' && item !== null ? JSON.stringify(item) : String(item)}`).join(' · ');
}

function AuditPanel() {
  const query = useGetAdminAudit(undefined, { query: { queryKey: getGetAdminAuditQueryKey() } });
  const entries = query.data ?? [];
  return (
    <div className="max-w-4xl">
      <div className="mb-6">
        <p className="eyebrow">Change log</p>
        <p className="mt-3 text-sm" style={{ color: 'var(--pearl-dim)' }}>Every admin action is recorded, newest first. Reverts keep the reason you gave.</p>
      </div>
      <div className="border-y" style={{ borderColor: 'var(--hair-soft)' }}>
        {entries.map((entry) => (
          <div data-testid={`audit-entry-${entry.id}`} key={entry.id} className="border-b py-5" style={{ borderColor: 'var(--hair-soft)' }}>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                <span className="h-2 w-2 rounded-full" style={{ background: 'var(--gold-300)' }} />
                <div>
                  <p className="font-display text-xl">{entry.action}</p>
                  <p className="mt-1 font-data text-[10px]" style={{ color: 'var(--pearl-faint)' }}>
                    {new Date(entry.createdAt).toLocaleString('en-ZA')} · {entry.actor} · {entry.entityType}
                    {entry.entityId != null ? ` #${entry.entityId}` : ''}
                  </p>
                </div>
              </div>
              <span className="eyebrow eyebrow-quiet">{entry.entityType}</span>
            </div>
            {entry.reason && <p className="mt-3 pl-6 text-[13px]" style={{ color: 'var(--pearl-dim)' }}>“{entry.reason}”</p>}
            {(entry.before || entry.after) && (
              <div className="mt-3 grid gap-2 pl-6 sm:grid-cols-2">
                <p className="text-[11px]" style={{ color: 'var(--pearl-faint)' }}>Before: {formatAuditValue(entry.before)}</p>
                <p className="text-[11px]" style={{ color: 'var(--pearl-faint)' }}>After: {formatAuditValue(entry.after)}</p>
              </div>
            )}
          </div>
        ))}
        {!entries.length && <div className="p-12 text-center text-sm" style={{ color: 'var(--pearl-faint)' }}>No admin actions have been recorded yet.</div>}
      </div>
    </div>
  );
}

function AdminPage() {
  const [entryAuthenticated, setEntryAuthenticated] = useState(false);
  const session = useGetAdminSession({
    query: {
      queryKey: getGetAdminSessionQueryKey(),
      staleTime: 0,
      refetchOnMount: 'always',
      refetchOnWindowFocus: 'always',
      enabled: entryAuthenticated,
    },
  });
  const logout = useAdminLogout();
  const [section, setSection] = useState<AdminSection>('roster');
  const [, setLocation] = useLocation();
  const client = useQueryClient();

  const authenticated = session.data?.authenticated === true;
  const csrfToken = entryAuthenticated && authenticated && !session.isFetching && !session.isError ? session.data?.csrfToken ?? null : null;
  useEffect(() => {
    setCsrfTokenGetter(() => csrfToken);
    return () => setCsrfTokenGetter(null);
  }, [csrfToken]);
  useEffect(() => {
    if (session.isError || (session.isSuccess && !session.isFetching && !authenticated)) {
      setEntryAuthenticated(false);
    }
  }, [authenticated, session.isError, session.isFetching, session.isSuccess]);
  useEffect(() => {
    const resetEntry = () => setEntryAuthenticated(false);
    window.addEventListener('popstate', resetEntry);
    window.addEventListener('pageshow', resetEntry);
    return () => {
      window.removeEventListener('popstate', resetEntry);
      window.removeEventListener('pageshow', resetEntry);
    };
  }, []);
  const completeLogin = (nextSession: AdminSession) => {
    client.setQueryData(getGetAdminSessionQueryKey(), nextSession);
    setEntryAuthenticated(true);
    client.invalidateQueries({ queryKey: getGetAdminSessionQueryKey() });
  };
  if (!entryAuthenticated) return <AdminLogin onLoggedIn={completeLogin} />;
  // Only the first load blanks the desk. A background re-check, such as the one
  // refetchOnWindowFocus runs when the browser tab regains focus, must not
  // unmount the panels: doing so threw away an in-progress roster review. If the
  // re-check finds the session gone, the guard below ejects to the login screen.
  if (session.isPending) return <Shell><div className="min-h-[100dvh] p-8"><div className="h-5 w-36 animate-pulse" style={{ background: 'var(--surface-2)' }} /><div className="mt-16 h-10 w-72 animate-pulse" style={{ background: 'var(--surface-2)' }} /></div></Shell>;
  if (session.isError || !authenticated) return <AdminLogin onLoggedIn={completeLogin} />;
  const forceLoggedOut = () => {
    setCsrfTokenGetter(null);
    client.setQueryData(getGetAdminSessionQueryKey(), { authenticated: false });
    setLocation('/');
  };
  const logoutNow = () => logout.mutate(undefined, {
    onSuccess: forceLoggedOut,
    onError: (error) => {
      const status = (error as { status?: number } | null)?.status;
      if (status === 401) forceLoggedOut();
    },
  });
  return (
    <AdminLayout section={section} setSection={setSection} onLogout={logoutNow} logoutPending={logout.isPending}>
      {/*
        The roster desk stays mounted and is hidden with CSS when another
        section is active, so an upload that has been validated but not yet
        published survives moving between admin sections. The remaining panels
        are cheap to rebuild and mount on demand.
      */}
      <div style={{ display: section === 'roster' ? undefined : 'none' }}><RosterPanel /></div>
      {section === 'settings' && <SettingsPanel />}
      {section === 'prizes' && <PrizesPanel />}
      {section === 'terms' && <TermsPanel />}
      {section === 'snapshots' && <SnapshotsPanel />}
      {section === 'audit' && <AuditPanel />}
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
