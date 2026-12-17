import type { LaborTradeDefinition, TabKey } from '../types';

export const BUILT_IN_FIREBASE_CONFIG = {
  apiKey:
    import.meta.env.VITE_FIREBASE_API_KEY ||
    'AIzaSyDFYJC9Z9MFDNpWb5uzoovxgN8zeE1uCFA',
  authDomain: 'associate-engineers.firebaseapp.com',
  projectId: 'associate-engineers',
  storageBucket: 'associate-engineers.firebasestorage.app',
  messagingSenderId: '904338184145',
  appId: '1:904338184145:web:6c2a24628d186f5f9e0a6e',
};

// Optional reCAPTCHA v3 Site Key for Firebase App Check (set via VITE_FIREBASE_APP_CHECK_SITE_KEY or paste here)
export const FIREBASE_APP_CHECK_SITE_KEY =
  import.meta.env.VITE_FIREBASE_APP_CHECK_SITE_KEY || '';

export const STORAGE_KEYS = {
  SITES: 'AE_SITES_LIST_V2',
  SESSION: 'AE_ACTIVE_USER_SESSION_V2',
  SECURITY_META: 'AE_SECURITY_META_CACHE_V1',
  OFFLINE_AUTH: 'AE_OFFLINE_AUTH_V1',
  THEME: 'AE_THEME_MODE',
  LOGS_PREFIX: 'AE_LOGS_',
  DRAFT_PREFIX: 'AE_DAILY_LOG_DRAFT_',
  MACHINERY_PREFIX: 'AE_MACHINERY_',
  MILESTONES_PREFIX: 'AE_MILESTONES_',
  MATERIALS_PREFIX: 'AE_MATERIALS_',
  EXPENSES_PREFIX: 'AE_EXPENSES_',
} as const;

export const DEFAULT_TRADES: LaborTradeDefinition[] = [
  { id: 'electrician', label: 'Electricians' },
  { id: 'plumber', label: 'Plumbers' },
  { id: 'mason', label: 'Masons (Raj / Mistri)' },
  { id: 'labour', label: 'General Labour / Helpers' },
  { id: 'carpenter', label: 'Carpenters (Shuttering)' },
  { id: 'steelfixer', label: 'Steel Fixers (Sariya)' },
  { id: 'painter', label: 'Painters' },
  { id: 'welder', label: 'Welders / Fabricators' },
];

export const WEATHER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'Sunny / Clear', label: 'Clear / Sunny' },
  { value: 'Hot / Extreme Heat', label: 'Hot / Extreme Heat' },
  { value: 'Cloudy', label: 'Cloudy' },
  { value: 'Light Rain / Drizzling', label: 'Light Rain / Drizzling' },
  { value: 'Heavy Rain / Storm', label: 'Heavy Rain / Storm' },
];

export const EQUIPMENT_SUGGESTIONS: string[] = [
  'Concrete Mixer (Batching)',
  'Excavator (JCB / CAT)',
  'Tower Crane',
  'Transit Mixer Truck',
  'Concrete Pump',
  'Dump Truck / Tipper',
  'Generator (KV Set)',
  'Steel Bar Cutter / Bender',
  'Forklift',
  'De-watering Pump',
];

export const MILESTONE_SUGGESTIONS: string[] = [
  'Site Clearing & Excavation',
  'Foundation & Footings Concrete',
  'Ground Floor Slab & Plinth Beam',
  '1st Floor Structure & Columns',
  '2nd Floor Slab & Roof Deck',
  'Brickwork & Masonry Partitions',
  'Electrical & Plumbing Rough-in',
  'Internal & External Plastering',
  'Tiles, Marble & Flooring',
  'Paint, Fixtures & Handover',
];

export const SITE_STORAGE_CATEGORIES: string[] = [
  'Civil & Structural',
  'Steel & Rebar',
  'Finishing & Tiles',
  'MEP & Electrical',
  'Plumbing & Sanitary',
  'Safety & PPE',
  'General Tools',
];

export interface QuickMaterialPreset {
  label: string;
  name: string;
  category: string;
  unit: string;
}

export const QUICK_MATERIAL_PRESETS: QuickMaterialPreset[] = [
  {
    label: 'Deformed Steel 60-Grade',
    name: 'Deformed Steel 60-Grade',
    category: 'Steel & Rebar',
    unit: 'Tons',
  },
  {
    label: 'Crush / Aggregate (1/2" Margalla)',
    name: 'Crush / Aggregate (1/2" Margalla)',
    category: 'Civil & Structural',
    unit: 'Cft',
  },
  {
    label: 'Cement (OPC - 50kg Bags)',
    name: 'Cement (OPC - 50kg Bags)',
    category: 'Civil & Structural',
    unit: 'Bags',
  },
  {
    label: 'Steel Rebar Grade 60 (1/2")',
    name: 'Steel Rebar Grade 60 (1/2")',
    category: 'Steel & Rebar',
    unit: 'Tons',
  },
];

