// Writes supabase/seed-demo.sql: Eta Gamma Delta's chapters and Zonas, made-up sisters, and the
// four demo sign-ins. DEMO ONLY: every name, phone and email here is invented.
//
//   node scripts/demo-seed.mjs        then run supabase/seed-demo.sql on the demo project.
//
// Running the SQL again resets the demo: it deletes every made-up sister (an @example.com email),
// with her history, and the demo sign-ins first. Anyone else in the demo database stays, and so
// do the Eta's own lists (supabase/seed-listas.sql).
import { writeFileSync } from 'node:fs';
import { DEMO_PASSWORD, DEMO_USERS } from '../src/directorio/demo.ts';

// The same made-up list every time.
let seed = 1928;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = (list) => list[Math.floor(rand() * list.length)];

const groups = [
  ['alpha', 'Capítulo Alpha', 'activo', 'UPR Río Piedras', 1],
  ['beta', 'Capítulo Beta', 'activo', 'UPR Mayagüez', 2],
  ['gamma', 'Capítulo Gamma', 'activo', 'Inter, San Germán', 3],
  ['delta', 'Capítulo Delta', 'activo', 'PUCPR, Ponce', 4],
  ['zona-alpha', 'Zona Alpha', 'zona', 'San Juan', 10],
  ['zona-beta', 'Zona Beta', 'zona', 'Mayagüez', 11],
  ['zona-gamma', 'Zona Gamma', 'zona', 'San Germán', 12],
  ['zona-delta', 'Zona Delta', 'zona', 'Ponce', 13],
  ['zona-epsilon', 'Zona Epsilon', 'zona', 'Yauco', 14],
  ['zona-kappa', 'Zona Kappa', 'zona', 'Arecibo', 15],
  ['zona-omega', 'Zona Omega', 'zona', 'Orlando, Florida', 16],
  ['zona-tau', 'Zona Tau', 'zona', 'Tampa, Florida', 17],
];
const town = Object.fromEntries(groups.map(([id, , , place]) => [id, place.split(',')[0].replace(/^(UPR|Inter|PUCPR) ?/, '') || 'San Juan']));
Object.assign(town, { alpha: 'Río Piedras', beta: 'Mayagüez', gamma: 'San Germán', delta: 'Ponce' });

// Every chapter, the Zona its alumnae most often land in, and the chapter's own founding and
// history for its Archivo Histórico page.
const CHAPTERS = ['alpha', 'beta', 'gamma', 'delta'];
const zonaOf = { 'zona-alpha': 'alpha', 'zona-beta': 'beta', 'zona-gamma': 'gamma', 'zona-delta': 'delta' };
const chapterInfo = {
  alpha: {
    founded_year: 1928,
    history: 'En marzo de 1928, un grupo de estudiantes de la Universidad de Puerto Rico en Río Piedras fundó la Eta Gamma Delta y, con ella, el Capítulo Alpha. Casi un siglo después, sigue formando líderes bajo los mismos principios de unión, servicio y excelencia.',
  },
  beta: {
    founded_year: 1941,
    history: 'El Capítulo Beta nació en 1941 en el recinto de Mayagüez, llevando la hermandad al oeste de la Isla. Sus hermanas han sido pioneras en ingeniería y en las ciencias.',
  },
  gamma: {
    founded_year: 1946,
    history: 'Fundado en 1946 en Inter American de San Germán, el Capítulo Gamma ha sido semillero de liderazgo comunitario en el suroeste de Puerto Rico.',
  },
  delta: {
    founded_year: 1949,
    history: 'El Capítulo Delta se fundó en 1949 en la Pontificia Universidad Católica de Puerto Rico, en Ponce, llevando la Eta Gamma Delta al sur de la Isla.',
  },
};

const first = ['Adriana', 'Alejandra', 'Ana Sofía', 'Andrea', 'Beatriz', 'Camila', 'Carla', 'Carmen', 'Cristina', 'Daniela', 'Elena', 'Gabriela', 'Isabel', 'Jimena', 'Laura', 'Lucía', 'Marisol', 'María José', 'Mariana', 'Mónica', 'Natalia', 'Paola', 'Patricia', 'Paula', 'Raquel', 'Rocío', 'Sofía', 'Valeria', 'Verónica', 'Yolanda'];
const last = ['Acevedo', 'Alicea', 'Báez', 'Colón', 'Cruz', 'Díaz', 'Feliciano', 'García', 'González', 'Irizarry', 'Laboy', 'López', 'Maldonado', 'Martínez', 'Medina', 'Méndez', 'Morales', 'Negrón', 'Ortiz', 'Pagán', 'Quiñones', 'Ramos', 'Rivera', 'Rodríguez', 'Rosado', 'Santiago', 'Soto', 'Torres', 'Vázquez', 'Vélez'];
const majors = ['Biología', 'Ingeniería Química', 'Ingeniería Industrial', 'Contabilidad', 'Comunicaciones', 'Psicología', 'Enfermería', 'Administración de Empresas', 'Ciencias Políticas', 'Arquitectura', 'Educación', 'Mercadeo'];
const employers = ['Banco Popular', 'Hospital Auxilio Mutuo', 'Departamento de Educación', 'Evertec', 'Lilly del Caribe', 'Oficina propia', 'AdventHealth', 'Universidad de Puerto Rico', 'Liberty', 'Triple-S'];
const positions = ['Presidenta', 'Vicepresidenta', 'Secretaria', 'Tesorera'];

