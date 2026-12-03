/* /directorio/capitulo/?id=…: a chapter or Zona's own page — its history, current board, Wall
   of Sisters (every sister grouped by the five-year span she pledged in), past presidents, past
   resident members and Sorora del Año. Names come from directory(), the same call every other
   page uses, so a sister sees every name here regardless of whose board she's on. */
import { app, avatar, base, db, groupLetter, h, header, photoUrls, run, say, signedIn, yearRange } from './app';

type Sister = {
  id: string; first_name: string; last_name: string; position: string | null;
  pledge_class: string | null; pledge_chapter: string | null; photo_at: string | null;
};
type Entry = { memberId: string; years: string };

const pledgeYear = (pledgeClass: string | null): number | null => {
  const m = pledgeClass?.match(/\d{4}/);
  return m ? Number(m[0]) : null;
};

run(async () => {
  const me = await signedIn();
  header(me, 'none');
  const id = new URLSearchParams(location.search).get('id');
  const back = h('a', { class: 'back', href: `${base}directorio/` }, say('dir.profile.back'));

  const [{ data: all, error: groupsErr }, { data: admins, error: adminsErr }, { data: service, error: serviceErr }, { data: honors, error: honorsErr }, { data: sisters, error: sistersErr }] =
    await Promise.all([
      db.from('groups').select('*'),
      db.from('admins').select('member_id').eq('group_id', id),
      db.from('service_history').select('member_id, kind, label, started, ended').eq('group_id', id).order('started'),
      db.from('awards').select('member_id, year').eq('group_id', id).order('year'),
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

  const nameLink = (memberId: string) => {
    const s = byId.get(memberId);
    return s ? h('a', { href: `${base}directorio/hermana/?id=${memberId}` }, `${s.first_name} ${s.last_name}`) : say('dir.profile.notfound');
  };
  const timeline = (entries: Entry[], emptyKey: string) =>
    entries.length
      ? h('ol', { class: 'timeline' }, ...entries.map((e) => h('li', {}, h('span', { class: 'year' }, e.years), h('span', {}, nameLink(e.memberId)))))
      : h('p', { class: 'muted small' }, say(emptyKey));

  const personCard = (s: Sister, note?: string | null) =>
    h('li', {},
      h('a', { class: 'card person', href: `${base}directorio/hermana/?id=${s.id}` },
        avatar(s.first_name, s.last_name, false, photos.get(s.id)),
        h('span', { class: 'who' }, h('strong', {}, `${s.first_name} ${s.last_name}`), note && h('span', { class: 'muted small' }, note)),
      ),
    );
  const cardGrid = (list: Sister[], note: (s: Sister) => string | null | undefined, emptyKey: string) =>
    list.length ? h('ul', { class: 'cards' }, ...list.map((s) => personCard(s, note(s)))) : h('p', { class: 'muted small' }, say(emptyKey));

  const positions = (service ?? []).filter((r) => r.kind === 'position');
  const presidents: Entry[] = positions.filter((r) => r.label === 'Presidenta').map((r) => ({ memberId: r.member_id, years: yearRange(r.started, r.ended) }));
  const residents: Entry[] = positions.filter((r) => r.label === 'Miembro Residente').map((r) => ({ memberId: r.member_id, years: yearRange(r.started, r.ended) }));
  const honorEntries: Entry[] = (honors ?? []).map((r) => ({ memberId: r.member_id, years: String(r.year) }));

  const boardIds = new Set((admins ?? []).map((a) => a.member_id));
  const board = everyone.filter((s) => boardIds.has(s.id));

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

  app().replaceChildren(
    back,
    h('div', { class: 'chapter-hero' },
      h('span', { class: 'letter', 'aria-hidden': 'true' }, groupLetter(group.name)),
      h('h1', {}, group.name),
      h('p', { class: 'lead' }, [group.place, founded && say('dir.capitulo.since', { year: founded })].filter(Boolean).join(' · ')),
      group.history && h('p', { class: 'bio' }, group.history),
    ),

    h('div', { class: 'dir-section' },
      h('h2', {}, say('dir.capitulo.board')),
      cardGrid(board, (s) => s.position, 'dir.capitulo.board.none'),
    ),

    h('div', { class: 'dir-section' },
      h('h2', {}, say('dir.capitulo.cohorts')),
      cohortKeys.length
        ? h('div', { class: 'stack' }, ...cohortKeys.map((key) => h('div', { class: 'cohort' }, h('h3', {}, key), cardGrid(cohorts.get(key)!, (s) => s.pledge_class, 'dir.capitulo.cohorts.none'))))
        : h('p', { class: 'muted small' }, say('dir.capitulo.cohorts.none')),
    ),

    h('div', { class: 'dir-section' },
      h('h2', {}, say('dir.capitulo.presidents')),
      h('div', { class: 'panel' }, timeline(presidents, 'dir.capitulo.presidents.none')),
    ),

    h('div', { class: 'dir-section' },
      h('h2', {}, say('dir.capitulo.residents')),
      h('div', { class: 'panel' }, timeline(residents, 'dir.capitulo.residents.none')),
    ),

    h('div', { class: 'dir-section' },
      h('h2', {}, say('dir.capitulo.awards')),
      h('div', { class: 'panel' }, timeline(honorEntries, 'dir.capitulo.awards.none')),
    ),
  );
});