export const MATERIAL_NAME_SUGGESTIONS: string[] = [
  'Deformed Steel 60-Grade',
  'Crush / Aggregate (1/2" Margalla)',
  'Cement (OPC - 50kg Bags)',
  'Steel Rebar Grade 60 (1/2")',
  'Red Bricks (Standard First Class)',
  'River Sand (Chenab / Lawrencepur)',
  'Porex / Water Proofing Chemical',
  'Binding Wire (20-Gauge)',
];

export const UNIT_SUGGESTIONS: string[] = [
  'Bags',
  'Tons',
  'Cft',
  'Nos',
  'Kg',
  'Liters',
  'Sq.ft',
  'Rft',
  'Meters',
  'Trucks / Dumpers',
];

export const SUPPLIER_SUGGESTIONS: string[] = [
  'Bestway Cement',
  'Lucky Cement',
  'Maple Leaf Cement',
  'DG Khan Cement',
  'Amreli Steels',
  'Mughal Steel',
  'Agha Steel',
  'Margalla Crush Quarry',
  'Chenab Sand Supplier',
  'Local Hardware & Sanitary Store',
];

export const EXPENSE_CATEGORIES: string[] = [
  'Chai / Food',
  'Kiraya / Transport',
  'Petrol / Diesel',
  'Hardware / Chhota Saman',
  'Labour / Advance',
  'Utilities / Water / Ice',
  'Miscellaneous',
];

export const EXPENSE_PAYMENT_MODES: string[] = [
  'Cash',
  'JazzCash / EasyPaisa',
  'Bank Transfer',
];

export interface QuickExpensePreset {
  label: string;
  title: string;
  category: string;
}

export const QUICK_EXPENSE_PRESETS: QuickExpensePreset[] = [
  { label: 'Chai / Snacks', title: 'Site Chai & Snacks', category: 'Chai / Food' },
  { label: 'Auto / Loader Kiraya', title: 'Loader / Auto Kiraya', category: 'Kiraya / Transport' },
  { label: 'Petrol / Diesel', title: 'Petrol / Generator Diesel', category: 'Petrol / Diesel' },
  { label: 'Hardware / Nails / Tape', title: 'Chhota Hardware Saman', category: 'Hardware / Chhota Saman' },
  { label: 'Labour Advance', title: 'Mazdoor Cash Advance', category: 'Labour / Advance' },
  { label: 'Drinking Water / Ice', title: 'Drinking Water & Ice', category: 'Utilities / Water / Ice' },
];

export const EXPENSE_TITLE_SUGGESTIONS: string[] = [
  'Site Chai & Snacks',
  'Site Staff Lunch / Roti',
  'Loader / Auto Kiraya',
  'Petrol / Generator Diesel',
  'Binding Wire / Nails / Screws',
  'PVC Tape / Blades / Brushes',
  'Mazdoor Cash Advance',
  'Drinking Water & Ice',
  'Site Cleaning / Sweeping',
];

export const PAGE_META: Record<
  TabKey,
  { crumb: string; title: string; subtitle: string }
> = {
  entry: {
    crumb: 'DAILY SITE LOG',
    title: 'Daily Site Log',
    subtitle: 'Capture the work completed, resources deployed, and what comes next.',
  },
  history: {
    crumb: 'LOG ARCHIVE',
    title: 'Log Archive',
    subtitle: 'Find, review, and manage previously submitted site reports.',
  },
  machinery: {
    crumb: 'PLANT & MACHINERY',
    title: 'Plant & Machinery',
    subtitle: 'Track equipment usage, operating hours, and fuel records.',
  },
  milestones: {
    crumb: 'PROJECT MILESTONES',
    title: 'Project Milestones',
    subtitle: 'Monitor planned activities and overall project completion.',
  },
  analytics: {
    crumb: 'INSIGHTS & ANALYTICS',
    title: 'Insights & Analytics',
    subtitle: 'Turn daily field activity into a clear project performance picture.',
  },
  materials: {
    crumb: 'SITE STORE & MATERIALS',
    title: 'Site Store & Materials',
    subtitle: 'Manage site inventory, inward received, site usage, and stock balance.',
  },
  expenses: {
    crumb: 'SITE CASH & KHARCH',
    title: 'Site Cash & Kharch',
    subtitle: 'Record daily petty cash expenses, transport, fuel, and small site purchases.',
  },
};

export const PAGE_SIZES = {
  HISTORY: 8,
  MATERIALS: 8,
  BALANCE_SHEET: 15,
  MACHINERY: 8,
  MILESTONES: 8,
  EXPENSES: 8,
  ANALYTICS: 10,
} as const;
