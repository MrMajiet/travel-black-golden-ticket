import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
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
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronUp, CircleAlert, Eye, FileText, KeyRound, LockKeyhole, LogOut, Minus, RotateCcw, Save, Settings2, Trophy, Upload, UsersRound } from 'lucide-react';
import { ErrorBoundary } from '@/components/error-boundary';
import NotFound from '@/pages/not-found';
import { Link, Route, Switch, Router as WouterRouter, useLocation } from 'wouter';
import './index.css';

const queryClient = new QueryClient();

function Shell({ children }: { children: ReactNode }) {
  return <div className="grain min-h-[100dvh] bg-[#0c0b0b] text-[#f0eae5]">{children}</div>;
}

function Mark({ compact = false }: { compact?: boolean }) {
  return <div className="flex items-center gap-3" data-testid="brand-mark"><div className="h-8 w-8 border border-[#c9683a] grid place-items-center text-[#f3c79b] font-display text-lg">T</div><div className={compact ? 'hidden sm:block' : ''}><p className="font-data text-[9px] tracking-[.26em] text-[#f3c79b]">TRAVEL BLACK</p><p className="font-data text-[8px] tracking-[.16em] text-[#6c635b]">THE GOLDEN TICKET</p></div></div>;
}

function PublicNav() {
  return <header className="absolute top-0 left-0 right-0 z-20 border-b border-[#f3c79b]/10"><div className="mx-auto flex max-w-[1400px] items-center justify-between px-6 py-5 lg:px-12"><Mark /><nav className="hidden items-center gap-8 md:flex"><a data-testid="link-standings" href="#standings" className="focus-ring eyebrow text-[#a39a92] transition-colors hover:text-[#f3c79b]">Standings</a><a data-testid="link-prizes" href="#prizes" className="focus-ring eyebrow text-[#a39a92] transition-colors hover:text-[#f3c79b]">Prizes</a><a data-testid="link-terms" href="#terms" className="focus-ring eyebrow text-[#a39a92] transition-colors hover:text-[#f3c79b]">Terms</a></nav><Link data-testid="link-admin" href="/admin" className="focus-ring eyebrow text-[#a39a92] transition-colors hover:text-[#f3c79b]">Consultant portal <span className="ml-2 text-[#c9683a]">↗</span></Link></div></header>;
}

