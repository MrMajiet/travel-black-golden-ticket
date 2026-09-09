export const DEFAULT_LEGEND =
  "No booking values appear anywhere on this page, not yours and not anyone else's. Your marker sits on the road according to how far you are from the consultant out front.\n\nThe figure on the right is the distance to the one place directly ahead of you. Where markers bunch together, that stretch of road is a real fight.";

export const DEFAULT_TERMS = [
  "The competition runs from 1 September 2026 to 31 August 2027.",
  "Standings are refreshed once each month after confirmed bookings are reconciled.",
  "Only confirmed bookings count towards a consultant's position.",
  "Travel Black may review and correct entries where booking details change.",
  "Prizes are subject to final confirmation and the published competition terms.",
  "Questions about a position should be directed to your Travel Black contact.",
];

export const DEFAULT_SETTINGS = {
  routeKm: 1600,
  packKm: 130,
  opensAt: new Date("2026-09-01T00:00:00+02:00"),
  closesAt: new Date("2027-08-31T23:59:59+02:00"),
  cadenceLabel: "Refreshed monthly",
  updatedLabel: "Standings not yet published",
  contactEmail: "hello@travelblack.co.za",
  legendBody: DEFAULT_LEGEND,
  terms: DEFAULT_TERMS,
} as const;

export const DEFAULT_COMPETITION = {
  name: "The Golden Ticket 2026/27",
  slug: "golden-ticket-2026-27",
  opensAt: DEFAULT_SETTINGS.opensAt,
  closesAt: DEFAULT_SETTINGS.closesAt,
  status: "active",
} as const;