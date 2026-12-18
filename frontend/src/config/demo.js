const DEMO_ACCOUNTS = [
  {
    role: 'CITIZEN',
    label: 'Citizen',
    email: import.meta.env.VITE_DEMO_CITIZEN_EMAIL || '',
    password: import.meta.env.VITE_DEMO_CITIZEN_PASSWORD || '',
  },
  {
    role: 'NGO',
    label: 'NGO',
    email: import.meta.env.VITE_DEMO_NGO_EMAIL || '',
    password: import.meta.env.VITE_DEMO_NGO_PASSWORD || '',
  },
  {
    role: 'VOLUNTEER',
    label: 'Volunteer',
    email: import.meta.env.VITE_DEMO_VOLUNTEER_EMAIL || '',
    password: import.meta.env.VITE_DEMO_VOLUNTEER_PASSWORD || '',
  },
  {
    role: 'ADMIN',
    label: 'Admin',
    email: import.meta.env.VITE_DEMO_ADMIN_EMAIL || '',
    password: import.meta.env.VITE_DEMO_ADMIN_PASSWORD || '',
  },
];

export const demoAccounts = DEMO_ACCOUNTS.map((account) => ({
  ...account,
  configured: Boolean(account.email && account.password),
}));

export const hasConfiguredDemoAccounts = demoAccounts.some((account) => account.configured);

export function roleHomePath(role) {
  if (role === 'ADMIN') return '/admin';
  if (role === 'NGO') return '/ngo';
  if (role === 'VOLUNTEER') return '/volunteer';
  return '/citizen';
}
