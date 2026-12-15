/* What every page of the members' directory shares: the database client, the page's copy,
   a safe way to build HTML, and who is signed in.

   Everything shown about a sister comes from the database and is put on the page with
   textContent, never as HTML, so nothing a sister types can run on another sister's screen. */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from './config';

export const db: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY, {
  // 'implicit': the link in the email signs her in on whatever phone she opens it, invitation or sign-in link alike.
  auth: { persistSession: true, detectSessionInUrl: true, flowType: 'implicit' },
});

/* The page's copy, put there by DirPage.astro from src/content/site.ts. */
const copy: Record<string, string> = JSON.parse(document.getElementById('dir-copy')?.textContent || '{}');
export const lang = document.documentElement.lang || 'es';
export const base = lang === 'es' ? '/' : `/${lang}/`;
export function say(key: string, vars: Record<string, string | number> = {}): string {
  const text = copy[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
}

/** A label that has a singular: '….one' when there is exactly one. */
export const plural = (key: string, n: number) => say(n === 1 ? `${key}.one` : key, { n });

type Child = Node | string | null | undefined | false;
/** h('a', { href: '/x', class: 'y' }, 'text', otherNode) */
export function h(tag: string, attrs: Record<string, unknown> = {}, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

export type Group = { id: string; name: string; kind: 'activo' | 'zona'; place: string; sort: number; founded_year: number | null; history: string | null };
/** A name on the lists a board chooses from: a position, a committee or a recognition. It is the
    whole sorority's (group_id null) or one chapter or Zona's own. */
export type Title = { id: number; kind: 'position' | 'committee' | 'award'; label: string; group_id: string | null; fixed: boolean };
/** Who is signed in: her chapter or Zona, the boards she is on (null: the Directiva General) and
    whether she keeps the Archivo Histórico (the Encargada del Archivo, named by the Directiva General). */
export type Me = { id: string; first_name: string; last_name: string; group_id: string; boards: (string | null)[]; archive: boolean };
/** A sorora is activa, inactiva (she didn't pay this year's cuota) or in the Capítulo Eterno. */
export type Status = 'activa' | 'inactiva' | 'eterna';
export const STATUSES: Status[] = ['activa', 'inactiva', 'eterna'];

/** Who is signed in. Sends anyone who isn't to the sign-in page. */
export async function signedIn(): Promise<Me> {
  const { data } = await db.auth.getSession();
  if (!data.session) {
    location.replace(`${base}entrar/`);
    throw new Error('not signed in');
  }
  const { data: rows, error } = await db
    .from('members')
    .select('id, first_name, last_name, group_id')
    .eq('user_id', data.session.user.id);
  if (error) throw error;
  if (!rows?.length) {
    fail(say('dir.notmember'));
    throw new Error('not a member');
  }
  const me = rows[0];
  const [{ data: boards }, { data: archive }] = await Promise.all([
    db.from('admins').select('group_id').eq('member_id', me.id),
    db.from('archivists').select('member_id').eq('member_id', me.id),
  ]);
  return { ...me, boards: (boards ?? []).map((b) => b.group_id), archive: Boolean(archive?.length) };
}

export const isGeneral = (me: Me) => me.boards.includes(null);
export const isBoard = (me: Me) => me.boards.length > 0;
/** The Directiva General and its Encargada del Archivo write the Archivo Histórico: every
    sorora's trajectory, the recognitions and the lists. The database decides; this only says
    what to offer. */
export const keepsArchive = (me: Me) => isGeneral(me) || me.archive;

let groupsCache: Group[] | null = null;
export async function groups(): Promise<Group[]> {
  if (groupsCache) return groupsCache;
  const { data, error } = await db.from('groups').select('*').order('sort');
  if (error) throw error;
  return (groupsCache = data as Group[]);
}
/** A chapter or Zona's name. A sorora of the Capítulo Eterno may have none on record. */
export const groupName = (list: Group[], id: string | null) => (id ? list.find((g) => g.id === id)?.name ?? id : say('dir.status.eterna'));
export const isZona = (id: string | null) => Boolean(id?.startsWith('zona-'));

/** Her chapter or Zona as a pill (a link to its page when `link`), or "Capítulo Eterno" when
    none is on record. */
export function groupPill(all: Group[], id: string | null, link = false) {
  if (!id) return h('span', { class: 'pill eterno' }, say('dir.status.eterna'));
  const cls = isZona(id) ? 'pill zona' : 'pill';
  return link
    ? h('a', { class: cls, href: `${base}directorio/capitulo/?id=${id}` }, groupName(all, id))
    : h('span', { class: cls }, groupName(all, id));
}

/** "Inactiva" or "Capítulo Eterno" beside her name; nothing for an activa (or when groupPill
    already says Capítulo Eterno). */
export function statusPill(status: string, groupId: string | null) {
  if (status === 'inactiva') return h('span', { class: 'pill quiet' }, say('dir.status.inactiva'));
  if (status === 'eterna' && groupId) return h('span', { class: 'pill eterno' }, say('dir.status.eterna'));
  return null;
}

/** The lists, in the order the names were added: the sorority's first, then each chapter's own. */
export async function titles(): Promise<Title[]> {
  const { data, error } = await db.from('titles').select('id, kind, label, group_id, fixed').order('id');
  if (error) throw error;
  return [...(data as Title[]).filter((t) => t.group_id === null), ...(data as Title[]).filter((t) => t.group_id !== null)];
}

/** The Greek letter a chapter or Zona is named for, the same badge the public homepage shows. */
const GREEK_LETTERS: Record<string, string> = { Alpha: 'Α', Beta: 'Β', Gamma: 'Γ', Delta: 'Δ', Epsilon: 'Ε', Kappa: 'Κ', Omega: 'Ω', Tau: 'Τ' };
export function groupLetter(name: string): string {
  const word = name.trim().split(/\s+/).pop() ?? '';
  return GREEK_LETTERS[word] ?? word.slice(0, 1).toUpperCase();
}

/* The directory's own small icons: line drawings on a 24 by 24 grid, each a list of strokes. */
const ICONS = {
  sisters: ['M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5', 'M9 10.5a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5z', 'M15.5 4.4a3.25 3.25 0 0 1 0 5.8', 'M17 14.3c2.1.5 3.5 2.2 3.5 4.7'],
  chapter: ['M3.5 9.5 12 4l8.5 5.5z', 'M6.5 10v7', 'M10.2 10v7', 'M13.8 10v7', 'M17.5 10v7', 'M4 20h16'],
  me: ['M12 11.5a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5z', 'M4.5 20c0-3.6 3.3-6 7.5-6s7.5 2.4 7.5 6'],
  admin: ['M4 7h9', 'M17 7h3', 'M15 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', 'M4 17h3', 'M11 17h9', 'M9 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'],
  out: ['M10 4H6.5A1.5 1.5 0 0 0 5 5.5v13A1.5 1.5 0 0 0 6.5 20H10', 'M15 8l4 4-4 4', 'M19 12H9.5'],
  phone: ['M8.5 3h7A1.5 1.5 0 0 1 17 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 19.5v-15A1.5 1.5 0 0 1 8.5 3z', 'M11 18h2'],
  chat: ['M5 5h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 17h-7l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 5 5z'],
  mail: ['M4.5 6h15A1.5 1.5 0 0 1 21 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5v-9A1.5 1.5 0 0 1 4.5 6z', 'M3.5 7.5 12 13l8.5-5.5'],
  edit: ['M4.5 19.5l1-4L16 5a1.8 1.8 0 0 1 2.5 0l.5.5a1.8 1.8 0 0 1 0 2.5L8.5 18.5z', 'M14.5 6.5l3 3'],
  star: ['M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8-5.3-2.8-5.3 2.8 1-5.8-4.2-4.1 5.9-.9z'],
  download: ['M12 4v11', 'M7.5 11 12 15.5 16.5 11', 'M5 19.5h14'],
  down: ['M6 9.5l6 6 6-6'],
  right: ['M9.5 6l6 6-6 6'],
  plus: ['M12 5.5v13', 'M5.5 12h13'],
  // A medal on its ribbon: the Listados.
  medal: ['M8.5 3.5 12 9l3.5-5.5', 'M12 20.5a5.25 5.25 0 1 0 0-10.5 5.25 5.25 0 0 0 0 10.5z', 'M12 12.8l.9 1.8 2 .3-1.45 1.4.35 2-1.8-.95-1.8.95.35-2-1.45-1.4 2-.3z'],
  print: ['M7 9V4h10v5', 'M7 17H5a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 5 9h14a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 19 17h-2', 'M7 14h10v6H7z'],
  close: ['M7 7l10 10', 'M17 7 7 17'],
};
const SVG = 'http://www.w3.org/2000/svg';
export function icon(name: keyof typeof ICONS): SVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of ICONS[name]) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

/** The directory's header: the brand, the menu, the language and the way out. On a phone the
    menu is a tab bar along the bottom (see .dir-nav in eta.css); 'has-tabs' leaves room for it. */
export function header(me: Me, current: 'list' | 'chapter' | 'lists' | 'me' | 'admin' | 'none') {
  const link = (key: string, path: string, here: boolean, glyph: keyof typeof ICONS) =>
    h('a', { href: `${base}${path}`, 'aria-current': here ? 'page' : undefined }, icon(glyph), h('span', {}, say(key)));
  const nav = h(
    'nav',
    { class: 'dir-nav', 'aria-label': say('dir.brand') },
    link('dir.nav.list', 'directorio/', current === 'list', 'sisters'),
    link(isZona(me.group_id) ? 'dir.nav.zona' : 'dir.nav.chapter', `directorio/capitulo/?id=${me.group_id}`, current === 'chapter', 'chapter'),
    link('dir.nav.lists', 'directorio/listados/', current === 'lists', 'medal'),
    link('dir.nav.me', 'directorio/mi-perfil/', current === 'me', 'me'),
    (isBoard(me) || me.archive) && link('dir.nav.admin', 'directorio/administrar/', current === 'admin', 'admin'),
  );
  const bar = document.getElementById('dir-header')!;
  bar.replaceChildren(
    h('a', { class: 'dir-brand', href: `${base}directorio/` }, h('span', { class: 'badge', 'aria-hidden': 'true' }, 'ΗΓΔ'), h('span', { class: 'dir-brand-name' }, say('dir.nav.list'))),
    nav,
    langSwitch(),
    h('button', { type: 'button', class: 'dir-out', onclick: signOut }, icon('out'), h('span', {}, say('dir.nav.out'))),
  );
  document.documentElement.classList.add('has-tabs');
}

/** ES · EN: the same page in the other language. Spanish is always the first a sorora sees; she
    switches here, and the directory stays in her language as she moves through it. */
export function langSwitch() {
  const here = location.pathname.replace(/^\/en\//, '/');
  const href = (l: string) => `${l === 'es' ? '' : `/${l}`}${here}${location.search}${location.hash}`;
  return h('div', { class: 'lang-switch', role: 'group', 'aria-label': say('dir.lang') },
    ...['es', 'en'].map((l) => h('a', { href: href(l), hreflang: l, lang: l, 'aria-current': l === lang ? 'page' : undefined }, l.toUpperCase())));
}

/** "← Volver": back to wherever she came from in the directory; to the list when she arrived
    from outside it (a link in an email, a bookmark). */
export function backLink() {
  const fromHere = (() => {
    try {
      return document.referrer !== '' && new URL(document.referrer).origin === location.origin && history.length > 1;
    } catch {
      return false;
    }
  })();
  return h('a', { class: 'back', href: `${base}directorio/`, onclick: (e: Event) => {
    if (!fromHere) return;
    e.preventDefault();
    history.back();
  } }, say('dir.back'));
}

/** The two halves of "Administrar": the sororas a board runs, and the Archivo. A board sees
    both; the Encargada del Archivo, only the Archivo. */
export function adminTabs(me: Me, current: 'sisters' | 'archive') {
  const tab = (key: string, path: string, here: boolean) =>
    h('a', { class: 'chip', href: `${base}${path}`, 'aria-current': here ? 'page' : undefined }, say(key));
  return h('nav', { class: 'tabs', 'aria-label': say('dir.admin.title') },
    isBoard(me) && tab('dir.admin.tab.sisters', 'directorio/administrar/', current === 'sisters'),
    tab('dir.admin.tab.archive', 'directorio/administrar/archivo/', current === 'archive'),
  );
}

/** Emails a sorora the way in: an invitation if she has never signed in, otherwise a sign-in
    link. The `invitar` function checks the caller may invite her before it sends anything. */
export async function invite(member: string) {
  const { data, error } = await db.functions.invoke('invitar', {
    body: { member, redirectTo: `${location.origin}${base}directorio/` },
  });
  if (error || !data?.sent) return toast(say('dir.admin.sendfail'));
  toast(say(data.sent === 'invite' ? 'dir.admin.invited' : 'dir.admin.linksent', { email: data.email }));
}

export async function signOut() {
  await db.auth.signOut();
  location.href = `${base}entrar/`;
}

export function initials(first: string, last: string) {
  return (first[0] + (last[0] ?? '')).toUpperCase();
}

/** A sister's photo, or her initials in a circle until she adds one. */
export function avatar(first: string, last: string, big = false, photo?: string) {
  const cls = big ? 'avatar big' : 'avatar';
  if (photo) return h('img', { class: cls, src: photo, alt: '', loading: 'lazy', decoding: 'async' });
  let n = 0;
  for (const c of first + last) n = (n * 31 + c.charCodeAt(0)) % 360;
  return h('span', { class: cls, style: `--hue:${n}`, 'aria-hidden': 'true' }, initials(first, last));
}

/* Photos live in a private bucket, one '<member id>.jpg' each. A page asks for short-lived
   links to the ones it shows. */
export const photoPath = (id: string) => `${id}.jpg`;
export async function photoUrls(rows: { id: string; photo_at: string | null }[]): Promise<Map<string, string>> {
  const withPhoto = rows.filter((r) => r.photo_at);
  if (!withPhoto.length) return new Map();
  const { data } = await db.storage.from('fotos').createSignedUrls(withPhoto.map((r) => photoPath(r.id)), 60 * 60);
  const urls = new Map<string, string>();
  (data ?? []).forEach((d, i) => d.signedUrl && urls.set(withPhoto[i].id, d.signedUrl));
  return urls;
}

/** A phone photo, cropped to a centred square and shrunk to a small JPEG (about 100 KB). */
export async function squareJpeg(file: File, size = 640): Promise<Blob> {
  const img = await createImageBitmap(file);
  const side = Math.min(img.width, img.height);
  const out = Math.min(size, side);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = out;
  canvas.getContext('2d')!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, out, out);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('photo'))), 'image/jpeg', 0.85),
  );
}