const people = [];
const used = new Set();
// A sister in a Zona has graduated (her years, her work); in a chapter she is still in college.
// Everyone made up here is activa unless the list below says otherwise.
const person = (group, extra = {}) => {
  const alumna = group.startsWith('zona-');
  let name;
  do name = `${pick(first)}|${pick(last)} ${pick(last)}`;
  while (used.has(name));
  used.add(name);
  const [fn, ln] = name.split('|');
  // A board can backdate grad_year (a past officer); birthday and pledge_class follow it, so
  // a sister who "graduated" in 1948 isn't also born after 1975.
  const year = extra.grad_year ?? (alumna ? 1975 + Math.floor(rand() * 50) : 2026 + Math.floor(rand() * 4));
  const slug = `${fn}.${ln.split(' ')[0]}`.normalize('NFD').replace(/[^\w.]/g, '').toLowerCase();
  const pledgeChapter = extra.pledge_chapter ?? (CHAPTERS.includes(group) ? group : zonaOf[group] ?? pick(CHAPTERS));
  people.push({
    first_name: fn,
    last_name: ln,
    group_id: group,
    status: 'activa',
    email: `${slug}${people.length}@example.com`,
    phone: `787${String(2000000 + Math.floor(rand() * 7999999))}`,
    city: group.startsWith('zona-omega') ? 'Orlando' : group.startsWith('zona-tau') ? 'Tampa' : town[group],
    major: pick(majors),
    grad_year: year,
    // The Eta initiates in January and in summer.
    pledge_class: `${rand() < 0.5 ? 'Enero' : 'Verano'} ${year - 3}`,
    pledge_chapter: pledgeChapter,
    birthday: `${year - 22}-${String(1 + Math.floor(rand() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rand() * 28)).padStart(2, '0')}`,
    instagram: rand() < 0.6 ? `@${slug.replace('.', '_')}` : null,
    employer: alumna ? pick(employers) : null,
    hidden: rand() < 0.25 ? ['phone', 'birthday'] : rand() < 0.15 ? ['city'] : [],
    position: null,
    ...extra,
  });
};

// The demo sign-ins first, so they're easy to find. The Archivo's sign-in came later and is made
// last, so everyone else is the same made-up sister she was in the first demo.
const demoUser = (u) => person(u.group, { first_name: u.first, last_name: u.last, email: u.email, position: u.position, hidden: u.hidden ?? [], instagram: `@${u.first.toLowerCase()}_${u.last.split(' ')[0].toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}` });
for (const u of DEMO_USERS) if (!('archive' in u)) demoUser(u);
for (const [id, , kind] of groups) {
  const n = kind === 'activo' ? 9 : 4;
  for (let i = 0; i < n; i++) person(id, i < 2 && id !== 'beta' ? { position: positions[i] } : i === 0 ? { position: 'Secretaria' } : {});
}

// Archivo Histórico: a handful of past presidents, past resident members, one committee and a
// few Sorora del Año honorees per active chapter, reaching back to its founding — made up, the
// same way the rest of this file is, enough to show the chapter page working. Real history
// replaces this once the Eta supplies it.
const serviceHistory = []; // [email, group_id, kind, label, started, ended]
const awards = []; // [email, group_id, year]

for (const chapter of CHAPTERS) {
  const founded = chapterInfo[chapter].founded_year;
  const zona = Object.keys(zonaOf).find((z) => zonaOf[z] === chapter);

  let presYear = founded;
  for (let i = 0; i < 4 && presYear < 2010; i++) {
    const end = presYear + 8 + Math.floor(rand() * 12);
    person(zona, { grad_year: end + 2, pledge_chapter: chapter });
    const p = people.at(-1);
    // Each chapter's first president, from its founding years, is in the Capítulo Eterno.
    if (i === 0) p.status = 'eterna';
    serviceHistory.push([p.email, chapter, 'position', 'Presidenta', presYear, end]);
    if (i === 0) serviceHistory.push([p.email, chapter, 'committee', 'Comité de Servicio', end, end + 3]);
    presYear = end;
  }

  let residentYear = founded + 10;
  for (let i = 0; i < 2 && residentYear < 2015; i++) {
    const end = residentYear + 10 + Math.floor(rand() * 10);
    person(zona, { grad_year: end + 2, pledge_chapter: chapter });
    serviceHistory.push([people.at(-1).email, chapter, 'position', 'Miembro Residente', residentYear, end]);
    residentYear = end;
  }

  let awardYear = founded + 20;
  for (let i = 0; i < 3 && awardYear < 2024; i++) {
    person(zona, { grad_year: awardYear + 2, pledge_chapter: chapter });
    awards.push([people.at(-1).email, chapter, awardYear]);
    awardYear += 6 + Math.floor(rand() * 8);
  }
}

