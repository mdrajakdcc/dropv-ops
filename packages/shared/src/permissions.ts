export const RESOURCES = [
  'users',
  'roles',
  'leads',
  'jobs',
  'customers',
  'schedules',
  'checklists',
  'uploads',
  'comments',
  'surveys',
  'tickets',
  'catalog',
  'products',
  'accessories',
  'legal',
  'contact',
  'subscriptions',
  'blogs',
  'home',
  'events',
  'dashboard',
  'audit',
  'integrations',
  'notifications',
  'short_links',
] as const;

export type Resource = (typeof RESOURCES)[number];

export const ACTIONS = [
  'create',
  'read',
  'read_own',
  'update',
  'update_own',
  'delete',
  'approve',
  'assign',
  'export',
  'manage',
] as const;

export type Action = (typeof ACTIONS)[number];

export type Permission = `${Resource}:${Action}`;

export function perm(resource: Resource, action: Action): Permission {
  return `${resource}:${action}`;
}

export const ALL_PERMISSIONS: Permission[] = RESOURCES.flatMap((r) =>
  ACTIONS.map((a) => perm(r, a))
);

/** Built-in role keys */
export const ROLE_KEYS = [
  'admin',
  'sales_manager',
  'csr',
  'mechanical_technician',
  'hardware_engineer',
  'software_engineer',
  'delivery_manager',
  'driver',
  'support',
  'viewer',
] as const;

export type RoleKey = (typeof ROLE_KEYS)[number];

/** Display names used when a built-in role is created in the database */
export const ROLE_NAMES: Record<RoleKey, string> = {
  admin: 'Administrator',
  sales_manager: 'Sales Manager',
  csr: 'CSR / Sales',
  mechanical_technician: 'Mechanical Technician',
  hardware_engineer: 'Hardware Engineer',
  software_engineer: 'Software Engineer',
  delivery_manager: 'Delivery Manager',
  driver: 'Delivery Driver',
  support: 'Customer Support',
  viewer: 'Viewer',
};

function allFor(...resources: Resource[]): Permission[] {
  return resources.flatMap((r) => ACTIONS.map((a) => perm(r, a)));
}

function ticketBasics(): Permission[] {
  return [perm('tickets', 'create'), perm('tickets', 'read'), perm('tickets', 'update')];
}

function shortLinkBasics(): Permission[] {
  return [perm('short_links', 'read'), perm('short_links', 'create'), perm('short_links', 'delete')];
}

function productRead(): Permission[] {
  return [
    perm('products', 'read'),
    perm('accessories', 'read'),
    perm('legal', 'read'),
    perm('contact', 'read'),
    perm('subscriptions', 'read'),
    perm('blogs', 'read'),
    perm('home', 'read'),
    perm('events', 'read'),
  ];
}

function productManage(): Permission[] {
  return [
    perm('products', 'read'),
    perm('products', 'create'),
    perm('products', 'update'),
    perm('products', 'delete'),
    perm('accessories', 'read'),
    perm('accessories', 'create'),
    perm('accessories', 'update'),
    perm('accessories', 'delete'),
    perm('legal', 'read'),
    perm('legal', 'create'),
    perm('legal', 'update'),
    perm('legal', 'delete'),
    perm('contact', 'read'),
    perm('contact', 'create'),
    perm('contact', 'update'),
    perm('contact', 'delete'),
    perm('subscriptions', 'read'),
    perm('subscriptions', 'create'),
    perm('subscriptions', 'update'),
    perm('subscriptions', 'delete'),
    perm('blogs', 'read'),
    perm('blogs', 'create'),
    perm('blogs', 'update'),
    perm('blogs', 'delete'),
    perm('home', 'read'),
    perm('home', 'create'),
    perm('home', 'update'),
    perm('home', 'delete'),
    perm('events', 'read'),
    perm('events', 'create'),
    perm('events', 'update'),
    perm('events', 'delete'),
  ];
}