export function showPhone(p: string) {
  const d = p.replace(/\D/g, '').slice(-10);
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : p;
}

/** A service_history entry's years: '2018–2019', '2018–presente' while it's still going (ended
    is null), or just '2018' when it started and ended the same year. */
export function yearRange(started: number, ended: number | null) {
  return ended === started ? String(started) : `${started}–${ended ?? say('dir.year.present')}`;
}

export function showDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(lang === 'es' ? 'es-PR' : 'en-US', { day: 'numeric', month: 'long' });
}

export const app = () => document.getElementById('app')!;
/** Puts a page on screen: whatever parts it has, skipping the ones it doesn't. */
export function show(...parts: Child[]) {
  app().replaceChildren(...parts.filter((p): p is Node | string => Boolean(p)));
}

export function fail(message = say('dir.error')) {
  app().replaceChildren(h('p', { class: 'notice error', role: 'alert' }, message));
}

let toastTimer = 0;
export function toast(message: string) {
  const el = document.getElementById('toast')!;
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (el.hidden = true), 4000);
}

/** Runs a page, and shows a plain error instead of a blank screen if anything goes wrong. */
export function run(page: () => Promise<void>) {
  page().catch((e) => {
    if (e?.message === 'not signed in' || e?.message === 'not a member') return;
    console.error(e);
    fail(e?.message && /[áéíóúñ]|directiva|hermana/i.test(e.message) ? e.message : undefined);
  });
}
