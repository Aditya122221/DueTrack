/**
 * DueTrack Theme — White / Charcoal / Indigo
 * Majority white · Charcoal structure · Indigo only for actions
 */

export const Colors = {
  // Structure & action
  sidebar: '#111827', // Charcoal structure (sidebar / strong chrome)
  primary: '#4F46E5', // Indigo — primary buttons & active nav only
  primaryHover: '#4338CA',

  // Soft indigo (selected interactive surfaces — use sparingly)
  primaryMuted: '#EEF2FF',
  primaryBorder: 'rgba(79, 70, 229, 0.28)',

  // Backgrounds & surfaces (keep majority white)
  background: '#F8FAFC',
  backgroundSecondary: '#F3F4F6', // Hover / subtle fills
  hover: '#F3F4F6',
  surface: '#FFFFFF',
  card: '#FFFFFF',
  cardElevated: '#FFFFFF',
  surfaceInput: '#FFFFFF',

  // Borders & dividers
  border: '#E5E7EB',
  borderLight: '#F3F4F6',
  divider: '#E5E7EB',

  // Typography
  textPrimary: '#111827', // Main headings / body emphasis
  textSecondary: '#6B7280',
  textTertiary: '#9CA3AF',
  textOnPrimary: '#FFFFFF',
  textOnSidebar: '#FFFFFF',
  textBrand: '#4F46E5',

  // ── Financial status (kept separate from brand indigo) ──────────────
  gave: '#DC2626', // Given — red
  gaveLight: 'rgba(220, 38, 38, 0.10)',
  gaveBorder: 'rgba(220, 38, 38, 0.28)',

  got: '#16A34A', // Taken / received — green
  gotLight: 'rgba(22, 163, 74, 0.10)',
  gotBorder: 'rgba(22, 163, 74, 0.28)',

  paid: '#16A34A',
  received: '#16A34A',
  pending: '#D97706',
  pendingLight: 'rgba(217, 119, 6, 0.10)',
  overdue: '#DC2626',
  overdueLight: 'rgba(220, 38, 38, 0.10)',
  upcoming: '#2563EB',
  upcomingLight: 'rgba(37, 99, 235, 0.10)',

  settled: '#6B7280',
  settledLight: 'rgba(107, 114, 128, 0.10)',

  success: '#16A34A',
  warning: '#D97706',
  danger: '#DC2626',
  info: '#2563EB',

  // ── Scale aliases used across the app ──
  primary900: '#111827',
  primary800: '#111827',
  primary700: '#4F46E5',
  primary500: '#4F46E5',
  accent: '#4F46E5',
  accentLight: '#F3F4F6',
  brandMuted: '#EEF2FF',
  brandBorder: 'rgba(79, 70, 229, 0.28)',

  // Legacy name aliases → new system
  obsidian: '#F8FAFC',
  champagne: '#4F46E5',
  champagneLight: '#4F46E5',
  champagneDark: '#111827',
  champagneMuted: '#EEF2FF',
  champagneBorder: 'rgba(79, 70, 229, 0.28)',
  warmIvory: '#111827',
  graphite: '#FFFFFF',
  textGold: '#4F46E5',
};

/**
 * Manrope-only type roles
 * Page headings 700 · Card headings 600 · Amounts 700
 * Navigation 500 · Body 400 · Buttons 600
 */
export const Typography = {
  // Page headings / financial amounts
  brand: 'Manrope_700Bold',
  brandSemiBold: 'Manrope_600SemiBold',
  brandRegular: 'Manrope_400Regular',

  // Page / card headings
  heading: 'Manrope_700Bold',
  headingSemiBold: 'Manrope_600SemiBold',
  headingMedium: 'Manrope_500Medium',

  // Buttons (600) & UI
  ui: 'Manrope_600SemiBold',
  uiMedium: 'Manrope_500Medium', // Navigation
  uiRegular: 'Manrope_400Regular', // Body
  uiBold: 'Manrope_700Bold',

  // Body / data (400–500)
  data: 'Manrope_500Medium',
  dataRegular: 'Manrope_400Regular',
  dataBold: 'Manrope_700Bold',
};

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 40,
};

export const BorderRadius = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  full: 9999,
};

export const Currencies: Record<string, { code: string; symbol: string; name: string }> = {
  INR: { code: 'INR', symbol: '₹', name: 'Indian Rupee' },
  USD: { code: 'USD', symbol: '$', name: 'US Dollar' },
  EUR: { code: 'EUR', symbol: '€', name: 'Euro' },
  GBP: { code: 'GBP', symbol: '£', name: 'British Pound' },
  AED: { code: 'AED', symbol: 'د.إ', name: 'UAE Dirham' },
  CAD: { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar' },
  AUD: { code: 'AUD', symbol: 'A$', name: 'Australian Dollar' },
  SGD: { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar' },
};
