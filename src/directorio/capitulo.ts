/* /directorio/capitulo/?id=…: a chapter or Zona's own page — its history, current board, its
   sororas today (activas, then inactivas), its Wall of Sororas (every sorora initiated there, by
   the five-year span she was initiated in), past presidents, past resident members and its
   recognitions. Names come from directory(), the same call every other page uses, so a sorora
   sees every name here regardless of whose board she's on. */
import { app, avatar, backLink, base, db, groupLetter, h, header, icon, keepsArchive, photoUrls, plural, run, say, show, signedIn, yearRange } from './app';

type Sister = {
  id: string; first_name: string; last_name: string; group_id: string | null; status: string; position: string | null;
  pledge_class: string | null; pledge_chapter: string | null; photo_at: string | null;
};
/** One line of a roll: a sorora in the directory, or the name the archive recorded. */
type Entry = { memberId: string | null; name: string | null; years: string };

/** How many of today's sisters the page shows before it sends her to the full list. */
const FACES_TODAY = 12;

const pledgeYear = (pledgeClass: string | null): number | null => {
  const m = pledgeClass?.match(/\d{4}/);
  return m ? Number(m[0]) : null;
};

run(async () => {
  const me = await signedIn();
  const id = new URLSearchParams(location.search).get('id');
  header(me, id === me.group_id ? 'chapter' : 'none');
  const back = backLink();

  const [{ data: all, error: groupsErr }, { data: admins, error: adminsErr }, { data: service, error: serviceErr }, { data: honors, error: honorsErr }, { data: sisters, error: sistersErr }] =
    await Promise.all([
      db.from('groups').select('*'),
      db.from('admins').select('member_id').eq('group_id', id),
      db.from('service_history').select('member_id, name, kind, label, started, ended').eq('group_id', id).order('started'),
      db.from('awards').select('member_id, name, award, year').eq('group_id', id).order('year'),
      db.rpc('directory'),
    ]);
  if (groupsErr) throw groupsErr;
  const group = (all ?? []).find((g) => g.id === id);
  if (!group) return app().replaceChildren(back, h('p', { class: 'notice' }, say('dir.capitulo.notfound')));
  if (adminsErr) throw adminsErr;
  if (serviceErr) throw serviceErr;
  if (honorsErr) throw honorsErr;
  if (sistersErr) throw sistersErr;

  document.title = `${group.name} | Eta Gamma Delta`;
  const everyone = sisters as Sister[];
  const byId = new Map(everyone.map((s) => [s.id, s]));
  const photos = await photoUrls(everyone);
  const profile = (memberId: string) => `${base}directorio/hermana/?id=${memberId}`;

  const personCard = (s: Sister, note?: string | null) =>
    h('li', {},
      h('a', { class: 'card person', href: profile(s.id) },
        avatar(s.first_name, s.last_name, false, photos.get(s.id)),
        h('span', { class: 'who' }, h('strong', {}, `${s.first_name} ${s.last_name}`), note && h('span', { class: 'muted small' }, note)),
      ),
    );
  // A wall of faces: her photo or initials, her name, and one short line under it.
  const faces = (list: Sister[], note: (s: Sister) => string | null | undefined) =>
    h('ul', { class: 'faces' }, ...list.map((s) =>
      h('li', {}, h('a', { class: 'face', href: profile(s.id) },
        avatar(s.first_name, s.last_name, false, photos.get(s.id)),
        h('span', { class: 'cap' }, h('strong', {}, `${s.first_name} ${s.last_name}`), note(s) && h('small', {}, note(s))),
      )),
    ));
  // A roll of names with their years: past presidents, past resident members.
  const roll = (entries: Entry[]) =>
    h('ol', { class: 'roll' }, ...entries.map((e) => {
      const s = e.memberId ? byId.get(e.memberId) : undefined;
      return h('li', {},
        s ? avatar(s.first_name, s.last_name, false, photos.get(s.id)) : h('span', { class: 'avatar', 'aria-hidden': 'true' }),
        s ? h('a', { href: profile(s.id) }, `${s.first_name} ${s.last_name}`) : h('span', {}, e.name ?? say('dir.profile.notfound')),
        h('span', { class: 'year' }, e.years),
      );
    }));

  const positions = (service ?? []).filter((r) => r.kind === 'position');
  const entry = (r: { member_id: string | null; name: string | null; started: number; ended: number | null }): Entry =>
    ({ memberId: r.member_id, name: r.name, years: yearRange(r.started, r.ended) });
  const presidents: Entry[] = positions.filter((r) => r.label === 'Presidenta').map(entry);
  const residents: Entry[] = positions.filter((r) => r.label === 'Miembro Residente').map(entry);
  // Its recognitions by name: Sorora del Año first, then the others in the order each was first given.
  type Honor = { member_id: string | null; name: string | null; year: number };
  const honorees = new Map<string, Honor[]>();
  for (const r of (honors ?? []).filter((r) => (r.member_id ? byId.has(r.member_id) : r.name))) honorees.set(r.award, [...(honorees.get(r.award) ?? []), r]);
  const awardNames = [...honorees.keys()].sort((a, b) => Number(b === 'Sorora del Año') - Number(a === 'Sorora del Año'));
  const honorList = (name: string) =>
    h('ul', { class: 'honors' }, ...honorees.get(name)!.map((r) => {
      const s = r.member_id ? byId.get(r.member_id) : undefined;
      const inside = [
        icon('star'),
        s ? avatar(s.first_name, s.last_name, false, photos.get(s.id)) : h('span', { class: 'avatar', 'aria-hidden': 'true' }),
        h('span', { class: 'txt' }, h('span', { class: 'year' }, String(r.year)), h('strong', {}, s ? `${s.first_name} ${s.last_name}` : r.name)),
      ];
      return h('li', {}, s ? h('a', { class: 'honor', href: profile(s.id) }, ...inside) : h('div', { class: 'honor' }, ...inside));
    }));

  const boardIds = new Set((admins ?? []).map((a) => a.member_id));
  const board = everyone.filter((s) => boardIds.has(s.id));
  // Her chapter or Zona keeps every sorora: the activas first, the inactivas under their own heading.
  const today = everyone.filter((s) => s.group_id === id && s.status === 'activa');
  const inactive = everyone.filter((s) => s.group_id === id && s.status === 'inactiva');

  // Wall of Sisters: everyone who pledged into this chapter or Zona, by the five-year span
  // (counted from its founding) she pledged in.
  const founded: number | null = group.founded_year;
  const pledged = everyone
    .map((s) => ({ s, year: pledgeYear(s.pledge_class) }))
    .filter((p): p is { s: Sister; year: number } => p.s.pledge_chapter === id && p.year !== null);
  const cohortOf = (year: number) => {
    const start = founded ? founded + Math.floor((year - founded) / 5) * 5 : Math.floor(year / 5) * 5;
    return `${start}–${start + 4}`;
  };
  const cohorts = new Map<string, Sister[]>();
  for (const { s, year } of pledged) {
    const key = cohortOf(year);
    if (!cohorts.has(key)) cohorts.set(key, []);
    cohorts.get(key)!.push(s);
  }
  const cohortKeys = [...cohorts.keys()].sort();

  const zona = group.kind === 'zona';
  const stat = (n: number, key: string) => n > 0 && h('li', {}, h('strong', {}, String(n)), h('span', {}, plural(key, n)));
  const hero = h('header', { class: 'dir-hero' },
    h('span', { class: 'watermark letter-mark', 'aria-hidden': 'true' }, groupLetter(group.name)),
    h('span', { class: zona ? 'letter zona' : 'letter', 'aria-hidden': 'true' }, groupLetter(group.name)),
    h('p', { class: 'eyebrow' }, [say(`dir.capitulo.kind.${zona ? 'zona' : 'activo'}`), founded && say('dir.capitulo.since', { year: founded })].filter(Boolean).join(' · ')),
    h('h1', {}, group.name),
    h('p', { class: 'hero-lead' }, group.place),
    group.history && h('p', { class: 'bio' }, group.history),
    h('ul', { class: 'stats' },
      stat(today.length, 'dir.list.stat.sisters'),
      stat(pledged.length, 'dir.capitulo.stat.pledged'),
      stat(presidents.length, 'dir.capitulo.stat.presidents'),
    ),
  );

  // Each part of the page, and a chip up top that jumps to it. A part with nothing to show
  // yet stays off the page.
  const part = (anchor: string, title: string, show: boolean, body: () => HTMLElement, aside?: HTMLElement | false) =>
    show && { anchor, title, el: h('section', { class: 'dir-section', id: anchor },
      aside ? h('div', { class: 'section-head' }, h('h2', {}, title), aside) : h('h2', {}, title),
      body(),
    ) };
  const parts = [
    part('directiva', say('dir.capitulo.board'), true, () =>
      board.length
        ? h('ul', { class: 'cards' }, ...board.map((s) => personCard(s, s.position)))
        : h('p', { class: 'muted small' }, say('dir.capitulo.board.none'))),
    part('hoy', say('dir.capitulo.today'), today.length > 0, () => faces(today.slice(0, FACES_TODAY), (s) => s.position ?? s.pledge_class),
      today.length > FACES_TODAY && h('a', { class: 'more', href: `${base}directorio/?g=${group.id}#hermanas` }, say('dir.capitulo.today.all', { n: today.length }), icon('right'))),
    part('inactivas', say('dir.capitulo.inactive'), inactive.length > 0, () => faces(inactive, (s) => s.pledge_class)),
    part('promociones', say('dir.capitulo.cohorts'), cohortKeys.length > 0, () =>
      h('div', { class: 'cohorts' }, ...cohortKeys.map((key) =>
        h('div', { class: 'cohort' },
          h('h3', {}, key, h('span', { class: 'n' }, String(cohorts.get(key)!.length))),
          faces(cohorts.get(key)!, (s) => s.pledge_class),
        )))),
    part('presidentas', say('dir.capitulo.presidents'), presidents.length > 0, () => h('div', { class: 'panel' }, roll(presidents))),
    part('residentes', say('dir.capitulo.residents'), residents.length > 0, () => h('div', { class: 'panel' }, roll(residents))),
    // One kind of recognition goes under its own name; several, each under its name.
    part('reconocimientos', awardNames.length === 1 ? awardNames[0] : say('dir.titles.award'), awardNames.length > 0, () =>
      awardNames.length === 1
        ? honorList(awardNames[0])
        : h('div', { class: 'awards' }, ...awardNames.map((name) =>
            h('div', { class: 'award' }, h('h3', {}, name, h('span', { class: 'n' }, String(honorees.get(name)!.length))), honorList(name))))),
  ].filter((p): p is { anchor: string; title: string; el: HTMLElement } => Boolean(p));
  const el = (anchor: string) => parts.find((p) => p.anchor === anchor)?.el;
  const archive = ['promociones', 'presidentas', 'residentes', 'reconocimientos'].some(el);

  show(
    back,
    hero,
    parts.length > 2 && h('nav', { class: 'jump', 'aria-label': group.name }, ...parts.map((p) => h('a', { class: 'chip', href: `#${p.anchor}` }, p.title))),
    el('directiva'),
    el('hoy'),
    el('inactivas'),
    el('promociones'),
    // Past presidents and past resident members read side by side where there's room.
    el('presidentas') && el('residentes') ? h('div', { class: 'duo' }, el('presidentas'), el('residentes')) : (el('presidentas') ?? el('residentes')),
    el('reconocimientos'),
    !archive && h('p', { class: 'notice' }, say('dir.capitulo.archive.none', { name: group.name })),
    // The Directiva General and its Encargada del Archivo keep this archive, from each sorora's profile.
    keepsArchive(me) && h('p', { class: 'muted small keep' }, say('dir.capitulo.keep')),
  );
});