function Countdown({ opensAt, closesAt }: { opensAt: string; closesAt: string }) {
  const [remaining, setRemaining] = useState(() => Math.max(0, new Date(closesAt).getTime() - Date.now()));
  useEffect(() => {
    const tick = () => setRemaining(Math.max(0, new Date(closesAt).getTime() - Date.now()));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [closesAt]);
  const totalSeconds = Math.floor(remaining / 1000);
  const units = [
    { n: Math.floor(totalSeconds / 86400), l: 'Days' },
    { n: Math.floor(totalSeconds / 3600) % 24, l: 'Hours' },
    { n: Math.floor(totalSeconds / 60) % 60, l: 'Minutes' },
    { n: totalSeconds % 60, l: 'Seconds' },
  ];
  const formatDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const openingDate = formatDate.format(new Date(opensAt));
  const closingDate = formatDate.format(new Date(closesAt));
  return <div className="mt-12 border-y border-[#f3c79b]/15 py-5" aria-live="off"><span className="sr-only">Race opens on {openingDate}. Competition closes on {closingDate}.</span><div className="mb-3 flex flex-col items-start justify-between gap-2 sm:flex-row sm:items-center"><span className="eyebrow text-[#a39a92]">Race opens {openingDate}</span><span className="eyebrow text-[#c9683a]">Race closes {closingDate}</span></div><div className="grid grid-cols-4">{units.map((unit, index) => <div className="border-l border-[#f3c79b]/10 pl-3 first:border-0" key={unit.l}><p className="font-data text-xl tabular-nums text-[#f0eae5] sm:text-3xl">{String(unit.n).padStart(2, '0')}</p><p className="eyebrow mt-1 text-[#6c635b]">{unit.l}</p></div>)}</div></div>;
}

function Hero({ standings }: { standings: Standings }) {
  return <section className="relative isolate min-h-[720px] overflow-hidden border-b border-[#f3c79b]/10 bg-[radial-gradient(ellipse_at_76%_17%,#402e2840,transparent_38%),linear-gradient(115deg,#0c0b0b,#141110_64%,#1b1614)]"><div className="absolute -right-24 top-28 h-[540px] w-[540px] rounded-full border border-[#c9683a]/20 opacity-70 [transform:rotate(30deg)] before:absolute before:inset-10 before:rounded-full before:border before:border-[#f3c79b]/10 after:absolute after:inset-28 after:rounded-full after:border after:border-[#c9683a]/15" /><div className="relative mx-auto flex min-h-[720px] max-w-[1400px] flex-col justify-end px-6 pb-16 pt-36 lg:px-12 lg:pb-24"><div className="max-w-3xl reveal"><p className="eyebrow mb-6 text-[#e8a06a]">CONSULTANT COMPETITION</p><h1 className="font-display text-[clamp(4.4rem,10vw,9.4rem)] leading-[.83] tracking-[-.065em] text-[#f0eae5]">The<br /><em className="text-[#e8a06a]">Golden</em><br />Ticket</h1><div className="mt-10 max-w-lg border-l border-[#c9683a] pl-5"><p className="text-lg leading-relaxed text-[#a39a92]">A journey measured in kilometres, ambition and the places you take your clients next.</p></div></div><div className="mt-12 max-w-sm reveal reveal-delay-2"><Countdown opensAt={standings.opensAt} closesAt={standings.closesAt} /></div></div><span className="eyebrow absolute bottom-8 right-6 hidden text-[#6c635b] lg:block">Scroll to enter the race ↓</span></section>;
}

function Podium({ standings }: { standings: Standings }) {
  const leaders = standings.packs.flatMap((pack) => pack.entries).slice(0, 3);
  const podium = [leaders[1], leaders[0], leaders[2]];
  return <section className="mx-auto max-w-[1400px] px-6 py-20 lg:px-12 lg:py-28"><div className="mb-14 flex items-end justify-between"><div><p className="eyebrow text-[#e8a06a]">At the front</p><h2 className="font-display mt-3 text-5xl tracking-[-.04em] sm:text-6xl">The podium</h2></div><span className="font-data text-xs text-[#6c635b]">01 / 03</span></div><div className="grid grid-cols-3 items-end gap-2 sm:gap-5 lg:gap-8">{podium.map((entry, index) => entry ? <div className={`group relative ${index === 1 ? 'mb-0' : 'mb-[-1.2rem] sm:mb-[-2.3rem]'}`} key={entry.position}><div className={`relative border p-3 sm:p-6 ${index === 1 ? 'border-[#e8a06a]/60 bg-[#402e28]/30' : 'border-[#f3c79b]/15 bg-[#141110]'}`}><div className="mb-14 flex items-start justify-between sm:mb-20"><span className="font-data text-xs text-[#c9683a]">0{entry.position}</span><Trophy size={index === 1 ? 18 : 14} strokeWidth={1} className={index === 1 ? 'text-[#f3c79b]' : 'text-[#6c635b]'} /></div><p className="font-display text-lg leading-tight sm:text-3xl">{entry.consultant}</p><p className="mt-2 truncate font-data text-[8px] uppercase tracking-[.12em] text-[#a39a92] sm:text-[10px]">{entry.company}</p><div className="mt-8 flex items-end justify-between border-t border-[#f3c79b]/10 pt-3"><span className="eyebrow text-[#6c635b]">{index === 1 ? 'Leader' : index === 0 ? 'Second' : 'Third'}</span><span className="font-data text-xs text-[#e8a06a]">{entry.position === 1 ? '-' : `${entry.gapKm?.toFixed(1)} km`}</span></div></div><div className={`h-1 ${index === 1 ? 'bg-[#e8a06a]' : 'bg-[#c9683a]/50'}`} /></div> : <div key={index} className="h-40 border border-[#f3c79b]/10" />)}</div></section>;
}

function StatStrip({ standings }: { standings: Standings }) {
  return <section className="border-y border-[#f3c79b]/10 bg-[#141110]"><div className="mx-auto grid max-w-[1400px] grid-cols-1 sm:grid-cols-3">{[['CONSULTANTS IN PLAY', `${standings.consultantCount}`, `Across ${standings.agencyCount} partner agencies`], ['TIGHTEST FIGHT', standings.tightestFight ? `${standings.tightestFight.km} km` : 'Level', standings.tightestFight ? `${standings.tightestFight.a} / ${standings.tightestFight.b}` : 'No active fight'], ['BIGGEST CLIMBER', standings.biggestClimber ? `Up ${standings.biggestClimber.places} place${standings.biggestClimber.places === 1 ? '' : 's'}` : 'No movement', standings.biggestClimber?.name ?? 'No movement yet']].map(([label, value, sub]) => <div className="border-b border-[#f3c79b]/10 px-6 py-8 last:border-b-0 sm:border-b-0 sm:border-r sm:px-12 sm:py-10 sm:last:border-r-0" key={label}><p className="eyebrow text-[#6c635b]">{label}</p><p className="mt-4 font-display text-3xl text-[#e8a06a] sm:text-4xl">{value}</p><p className="mt-2 truncate text-xs text-[#a39a92]">{sub}</p></div>)}</div></section>;
}

function Legend({ body }: { body: string }) {
  return <section aria-label="How to read the board" className="border-b border-[#f3c79b]/10 bg-[#0c0b0b]"><div className="mx-auto grid max-w-[1400px] gap-5 px-6 py-10 sm:grid-cols-[auto_1fr] sm:items-start sm:gap-12 lg:px-12 lg:py-14"><p className="eyebrow shrink-0 pt-1 text-[#e8a06a]">How to read this board</p><p className="whitespace-pre-line max-w-3xl text-sm leading-relaxed text-[#a39a92]">{body}</p></div></section>;
}

function Movement({ value }: { value: number }) {
  if (value > 0) return <span className="inline-flex items-center gap-1 font-data text-[10px] text-[#e8a06a]"><ArrowUp size={12} />{value}</span>;
  if (value < 0) return <span className="inline-flex items-center gap-1 font-data text-[10px] text-[#a39a92]"><ArrowDown size={12} />{Math.abs(value)}</span>;
  return <span className="inline-flex items-center gap-1 font-data text-[10px] text-[#6c635b]"><Minus size={12} />-</span>;
}

function History({ points }: { points: number[] }) {
  const d = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${index * 25} ${50 - point / 2}`).join(' ');
  return <svg aria-label="Five week position trend" className="h-12 w-28 overflow-visible" viewBox="0 0 100 50"><path d={d} fill="none" stroke="#c9683a" strokeWidth="1.5" vectorEffect="non-scaling-stroke" /></svg>;
}

function StandingsRow({ entry, open, highlight, onToggle }: { entry: Pack['entries'][number]; open: boolean; highlight: boolean; onToggle: () => void }) {
  return <div className={`border-b border-[#f3c79b]/10 ${highlight ? 'bg-[#402e28]/35' : ''}`} data-testid={`row-standing-${entry.position}`}><button type="button" data-testid={`button-expand-${entry.position}`} onClick={onToggle} aria-expanded={open} className="focus-ring grid w-full grid-cols-[34px_1fr_70px_24px] items-center gap-3 px-4 py-5 text-left transition-colors hover:bg-[#1b1614] sm:grid-cols-[52px_1.4fr_1fr_110px_80px_24px] sm:px-6"><span className="font-data text-xs text-[#e8a06a]">{String(entry.position).padStart(2, '0')}</span><span><span data-standing-name={entry.consultant.toLowerCase()} className="block font-display text-xl">{entry.consultant}</span><span className="mt-1 block truncate font-data text-[9px] uppercase tracking-[.12em] text-[#6c635b]">{entry.company}</span></span><span className="hidden font-data text-xs text-[#a39a92] sm:block">{entry.position === 1 ? 'Out front' : entry.gapKm === 0 ? 'Level' : `+${entry.gapKm} km`}</span><span className="hidden justify-self-start sm:block"><Movement value={entry.movement} /></span><span className="hidden justify-self-end sm:block"><History points={entry.history} /></span>{open ? <ChevronUp size={15} className="text-[#e8a06a]" /> : <ChevronDown size={15} className="text-[#6c635b]" />}</button>{open && <div className="grid grid-cols-2 gap-4 bg-[#141110] px-4 pb-5 pt-1 sm:grid-cols-4 sm:px-20"><div><p className="eyebrow text-[#6c635b]">Movement</p><p className="mt-2"><Movement value={entry.movement} /></p></div><div><p className="eyebrow text-[#6c635b]">Distance to leader</p><p className="mt-2 font-data text-xs text-[#f0eae5]">{entry.backKm} km</p></div><div><p className="eyebrow text-[#6c635b]">Current run</p><p className="mt-2 font-data text-xs text-[#f0eae5]">{entry.xPct.toFixed(0)}% complete</p></div><div><p className="eyebrow text-[#6c635b]">Five week line</p><div className="mt-[-8px]"><History points={entry.history} /></div></div></div>}</div>;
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
  return <section id="standings" className="mx-auto max-w-[1400px] scroll-mt-12 px-6 py-20 lg:px-12 lg:py-28"><div className="mb-12 flex flex-col justify-between gap-5 sm:flex-row sm:items-end"><div><p className="eyebrow text-[#e8a06a]">LIVE STANDINGS</p><h2 className="font-display mt-3 text-5xl tracking-[-.04em] sm:text-6xl">The Field</h2></div><div className="text-left sm:text-right"><p className="font-data text-[10px] uppercase tracking-[.12em] text-[#a39a92]">{standings.updatedLabel}</p><p className="mt-2 text-xs text-[#6c635b]">{standings.cadence}</p></div></div><div className="mb-8 max-w-md"><label className="eyebrow text-[#6c635b]" htmlFor="find-consultant">Find your name</label><input id="find-consultant" data-testid="input-find-name" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find your name" className="focus-ring mt-2 w-full border border-[#f3c79b]/15 bg-[#141110] px-4 py-3 text-sm text-[#f0eae5] outline-none placeholder:text-[#6c635b]" /><p className="mt-3 text-xs text-[#6c635b]">{helper}</p></div><div className="overflow-hidden border border-[#f3c79b]/15"><div className="hidden grid-cols-[52px_1.4fr_1fr_110px_80px_24px] gap-3 border-b border-[#f3c79b]/15 bg-[#141110] px-6 py-3 sm:grid"><span className="eyebrow text-[#6c635b]">CONSULTANT</span><span /><span className="eyebrow text-[#6c635b]">BEHIND</span><span className="eyebrow text-[#6c635b]">Movement</span><span className="eyebrow text-right text-[#6c635b]">Position, last 5 updates</span><span /></div>{standings.packs.map((pack) => <div key={pack.name}><div className="flex items-center justify-between bg-[#1b1614] px-4 py-3 sm:px-6"><span className="eyebrow text-[#e8a06a]">{pack.name}</span><span className="font-data text-[10px] text-[#6c635b]">{pack.count} consultants</span></div>{pack.entries.map((entry) => <StandingsRow entry={entry} key={entry.position} highlight={matches.some((match) => match.position === entry.position)} open={open === entry.position} onToggle={() => setOpen(open === entry.position ? null : entry.position)} />)}</div>)}</div><div className="mt-5 flex items-center gap-2 text-xs text-[#6c635b]"><ChevronDown size={14} />Select a row to see its race detail</div></section>;
}

function Prizes({ prizes }: { prizes: Prize[] }) {
  return <section id="prizes" className="border-y border-[#f3c79b]/10 bg-[#141110]"><div className="mx-auto max-w-[1400px] px-6 py-20 lg:px-12 lg:py-28"><div className="grid gap-14 lg:grid-cols-[.7fr_1.3fr]"><div><p className="eyebrow text-[#e8a06a]">WHAT IS WAITING AT THE END</p><h2 className="font-display mt-3 text-5xl tracking-[-.04em] sm:text-6xl">Three prizes</h2><p className="mt-8 max-w-sm text-sm leading-relaxed text-[#a39a92]">The Golden Ticket is a recognition of the people who make extraordinary travel possible. Every kilometre is a client carried further.</p></div><div className="divide-y divide-[#f3c79b]/10 border-y border-[#f3c79b]/10">{prizes.filter((prize) => !prize.isDraft).sort((a, b) => a.sortOrder - b.sortOrder).map((prize) => <div className="grid grid-cols-[60px_1fr] items-start gap-5 py-7 sm:grid-cols-[90px_1fr]" key={prize.id}><span className="font-data text-xs text-[#c9683a]">{prize.rankLabel}</span><div><p className="eyebrow text-[#6c635b]">{prize.tierLabel}</p><h3 className="font-display mt-2 text-2xl">{prize.title}</h3><p className="mt-2 max-w-md text-sm text-[#a39a92]">{prize.detail}</p></div></div>)}</div></div></div></section>;
}

function Terms({ terms }: { terms: string[] }) {
  return <section id="terms" className="mx-auto max-w-[1400px] scroll-mt-12 px-6 py-20 lg:px-12 lg:py-28"><div className="grid gap-12 lg:grid-cols-[.55fr_1fr]"><div><p className="eyebrow text-[#e8a06a]">THE FINE PRINT</p><h2 className="font-display mt-3 text-5xl tracking-[-.04em]">Terms</h2></div><ol className="space-y-5">{terms.map((term, index) => <li className="flex gap-5 border-b border-[#f3c79b]/10 pb-5 text-sm leading-relaxed text-[#a39a92]" key={`${term}-${index}`}><span className="font-data text-xs text-[#c9683a]">{String(index + 1).padStart(2, '0')}</span><span>{term}</span></li>)}</ol></div></section>;
}

function Footer({ contactEmail }: { contactEmail: string }) {
  return <footer className="border-t border-[#f3c79b]/10 bg-[#070605]"><div className="mx-auto flex max-w-[1400px] flex-col justify-between gap-10 px-6 py-12 sm:flex-row sm:items-end lg:px-12"><div><Mark /><p className="mt-6 max-w-xs text-xs leading-relaxed text-[#6c635b]">Travel Black creates considered journeys for clients who expect the rare and remarkable.</p></div><div className="text-left sm:text-right"><p className="eyebrow text-[#a39a92]">Questions about the race?</p><a data-testid="link-contact" className="focus-ring mt-3 inline-block font-data text-xs text-[#e8a06a] hover:text-[#f3c79b]" href={`mailto:${contactEmail}`}>{contactEmail}</a><p className="mt-8 font-data text-[9px] text-[#6c635b]">© {new Date().getFullYear()} TRAVEL BLACK · SOUTH AFRICA</p></div></div></footer>;
}

function PublicLoading() {
  return <Shell><div className="min-h-[100dvh] p-6 lg:p-12"><div className="h-8 w-40 animate-pulse bg-[#1b1614]" /><div className="mt-44 max-w-2xl space-y-5"><div className="h-3 w-44 animate-pulse bg-[#402e28]" /><div className="h-24 w-full animate-pulse bg-[#1b1614]" /><div className="h-24 w-3/4 animate-pulse bg-[#1b1614]" /></div><p data-testid="status-public-loading" className="mt-16 font-data text-[10px] uppercase tracking-[.14em] text-[#6c635b]">Opening the live board</p></div></Shell>;
}

function PublicError({ retry }: { retry: () => void }) {
  return <Shell><div className="flex min-h-[100dvh] items-center justify-center px-6"><div className="max-w-md border border-[#7f3b1c] bg-[#141110] p-8 text-center sm:p-12"><CircleAlert size={24} className="mx-auto text-[#e8a06a]" /><p data-testid="status-public-error" className="eyebrow mt-6 text-[#e8a06a]">The board is momentarily paused</p><h1 className="font-display mt-4 text-4xl">Please return in a moment.</h1><p className="mt-4 text-sm leading-relaxed text-[#a39a92]">We could not load the latest standings. Your place in the race is safe.</p><button data-testid="button-retry-public" onClick={retry} className="focus-ring mt-7 border border-[#c9683a] px-5 py-3 font-data text-[10px] uppercase tracking-[.15em] text-[#f3c79b] hover:bg-[#402e28]">Try again</button></div></div></Shell>;
}

function PublicEmpty({ standings }: { standings: Standings }) {
  return <Shell><PublicNav /><main><Hero standings={standings} /><section className="mx-auto max-w-[1400px] px-6 py-20 lg:px-12 lg:py-28"><div className="mx-auto max-w-2xl border border-[#f3c79b]/15 bg-[#141110] p-10 text-center sm:p-14"><p data-testid="status-public-empty" className="eyebrow text-[#e8a06a]">The board has not been published yet</p><h2 className="font-display mt-4 text-4xl sm:text-5xl">Standings are not live right now.</h2><p className="mt-5 text-sm leading-relaxed text-[#a39a92]">The first leaderboard will appear here as soon as the roster is published. Your place in the race is safe.</p></div></section></main><Footer contactEmail={standings.contactEmail} /></Shell>;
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
  return <Shell><PublicNav /><main><Hero standings={standings} /><Podium standings={standings} /><StatStrip standings={standings} /><Legend body={standings.legendBody} /><StandingsTable standings={standings} /><Prizes prizes={prizes} /><Terms terms={terms} /></main><Footer contactEmail={standings.contactEmail} /></Shell>;
}

type AdminSection = 'roster' | 'settings' | 'prizes' | 'terms' | 'snapshots';

function AdminLogin({ onLoggedIn }: { onLoggedIn: () => void }) {
  const login = useAdminLogin();
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const submit = (event: FormEvent) => { event.preventDefault(); setMessage(''); login.mutate({ data: { password } }, { onSuccess: onLoggedIn, onError: () => setMessage('That password was not accepted.') }); };
  return <Shell><div className="flex min-h-[100dvh] items-center justify-center px-6"><div className="w-full max-w-md border border-[#f3c79b]/15 bg-[#141110] p-7 sm:p-12"><Mark /><div className="my-14"><p className="eyebrow text-[#e8a06a]">Private access</p><h1 className="font-display mt-4 text-5xl tracking-[-.04em]">The keeper's desk.</h1><p className="mt-5 text-sm leading-relaxed text-[#a39a92]">Manage the live race, publish a new snapshot and keep the details in order.</p></div><form onSubmit={submit} className="space-y-4"><label className="block"><span className="eyebrow text-[#6c635b]">Access key</span><div className="relative mt-2"><KeyRound size={16} className="absolute left-3 top-3 text-[#6c635b]" /><input autoComplete="current-password" data-testid="input-admin-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} className="focus-ring w-full border border-[#f3c79b]/15 bg-[#0c0b0b] px-10 py-3 text-sm text-[#f0eae5] outline-none placeholder:text-[#6c635b]" placeholder="Enter the admin password" required /></div></label>{message && <p data-testid="status-login-error" className="flex items-center gap-2 text-xs text-[#e8a06a]"><CircleAlert size={14} />{message}</p>}<button data-testid="button-admin-login" disabled={login.isPending} className="focus-ring mt-4 flex w-full items-center justify-center gap-2 bg-[#e8a06a] py-3 font-data text-[10px] uppercase tracking-[.16em] text-[#0c0b0b] transition-colors hover:bg-[#f3c79b] disabled:opacity-50">{login.isPending ? 'Checking access' : 'Enter the desk'} <LockKeyhole size={14} /></button></form><Link data-testid="link-back-public" href="/" className="focus-ring mt-8 inline-block font-data text-[10px] uppercase tracking-[.14em] text-[#6c635b] hover:text-[#f3c79b]">← Return to public board</Link></div></div></Shell>;
}

function AdminLayout({ section, setSection, children, onLogout }: { section: AdminSection; setSection: (section: AdminSection) => void; children: ReactNode; onLogout: () => void }) {
  const items: { id: AdminSection; label: string; icon: typeof UsersRound }[] = [{ id: 'roster', label: 'Roster & publish', icon: UsersRound }, { id: 'settings', label: 'Competition settings', icon: Settings2 }, { id: 'prizes', label: 'Prizes', icon: Trophy }, { id: 'terms', label: 'Terms', icon: FileText }, { id: 'snapshots', label: 'Snapshot history', icon: RotateCcw }];
  return <Shell><div className="min-h-[100dvh] lg:grid lg:grid-cols-[250px_1fr]"><aside className="border-b border-[#f3c79b]/10 bg-[#0c0b0b] p-6 lg:border-b-0 lg:border-r lg:p-8"><div className="flex items-center justify-between lg:block"><Mark compact /><button data-testid="button-admin-logout-mobile" onClick={onLogout} className="focus-ring p-2 text-[#6c635b] hover:text-[#e8a06a] lg:hidden"><LogOut size={16} /></button></div><div className="mt-12 hidden lg:block"><p className="eyebrow text-[#6c635b]">Control room</p><nav className="mt-5 space-y-1">{items.map(({ id, label, icon: Icon }) => <button data-testid={`button-admin-section-${id}`} key={id} onClick={() => setSection(id)} className={`focus-ring flex w-full items-center gap-3 border-l px-3 py-3 text-left text-sm transition-colors ${section === id ? 'border-[#e8a06a] bg-[#1b1614] text-[#f0eae5]' : 'border-transparent text-[#6c635b] hover:text-[#f0eae5]'}`}><Icon size={15} strokeWidth={1.5} />{label}</button>)}</nav></div><button data-testid="button-admin-logout" onClick={onLogout} className="focus-ring mt-16 hidden items-center gap-2 font-data text-[10px] uppercase tracking-[.15em] text-[#6c635b] hover:text-[#e8a06a] lg:flex"><LogOut size={14} /> Sign out</button></aside><main className="min-w-0"><div className="border-b border-[#f3c79b]/10 px-6 py-6 lg:px-12"><div className="flex items-start justify-between"><div><p className="eyebrow text-[#e8a06a]">Travel Black · admin</p><h1 className="font-display mt-2 text-4xl tracking-[-.04em]">{items.find((item) => item.id === section)?.label}</h1></div><div className="hidden items-center gap-2 text-xs text-[#6c635b] sm:flex"><span className="h-2 w-2 rounded-full bg-[#e8a06a]" />Private session active</div></div><div className="mt-6 flex gap-1 overflow-x-auto lg:hidden">{items.map(({ id, label }) => <button data-testid={`button-mobile-section-${id}`} key={id} onClick={() => setSection(id)} className={`focus-ring whitespace-nowrap border-b-2 px-3 py-2 font-data text-[9px] uppercase tracking-[.1em] ${section === id ? 'border-[#e8a06a] text-[#f3c79b]' : 'border-transparent text-[#6c635b]'}`}>{label}</button>)}</div></div><div className="p-6 lg:p-12">{children}</div></main></div></Shell>;
}

function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <div className={`mb-6 flex items-center gap-3 border px-4 py-3 text-xs ${error ? 'border-[#7f3b1c] text-[#e8a06a]' : 'border-[#7f3b1c]/50 text-[#a39a92]'}`}><span className="h-1.5 w-1.5 bg-[#e8a06a]" />{children}</div>;
}

function RosterPanel() {
  const preview = usePreviewStandings();
  const publish = usePublishStandings();
  const queryClient = useQueryClient();
  const [label, setLabel] = useState('');
  const [raw, setRaw] = useState('');
  const [confirmDropped, setConfirmDropped] = useState(false);
  const loadFile = (file: File | undefined) => {
    if (!file) return;
    void file.text().then(setRaw);
  };
  const parse = () => raw.trim().split('\n').slice(1).filter((line) => line.trim().length > 0).map((line) => { const [consultant, company, value] = line.split(',').map((part) => part.trim()); return { consultant, company, value: Number(value.replace(/[^0-9.]/g, '')) }; }).filter((row) => row.consultant.length > 0 && row.company.length > 0 && Number.isFinite(row.value));
  const rows = parse();
  const hasRoster = rows.length > 0;
  const runPreview = () => preview.mutate({ data: { label, entries: rows } });
  const runPublish = () => publish.mutate({ data: { label, entries: rows, confirmDropped } }, { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getGetStandingsQueryKey() }); queryClient.invalidateQueries({ queryKey: getGetAdminSnapshotsQueryKey() }); } });
  return <div className="max-w-5xl"><Notice>Booking values are restricted to this private preview and are never sent to the public board.</Notice><div className="grid gap-8 xl:grid-cols-[1fr_1fr]"><section className="border border-[#f3c79b]/15 bg-[#141110] p-6"><div className="flex items-center justify-between"><div><p className="eyebrow text-[#e8a06a]">1 / Prepare</p><h2 className="font-display mt-2 text-2xl">Upload roster</h2></div><Upload size={18} className="text-[#c9683a]" /></div><label className="mt-8 block"><span className="eyebrow text-[#6c635b]">Snapshot label</span><input data-testid="input-snapshot-label" value={label} onChange={(event) => setLabel(event.target.value)} placeholder="e.g. April 2026 standings" className="focus-ring mt-2 w-full border border-[#f3c79b]/15 bg-[#0c0b0b] px-3 py-3 text-sm outline-none" /></label><label className="mt-5 flex cursor-pointer items-center gap-3 border border-dashed border-[#c9683a]/50 bg-[#0c0b0b] px-4 py-4 text-xs text-[#f3c79b] hover:bg-[#1b1614]"><Upload size={15} /><span>Choose a CSV file</span><input data-testid="input-roster-file" type="file" accept=".csv,text/csv" className="sr-only" onChange={(event) => loadFile(event.target.files?.[0])} /></label><label className="mt-5 block"><span className="eyebrow text-[#6c635b]">CSV roster</span><textarea data-testid="input-roster-csv" value={raw} onChange={(event) => setRaw(event.target.value)} rows={9} placeholder={'Consultant, Company, Booking value\nPaste the monthly roster here, one consultant per line. The first line is the header.'} className="focus-ring mt-2 w-full resize-y border border-[#f3c79b]/15 bg-[#0c0b0b] px-3 py-3 font-data text-xs leading-relaxed outline-none" /></label><button data-testid="button-preview-roster" onClick={runPreview} disabled={preview.isPending || !hasRoster} className="focus-ring mt-5 flex items-center gap-2 border border-[#c9683a] px-4 py-3 font-data text-[10px] uppercase tracking-[.14em] text-[#f3c79b] hover:bg-[#402e28] disabled:opacity-50"><Eye size={14} /> {preview.isPending ? 'Building preview' : 'Preview changes'}</button></section><section className="border border-[#f3c79b]/15 bg-[#141110] p-6"><div><p className="eyebrow text-[#e8a06a]">2 / Review</p><h2 className="font-display mt-2 text-2xl">Before it goes live</h2></div>{preview.data ? <><div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">{[['Entries', preview.data.summary.consultantCount], ['New', preview.data.summary.newCount], ['Changed', preview.data.summary.changedCount], ['Dropped', preview.data.summary.droppedCount]].map(([name, value]) => <div className="border border-[#f3c79b]/10 bg-[#0c0b0b] p-3" key={name as string}><p className="eyebrow text-[#6c635b]">{name}</p><p className="mt-2 font-display text-2xl text-[#e8a06a]">{value}</p></div>)}</div><div className="mt-6 max-h-64 overflow-auto border-y border-[#f3c79b]/10">{preview.data.entries.map((entry) => <div className="flex items-center justify-between border-b border-[#f3c79b]/10 py-3 text-xs" key={`${entry.position}-${entry.consultant}`}><span><b className="mr-3 font-data text-[#c9683a]">{String(entry.position).padStart(2, '0')}</b>{entry.consultant}<span className="ml-2 text-[#6c635b]">{entry.company}</span></span><span className="font-data text-[#a39a92]">R {entry.value.toLocaleString('en-ZA')}</span></div>)}</div>{preview.data.dropped.length > 0 && <label className="mt-5 flex gap-2 text-xs text-[#e8a06a]"><input data-testid="input-confirm-dropped" type="checkbox" checked={confirmDropped} onChange={(event) => setConfirmDropped(event.target.checked)} /> I confirm the dropped consultants are intentional</label>}<button data-testid="button-publish-roster" onClick={runPublish} disabled={publish.isPending || !hasRoster || !label.trim() || (preview.data.dropped.length > 0 && !confirmDropped)} className="focus-ring mt-6 flex w-full items-center justify-center gap-2 bg-[#e8a06a] py-3 font-data text-[10px] uppercase tracking-[.15em] text-[#0c0b0b] hover:bg-[#f3c79b] disabled:opacity-40"><Check size={14} /> {publish.isPending ? 'Publishing snapshot' : 'Publish to the board'}</button></> : <div className="mt-8 border border-dashed border-[#f3c79b]/15 p-10 text-center"><UsersRound size={20} className="mx-auto text-[#6c635b]" /><p className="mt-4 text-sm text-[#a39a92]">Preview a roster to see the proposed board here.</p></div>}</section></div></div>;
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
  const save = (event: FormEvent) => { event.preventDefault(); if (!form) return; update.mutate({ data: form }, { onSuccess: (data) => { setForm({ ...data, opensAt: toDateTimeLocal(data.opensAt), closesAt: toDateTimeLocal(data.closesAt) }); queryClient.invalidateQueries({ queryKey: getGetAdminSettingsQueryKey() }); queryClient.invalidateQueries({ queryKey: getGetStandingsQueryKey() }); } }); };
  if (query.isError) return <div className="max-w-3xl border border-[#7f3b1c] bg-[#141110] p-8 text-sm text-[#e8a06a]">Could not load the competition settings. Return to the board and try again.</div>;
  if (!form) return <div className="max-w-3xl border border-[#f3c79b]/15 bg-[#141110] p-6 sm:p-8"><div className="h-4 w-44 animate-pulse bg-[#1b1614]" /><div className="mt-8 grid gap-5 sm:grid-cols-2">{[0, 1, 2, 3, 4, 5, 6].map((n) => <div className="h-14 animate-pulse bg-[#0c0b0b]" key={n} />)}</div><div className="mt-5 h-24 animate-pulse bg-[#0c0b0b]" /></div>;
  return <form onSubmit={save} className="max-w-3xl border border-[#f3c79b]/15 bg-[#141110] p-6 sm:p-8"><p className="eyebrow text-[#e8a06a]">Board configuration</p><p className="mt-3 text-sm leading-relaxed text-[#a39a92]">These settings shape the public board without exposing any commercial data.</p><div className="mt-8 grid gap-5 sm:grid-cols-2">{[['routeKm', 'Route distance (km)'], ['packKm', 'Pack distance (km)'], ['cadence', 'Update cadence'], ['updatedLabel', 'Visible update label'], ['opensAt', 'Competition opens'], ['closesAt', 'Competition closes'], ['contactEmail', 'Contact email']].map(([key, label]) => <label className="block" key={key}><span className="eyebrow text-[#6c635b]">{label}</span><input data-testid={`input-settings-${key}`} type={key.endsWith('At') ? 'datetime-local' : key.includes('Km') ? 'number' : 'text'} value={String(form[key as keyof Settings])} onChange={(event) => setForm({ ...form, [key]: key.includes('Km') ? Number(event.target.value) : event.target.value })} className="focus-ring mt-2 w-full border border-[#f3c79b]/15 bg-[#0c0b0b] px-3 py-3 text-sm outline-none" /></label>)}</div><label className="mt-5 block"><span className="eyebrow text-[#6c635b]">Legend copy</span><textarea data-testid="input-settings-legendBody" rows={4} value={form.legendBody} onChange={(event) => setForm({ ...form, legendBody: event.target.value })} className="focus-ring mt-2 w-full border border-[#f3c79b]/15 bg-[#0c0b0b] px-3 py-3 text-sm leading-relaxed outline-none" /></label><button data-testid="button-save-settings" className="focus-ring mt-6 flex items-center gap-2 bg-[#e8a06a] px-5 py-3 font-data text-[10px] uppercase tracking-[.15em] text-[#0c0b0b] hover:bg-[#f3c79b] disabled:opacity-50" disabled={update.isPending}><Save size={14} />{update.isPending ? 'Saving' : 'Save settings'}</button></form>;
}

function PrizesPanel() {
  const query = useGetAdminPrizes({ query: { queryKey: getGetAdminPrizesQueryKey() } });
  const update = useUpdateAdminPrizes();
  const queryClient = useQueryClient();
  const [prizes, setPrizes] = useState<Prize[]>([]);
  const current = prizes.length ? prizes : query.data ?? [];
  const change = (id: number, key: keyof Prize, value: string) => setPrizes(current.map((prize) => prize.id === id ? { ...prize, [key]: key === 'sortOrder' ? Number(value) : value } : prize));
  const save = () => update.mutate({ data: { prizes: current.map(({ id: _id, ...prize }) => prize) } }, { onSuccess: (data) => { setPrizes(data); queryClient.invalidateQueries({ queryKey: getGetAdminPrizesQueryKey() }); queryClient.invalidateQueries({ queryKey: getGetPrizesQueryKey() }); } });
  return <div className="max-w-4xl"><div className="mb-6 flex items-end justify-between"><div><p className="eyebrow text-[#e8a06a]">Published reward list</p><p className="mt-3 text-sm text-[#a39a92]">Draft prizes remain private until marked ready.</p></div><button data-testid="button-save-prizes" onClick={save} disabled={!current.length || update.isPending} className="focus-ring flex items-center gap-2 bg-[#e8a06a] px-4 py-3 font-data text-[10px] uppercase tracking-[.15em] text-[#0c0b0b] disabled:opacity-40"><Save size={14} /> Save</button></div><div className="space-y-3">{current.map((prize) => <div className="border border-[#f3c79b]/15 bg-[#141110] p-5" key={prize.id}><div className="mb-4 flex items-center justify-between"><span className="font-data text-xs text-[#c9683a]">{prize.rankLabel}</span><label className="flex items-center gap-2 font-data text-[9px] uppercase tracking-[.1em] text-[#6c635b]"><input data-testid={`input-prize-draft-${prize.id}`} type="checkbox" checked={prize.isDraft} onChange={(event) => setPrizes(current.map((item) => item.id === prize.id ? { ...item, isDraft: event.target.checked } : item))} /> Draft</label></div><div className="grid gap-4 sm:grid-cols-2"><label><span className="eyebrow text-[#6c635b]">Title</span><input data-testid={`input-prize-title-${prize.id}`} value={prize.title} onChange={(event) => change(prize.id, 'title', event.target.value)} className="focus-ring mt-2 w-full border border-[#f3c79b]/15 bg-[#0c0b0b] px-3 py-2 text-sm outline-none" /></label><label><span className="eyebrow text-[#6c635b]">Tier</span><input data-testid={`input-prize-tier-${prize.id}`} value={prize.tierLabel} onChange={(event) => change(prize.id, 'tierLabel', event.target.value)} className="focus-ring mt-2 w-full border border-[#f3c79b]/15 bg-[#0c0b0b] px-3 py-2 text-sm outline-none" /></label></div><label className="mt-4 block"><span className="eyebrow text-[#6c635b]">Detail</span><textarea data-testid={`input-prize-detail-${prize.id}`} rows={2} value={prize.detail} onChange={(event) => change(prize.id, 'detail', event.target.value)} className="focus-ring mt-2 w-full border border-[#f3c79b]/15 bg-[#0c0b0b] px-3 py-2 text-sm outline-none" /></label></div>)}{!current.length && <div className="border border-dashed border-[#f3c79b]/15 p-12 text-center text-sm text-[#6c635b]">No prizes have been configured yet.</div>}</div></div>;
}

function TermsPanel() {
  const query = useGetAdminTerms({ query: { queryKey: getGetAdminTermsQueryKey() } });
  const update = useUpdateAdminTerms();
  const queryClient = useQueryClient();
  const [terms, setTerms] = useState<string[]>([]);
  const current = terms.length ? terms : query.data?.terms ?? [];
  const save = () => update.mutate({ data: { terms: current } }, { onSuccess: (data) => { setTerms(data.terms); queryClient.invalidateQueries({ queryKey: getGetAdminTermsQueryKey() }); queryClient.invalidateQueries({ queryKey: getGetTermsQueryKey() }); } });
  return <div className="max-w-3xl"><div className="mb-6 flex items-end justify-between"><div><p className="eyebrow text-[#e8a06a]">Public terms</p><p className="mt-3 text-sm text-[#a39a92]">One statement per field. Keep them clear and audit-ready.</p></div><button data-testid="button-save-terms" onClick={save} className="focus-ring flex items-center gap-2 bg-[#e8a06a] px-4 py-3 font-data text-[10px] uppercase tracking-[.15em] text-[#0c0b0b]"><Save size={14} /> Save</button></div><div className="space-y-3">{current.map((term, index) => <div className="flex gap-3" key={index}><span className="pt-3 font-data text-xs text-[#c9683a]">{String(index + 1).padStart(2, '0')}</span><textarea data-testid={`input-term-${index}`} value={term} onChange={(event) => setTerms(current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} rows={3} className="focus-ring w-full border border-[#f3c79b]/15 bg-[#141110] px-3 py-3 text-sm leading-relaxed outline-none" /></div>)}{!current.length && <div className="border border-dashed border-[#f3c79b]/15 p-12 text-center text-sm text-[#6c635b]">No terms have been configured yet.</div>}</div></div>;
}

function SnapshotsPanel() {
  const query = useGetAdminSnapshots({ query: { queryKey: getGetAdminSnapshotsQueryKey() } });
  const revert = useRevertSnapshot();
  const queryClient = useQueryClient();
  const snapshots = query.data ?? [];
  return <div className="max-w-4xl"><div className="mb-6"><p className="eyebrow text-[#e8a06a]">Publication history</p><p className="mt-3 text-sm text-[#a39a92]">Every publish creates a recoverable point in the race.</p></div><div className="border-y border-[#f3c79b]/10">{snapshots.map((snapshot) => <div className="flex flex-col gap-4 border-b border-[#f3c79b]/10 py-5 sm:flex-row sm:items-center sm:justify-between" key={snapshot.id}><div className="flex items-center gap-4"><span className={`h-2 w-2 rounded-full ${snapshot.isLive ? 'bg-[#e8a06a]' : 'bg-[#6c635b]'}`} /><div><p className="font-display text-xl">{snapshot.label}</p><p className="mt-1 font-data text-[10px] text-[#6c635b]">{new Date(snapshot.publishedAt).toLocaleString('en-ZA')} · {snapshot.entryCount} entries</p></div></div>{snapshot.isLive ? <span className="eyebrow text-[#e8a06a]">Live now</span> : <button data-testid={`button-revert-snapshot-${snapshot.id}`} onClick={() => { if (window.confirm(`Revert the public board to ${snapshot.label}?`)) revert.mutate({ id: snapshot.id }, { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getGetStandingsQueryKey() }); queryClient.invalidateQueries({ queryKey: getGetAdminSnapshotsQueryKey() }); } }); }} className="focus-ring flex items-center gap-2 self-start border border-[#f3c79b]/15 px-3 py-2 font-data text-[10px] uppercase tracking-[.12em] text-[#a39a92] hover:border-[#e8a06a] hover:text-[#e8a06a]"><RotateCcw size={13} /> Revert</button>}</div>)}{!snapshots.length && <div className="p-12 text-center text-sm text-[#6c635b]">No snapshots have been published.</div>}</div></div>;
}

