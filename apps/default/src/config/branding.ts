/**
 * Branding constants.
 *
 * Precedence (highest first): these code-level constants,
 * `.taskade/branding.json`, `manifest.json`.
 */
export const BRANDING = {
  siteName: 'NKANGALA District Municipality',
  appName: 'Leave Liability Tracker',
  pageTitle: 'NKANGALA District Municipality - Leave Liability Tracker',
  description:
    'Offline leave liability provisioning and document workspace for NKANGALA District Municipality HR.',
  shortName: 'NKANGALA',
  municipality: 'NKANGALA District Municipality',
  department: 'HR - Leave Liability Provisioning',
  tagline: 'District of Excellence & Climate Smart Innovation',
  phone: '013 243 2253',
  officeHours: 'Mon-Fri: 08:00 - 16:00',
  logoUrl: '/media/NKANGALA%20District%20Municipality.png',
  robots: 'noindex',
  twitterHandle: '@ndmLeaveLiabilityTracker',
  color: '#1B5E20',
  currency: 'ZAR',
  locale: 'en-ZA',
} as const;

export type Branding = typeof BRANDING;