export const DEFAULT_ROLE_PERMISSIONS: Record<RoleKey, Permission[]> = {
  admin: [...ALL_PERMISSIONS],
  sales_manager: [
    ...allFor('leads'),
    perm('customers', 'create'),
    perm('customers', 'read'),
    perm('customers', 'update'),
    perm('jobs', 'create'),
    perm('jobs', 'read'),
    perm('jobs', 'update'),
    perm('jobs', 'approve'),
    perm('jobs', 'assign'),
    perm('jobs', 'export'),
    ...allFor('schedules'),
    perm('uploads', 'create'),
    perm('uploads', 'read'),
    perm('uploads', 'update'),
    perm('comments', 'create'),
    perm('comments', 'read'),
    perm('catalog', 'read'),
    ...productManage(),
    perm('dashboard', 'read'),
    perm('dashboard', 'export'),
    perm('notifications', 'read'),
    perm('audit', 'read'),
    ...ticketBasics(),
    ...shortLinkBasics(),
  ],
  csr: [
    perm('leads', 'create'),
    perm('leads', 'read_own'),
    perm('leads', 'update_own'),
    perm('customers', 'create'),
    perm('customers', 'read_own'),
    perm('customers', 'update_own'),
    perm('jobs', 'create'),
    perm('jobs', 'read_own'),
    perm('jobs', 'update_own'),
    perm('schedules', 'read'),
    perm('uploads', 'create'),
    perm('uploads', 'read'),
    perm('comments', 'create'),
    perm('comments', 'read'),
    perm('catalog', 'read'),
    ...productRead(),
    perm('dashboard', 'read'),
    perm('notifications', 'read'),
    ...ticketBasics(),
    ...shortLinkBasics(),
  ],
  mechanical_technician: [
    perm('jobs', 'read_own'),
    perm('jobs', 'update_own'),
    perm('customers', 'read'),
    perm('checklists', 'read'),
    perm('checklists', 'update'),
    perm('uploads', 'create'),
    perm('uploads', 'read'),
    perm('comments', 'create'),
    perm('comments', 'read'),
    perm('catalog', 'read'),
    ...productRead(),
    perm('dashboard', 'read'),
    perm('notifications', 'read'),
    ...ticketBasics(),
    ...shortLinkBasics(),
  ],
  hardware_engineer: [
    perm('jobs', 'read_own'),
    perm('jobs', 'update_own'),
    perm('customers', 'read'),
    perm('checklists', 'read'),
    perm('checklists', 'update'),
    perm('uploads', 'create'),
    perm('uploads', 'read'),
    perm('comments', 'create'),
    perm('comments', 'read'),
    perm('catalog', 'read'),
    ...productRead(),
    perm('dashboard', 'read'),
    perm('notifications', 'read'),
    ...ticketBasics(),
    ...shortLinkBasics(),
  ],
  software_engineer: [
    perm('jobs', 'read_own'),
    perm('jobs', 'update_own'),
    perm('customers', 'read'),
    perm('checklists', 'read'),
    perm('checklists', 'update'),
    perm('uploads', 'create'),
    perm('uploads', 'read'),
    perm('comments', 'create'),
    perm('comments', 'read'),
    perm('catalog', 'read'),
    ...productRead(),
    perm('dashboard', 'read'),
    perm('notifications', 'read'),
    ...ticketBasics(),
    ...shortLinkBasics(),
  ],
  delivery_manager: [
    perm('leads', 'read'),
    perm('customers', 'read'),
    perm('customers', 'update'),
    ...allFor('jobs'),
    ...allFor('schedules'),
    perm('checklists', 'read'),
    perm('uploads', 'create'),
    perm('uploads', 'read'),
    perm('uploads', 'update'),
    perm('comments', 'create'),
    perm('comments', 'read'),
    perm('catalog', 'read'),
    ...productRead(),
    perm('dashboard', 'read'),
    perm('dashboard', 'export'),
    perm('notifications', 'read'),
    perm('audit', 'read'),
    ...ticketBasics(),
    ...shortLinkBasics(),
  ],
  driver: [
    perm('jobs', 'read_own'),
    perm('jobs', 'update_own'),
    perm('customers', 'read'),
    perm('schedules', 'read_own'),
    perm('uploads', 'create'),
    perm('uploads', 'read'),
    perm('comments', 'create'),
    perm('comments', 'read'),
    perm('notifications', 'read'),
    ...ticketBasics(),
  ],
  support: [
    perm('jobs', 'read'),
    perm('customers', 'read'),
    perm('surveys', 'read'),
    ...allFor('tickets'),
    perm('comments', 'create'),
    perm('comments', 'read'),
    perm('uploads', 'read'),
    perm('dashboard', 'read'),
    perm('notifications', 'read'),
    ...shortLinkBasics(),
  ],
  viewer: [
    perm('leads', 'read'),
    perm('jobs', 'read'),
    perm('customers', 'read'),
    perm('schedules', 'read'),
    perm('checklists', 'read'),
    perm('uploads', 'read'),
    perm('comments', 'read'),
    perm('surveys', 'read'),
    perm('tickets', 'read'),
    perm('catalog', 'read'),
    ...productRead(),
    perm('dashboard', 'read'),
    perm('dashboard', 'export'),
    perm('notifications', 'read'),
    ...shortLinkBasics(),
  ],
};