function AdminPage() {
  const session = useGetAdminSession({ query: { queryKey: getGetAdminSessionQueryKey() } });
  const logout = useAdminLogout();
  const [section, setSection] = useState<AdminSection>('roster');
  const [, setLocation] = useLocation();
  const client = useQueryClient();
  if (session.isLoading) return <Shell><div className="min-h-[100dvh] p-8"><div className="h-5 w-36 animate-pulse bg-[#1b1614]" /><div className="mt-16 h-10 w-72 animate-pulse bg-[#1b1614]" /></div></Shell>;
  if (!session.data?.authenticated) return <AdminLogin onLoggedIn={() => { client.invalidateQueries({ queryKey: getGetAdminSessionQueryKey() }); }} />;
  const logoutNow = () => logout.mutate(undefined, { onSuccess: () => { client.invalidateQueries({ queryKey: getGetAdminSessionQueryKey() }); setLocation('/admin'); } });
  return <AdminLayout section={section} setSection={setSection} onLogout={logoutNow}>{section === 'roster' && <RosterPanel />}{section === 'settings' && <SettingsPanel />}{section === 'prizes' && <PrizesPanel />}{section === 'terms' && <TermsPanel />}{section === 'snapshots' && <SnapshotsPanel />}</AdminLayout>;
}

function Router() {
  return <ErrorBoundary resetKey={useLocation()[0]}><Switch><Route path="/" component={PublicPage} /><Route path="/admin" component={AdminPage} /><Route component={NotFound} /></Switch></ErrorBoundary>;
}

function App() {
  return <QueryClientProvider client={queryClient}><WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}><Router /></WouterRouter></QueryClientProvider>;
}

export default App;