for (const u of DEMO_USERS) if ('archive' in u) demoUser(u);

// Some sisters in each Zona didn't pay this year's cuota: inactivas, still in their Zona. Every
// fifth made-up Zona sister who isn't a demo sign-in, the Capítulo Eterno or on a board's list.
const demoEmails = new Set(DEMO_USERS.map((u) => u.email));
people
  .filter((p) => p.group_id.startsWith('zona-') && p.status === 'activa' && !demoEmails.has(p.email) && !p.position)
  .forEach((p, i) => { if (i % 5 === 2) p.status = 'inactiva'; });

const q = (v) => (v === null || v === undefined ? 'null' : Array.isArray(v) ? `array[${v.map(q).join(',')}]::text[]` : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const cols = ['first_name', 'last_name', 'group_id', 'status', 'email', 'phone', 'city', 'major', 'grad_year', 'pledge_class', 'pledge_chapter', 'birthday', 'instagram', 'employer', 'hidden', 'position'];
const groupRow = (g) => {
  const info = chapterInfo[g[0]];
  return `  (${g.map(q).join(', ')}, ${q(info?.founded_year ?? null)}, ${q(info?.history ?? null)})`;
};

const sql = `-- DEMO DATA ONLY: generated by scripts/demo-seed.mjs. Every person here is made up.
-- Running it again resets the demo.
begin;
-- Her board seat, her place in the archive, her moves and her history go with her.
delete from public.members where email like '%@example.com';
delete from auth.users where email in (${DEMO_USERS.map((u) => q(u.email)).join(', ')});

insert into public.groups (id, name, kind, place, sort, founded_year, history) values
${groups.map(groupRow).join(',\n')}
on conflict (id) do update set name = excluded.name, kind = excluded.kind, place = excluded.place, sort = excluded.sort,
  founded_year = excluded.founded_year, history = excluded.history;

insert into public.members (${cols.join(', ')}) values
${people.map((p) => `  (${cols.map((c) => q(p[c])).join(', ')})`).join(',\n')};

-- Boards: the demo board runs Beta; the demo Directiva General runs everything; the demo
-- Encargada del Archivo keeps the Archivo Histórico.
${DEMO_USERS.filter((u) => 'board' in u)
  .map((u) => `insert into public.admins (member_id, group_id) select id, ${q(u.board)} from public.members where email = ${q(u.email)};`)
  .join('\n')}
${DEMO_USERS.filter((u) => 'archive' in u)
  .map((u) => `insert into public.archivists (member_id) select id from public.members where email = ${q(u.email)};`)
  .join('\n')}

-- The Archivo Histórico: each past president, resident member, committee and Sorora del Año
-- honoree, found by the email the row above gave her.
${serviceHistory
  .map(([email, group_id, kind, label, started, ended]) =>
    `insert into public.service_history (member_id, group_id, kind, label, started, ended) select id, ${q(group_id)}, ${q(kind)}, ${q(label)}, ${started}, ${ended ?? 'null'} from public.members where email = ${q(email)};`)
  .join('\n')}
${awards
  .map(([email, group_id, year]) => `insert into public.awards (member_id, group_id, year) select id, ${q(group_id)}, ${year} from public.members where email = ${q(email)};`)
  .join('\n')}

-- The lists a board chooses from (Administrar → Archivo): whatever this archive names that
-- they don't have yet.
insert into public.titles (kind, label)
  select kind, min(label) from public.service_history group by kind, lower(label)
  on conflict do nothing;

-- The demo sign-ins (password ${q(DEMO_PASSWORD)}). Creating them ties each to her row above.
${DEMO_USERS.map(
  (u) => `with u as (
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    ${q(u.email)}, extensions.crypt(${q(DEMO_PASSWORD)}, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '')
  returning id, email)
insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true),
  'email', now(), now(), now() from u;`,
).join('\n\n')}
commit;
`;

writeFileSync(new URL('../supabase/seed-demo.sql', import.meta.url), sql);
console.log(
  `supabase/seed-demo.sql: ${groups.length} groups, ${people.length} sisters, ${DEMO_USERS.length} demo sign-ins, ` +
    `${serviceHistory.length} Archivo Histórico entries, ${awards.length} Sorora del Año honorees`,
);
