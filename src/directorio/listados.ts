/* /directorio/listados/: the whole Eta's lists, as the Archivo Histórico keeps them. The
   Directiva General's past presidents; the Cuadro de Honor (the three medals instituted in 1959),
   with the sororas who hold more than one; every other recognition the whole sorority gives, by
   year; and the Capítulo Eterno.

   An entry names a sorora in the directory, and links to her profile, or it is the name the
   archive recorded for one who isn't in it (the lists go back to 1944). A recorded name is shown
   as recorded and never guessed onto a profile: two sororas decades apart can share a name. The
   Directiva General and the Encargada del Archivo add and remove entries here; the database
   refuses anyone else. */
import { avatar, base, db, groupName, groups, h, header, icon, keepsArchive, photoUrls, plural, run, say, show, signedIn, titles, toast, yearRange } from './app';

/** The Cuadro de Honor, in the order the Eta names its medals. These titles are fixed. */
const CUADRO = ['Medalla de Excelencia', 'Medalla de Honor', 'Medalla de Servicios Distinguidos'];
/** The Directiva General's president: the fixed title, and the plain one older entries may use. */
const PRESIDENTA = ['Presidenta General', 'Presidenta'];
/** The "list" a past president is added to, beside the recognitions. */
const PAST = 'expresidentas';
/** The list and year the archive last added to: she often copies a whole year, or a whole list, at once. */
const recent = { list: PAST, year: '' };

type Sister = {
  id: string; first_name: string; last_name: string; group_id: string | null; status: string;
  pledge_class: string | null; pledge_chapter: string | null; photo_at: string | null;
};
type Past = { id: string; member_id: string | null; name: string | null; label: string; started: number; ended: number | null };
type Medal = { id: string; member_id: string | null; name: string | null; award: string; year: number };

/** A name as the archive compares it: without accents, case, nicknames in quotes or punctuation. */
const norm = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/["“”][^"“”]*["“”]/g, ' ').replace(/[^a-zñ0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const full = (s: Sister) => `${s.first_name} ${s.last_name}`;
/** "Medalla de Honor" → "Honor": the short name beside a sorora's other medals. */
const short = (award: string) => award.replace(/^Medalla (de )?/, '');

run(async () => {
  const me = await signedIn();
  header(me, 'lists');
  await draw(keepsArchive(me));
});

/** Loads every list and draws the page; again after the archive changes one. */
async function draw(archive: boolean, focus?: string) {
  const [all, names, { data: past, error: pastErr }, { data: medals, error: medalsErr }, { data: sisters, error: sistersErr }] = await Promise.all([
    groups(),
    titles(),
    db.from('service_history').select('id, member_id, name, label, started, ended').is('group_id', null).eq('kind', 'position').in('label', PRESIDENTA).order('started'),
    db.from('awards').select('id, member_id, name, award, year').is('group_id', null).order('year', { ascending: false }),
    db.rpc('directory'),
  ]);
  if (pastErr) throw pastErr;
  if (medalsErr) throw medalsErr;
  if (sistersErr) throw sistersErr;

  const everyone = sisters as Sister[];
  const byId = new Map(everyone.map((s) => [s.id, s]));
  const byName = new Map<string, Sister[]>();
  for (const s of everyone) byName.set(norm(full(s)), [...(byName.get(norm(full(s))) ?? []), s]);
  /** The sorora an entry names, when she is in the directory. */
  const who = (r: { member_id: string | null }) => (r.member_id ? byId.get(r.member_id) : undefined);
  const shown = (r: { member_id: string | null; name: string | null }) => {
    const s = who(r);
    return s ? full(s) : r.name ?? '';
  };
  const eterno = everyone.filter((s) => s.status === 'eterna');
  const photos = await photoUrls(everyone.filter((s) => s.photo_at));
  const profile = (id: string) => `${base}directorio/hermana/?id=${id}`;

  const pastRows = (past ?? []) as Past[];
  const medalRows = (medals ?? []) as Medal[];
  // Every recognition the whole sorority gives: the Cuadro de Honor's three, then the others in
  // the order the archive lists them.
  const awardNames = [...new Set([
    ...CUADRO,
    ...names.filter((t) => t.kind === 'award' && t.group_id === null).map((t) => t.label),
    ...medalRows.map((r) => r.award),
  ])];
  const others = awardNames.filter((a) => !CUADRO.includes(a) && medalRows.some((r) => r.award === a));

  /** Takes an entry off a list, after she says yes. */
  const removeButton = (what: string, list: string, drop: () => PromiseLike<{ data: unknown[] | null; error: unknown }>) =>
    archive && h('button', { type: 'button', class: 'title-remove', title: say('dir.path.remove'), 'aria-label': `${say('dir.path.remove')}: ${what}`,
      onclick: async () => {
        if (!confirm(say('dir.lists.remove.confirm', { name: what, list }))) return;
        const { data, error } = await drop();
        if (error || !data?.length) return toast(say('dir.error'));
        toast(say('dir.lists.removed', { name: what, list }));
        await draw(archive, 'lists-search');
      } }, icon('close'));

  /** A sorora's face (or her initials) and her name, linked to her profile when she has one. */
  const person = (r: { member_id: string | null; name: string | null }) => {
    const s = who(r);
    if (s) return [avatar(s.first_name, s.last_name, false, photos.get(s.id)), h('a', { href: profile(s.id) }, full(s))];
    const words = (r.name ?? '').replace(/["“”][^"“”]*["“”]/g, ' ').trim().split(/\s+/);
    return [avatar(words[0] ?? '', words.length > 1 ? words[words.length - 1] : ''), h('span', {}, r.name)];
  };

  // Past presidents of the Directiva General, oldest first.
  const presidents = h('ol', { class: 'roll' }, ...pastRows.map((r) =>
    h('li', { 'data-name': norm(shown(r)) },
      ...person(r),
      h('span', { class: 'year' }, yearRange(r.started, r.ended)),
      removeButton(shown(r), say('dir.lists.presidents'), () => db.from('service_history').delete().eq('id', r.id).select('id')),
    )));

  /** One recognition's list, newest first. */
  const medalList = (award: string) =>
    h('ul', { class: 'honors' }, ...medalRows.filter((r) => r.award === award).map((r) => {
      const s = who(r);
      const inside = [
        icon('star'),
        person(r)[0],
        h('span', { class: 'txt' }, h('span', { class: 'year' }, String(r.year)), h('strong', {}, shown(r))),
      ];
      return h('li', { 'data-name': norm(shown(r)) },
        s ? h('a', { class: 'honor', href: profile(s.id) }, ...inside) : h('div', { class: 'honor' }, ...inside),
        removeButton(shown(r), award, () => db.from('awards').delete().eq('id', r.id).select('id')),
      );
    }));

  // The Cuadro de Honor by sorora: who holds two of the three medals, or all three. A recorded
  // name is the same sorora wherever the archive wrote it the same way.
  const holders = new Map<string, { r: Medal; medals: Medal[] }>();
  for (const r of medalRows.filter((m) => CUADRO.includes(m.award))) {
    const s = who(r);
    const key = s ? `m:${s.id}` : `n:${norm(r.name ?? '')}`;
    const got = holders.get(key) ?? { r, medals: [] };
    got.medals.push(r);
    holders.set(key, got);
  }
  const kinds = (medals: Medal[]) => new Set(medals.map((m) => m.award)).size;
  const byCount = (n: number) => [...holders.values()].filter((x) => kinds(x.medals) === n)
    .sort((a, b) => shown(a.r).localeCompare(shown(b.r), 'es'));
  const holderList = (list: { r: Medal; medals: Medal[] }[]) =>
    h('ul', { class: 'cards' }, ...list.map(({ r, medals }) => {
      const s = who(r);
      const line = CUADRO.flatMap((a) => medals.filter((m) => m.award === a).map((m) => `${short(a)} ${m.year}`)).join(' · ');
      const inside = [person(r)[0], h('span', { class: 'who' }, h('strong', {}, shown(r)), h('span', { class: 'muted small' }, line))];
      return h('li', { 'data-name': norm(shown(r)) }, s ? h('a', { class: 'card person', href: profile(s.id) }, ...inside) : h('div', { class: 'card person' }, ...inside));
    }));
  const three = byCount(3);
  const two = byCount(2);

  // The Capítulo Eterno, by surname. A record the archive made (no chapter or Zona on record) is
  // the archive's to take off; a sorora who has a chapter or Zona keeps her profile there.
  const eternoList = h('ul', { class: 'eterno' }, ...[...eterno]
    .sort((a, b) => `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`, 'es'))
    .map((s) => h('li', { 'data-name': norm(full(s)) },
      h('a', { href: profile(s.id) }, h('strong', {}, `${s.last_name}, ${s.first_name}`),
        (s.pledge_chapter || s.pledge_class) && h('span', { class: 'muted small' }, [s.pledge_chapter && groupName(all, s.pledge_chapter), s.pledge_class].filter(Boolean).join(' · '))),
      s.group_id === null && removeButton(full(s), say('dir.status.eterna'), () => db.from('members').delete().eq('id', s.id).select('id')),
    )));

  const medalCount = medalRows.length;
  const stat = (n: number, key: string) => n > 0 && h('li', {}, h('strong', {}, String(n)), h('span', {}, plural(key, n)));
  const hero = h('header', { class: 'dir-hero' },
    h('span', { class: 'watermark letter-mark', 'aria-hidden': 'true' }, 'ΗΓΔ'),
    h('p', { class: 'eyebrow' }, say('dir.lists.eyebrow')),
    h('h1', {}, say('dir.lists.title')),
    h('p', { class: 'hero-lead' }, say('dir.lists.lead')),
    h('ul', { class: 'stats' },
      stat(pastRows.length, 'dir.lists.stat.presidents'),
      stat(medalCount, 'dir.lists.stat.medals'),
      stat(eterno.length, 'dir.lists.stat.eterno'),
    ),
  );

  /** One list on the page, and the chip up top that jumps to it. An empty one stays off the page. */
  const part = (anchor: string, title: string, show: boolean, ...body: (HTMLElement | false)[]) =>
    show && { anchor, title, el: h('section', { class: 'dir-section', id: anchor, 'data-list': '' }, h('h2', {}, title), ...body) };
  const parts = [
    part('expresidentas', say('dir.lists.presidents'), pastRows.length > 0, h('div', { class: 'panel' }, presidents)),
    part('cuadro', say('dir.lists.cuadro'), CUADRO.some((a) => medalRows.some((r) => r.award === a)),
      h('p', { class: 'muted' }, say('dir.lists.cuadro.lead')),
      three.length > 0 && h('h3', {}, say('dir.lists.cuadro.three'), h('span', { class: 'n' }, String(three.length))),
      three.length > 0 && holderList(three),
      two.length > 0 && h('h3', {}, say('dir.lists.cuadro.two'), h('span', { class: 'n' }, String(two.length))),
      two.length > 0 && holderList(two),
      h('div', { class: 'awards' }, ...CUADRO.filter((a) => medalRows.some((r) => r.award === a)).map((a) =>
        h('div', { class: 'award' }, h('h3', {}, a, h('span', { class: 'n' }, String(medalRows.filter((r) => r.award === a).length))), medalList(a)))),
    ),
    ...others.map((a, i) => part(`reconocimiento-${i + 1}`, a, true, medalList(a))),
    part('eterno', say('dir.status.eterna'), eterno.length > 0, h('p', { class: 'muted' }, say('dir.lists.eterno.lead')), eternoList),
  ].filter((p): p is { anchor: string; title: string; el: HTMLElement } => Boolean(p));

  // A name typed here shows only the entries that have it, in every list.
  const search = h('input', { id: 'lists-search', type: 'search', placeholder: say('dir.lists.search'), 'aria-label': say('dir.lists.search'), autocomplete: 'off' }) as HTMLInputElement;
  const none = h('p', { class: 'notice', hidden: true }, say('dir.lists.none'));
  search.addEventListener('input', () => {
    const q = norm(search.value);
    let any = false;
    for (const p of parts) {
      let here = false;
      for (const li of p.el.querySelectorAll<HTMLElement>('[data-name]')) {
        const match = !q || li.dataset.name!.includes(q);
        li.hidden = !match;
        here ||= match;
      }
      // The Cuadro de Honor's headings go with their lists.
      for (const h3 of p.el.querySelectorAll<HTMLElement>('h3')) {
        const list = h3.nextElementSibling;
        if (list) h3.hidden = q !== '' && ![...list.querySelectorAll<HTMLElement>('[data-name]')].some((li) => !li.hidden);
      }
      p.el.hidden = !here;
      any ||= here;
    }
    none.hidden = any || parts.length === 0;
  });

  show(
    hero,
    parts.length > 0 && h('div', { class: 'search lists-search' }, search),
    parts.length > 2 && h('nav', { class: 'jump', 'aria-label': say('dir.lists.title') }, ...parts.map((p) => h('a', { class: 'chip', href: `#${p.anchor}` }, p.title))),
    // The archive's forms come before the lists, which run to hundreds of names. Closed until she opens them.
    archive && addTools(Boolean(focus)),
    none,
    ...parts.map((p) => p.el),
    parts.length === 0 && h('p', { class: 'notice' }, say('dir.lists.nothing')),
  );
  if (focus) document.getElementById(focus)?.focus();

  /** The archive's two forms: a name on a list, and a sorora of the Capítulo Eterno who isn't in the directory. */
  function addTools(open: boolean) {
    const list = h('select', { id: 'list-which', required: true },
      h('option', { value: PAST }, say('dir.lists.presidents')),
      ...awardNames.map((a) => h('option', { value: a }, a)),
    ) as HTMLSelectElement;
    // Her name, as the archive has it; the directory's names are offered as she types.
    const name = h('input', { id: 'list-name', type: 'text', maxlength: 120, required: true, autocomplete: 'off', list: 'list-names' }) as HTMLInputElement;
    const known = h('datalist', { id: 'list-names' }, ...everyone.filter((s) => s.status !== 'eterna' || s.group_id !== null)
      .map((s) => h('option', { value: full(s) }, s.group_id ? groupName(all, s.group_id) : say('dir.status.eterna'))));
    const from = h('input', { id: 'list-from', type: 'number', inputmode: 'numeric', min: 1928, max: 2100, required: true }) as HTMLInputElement;
    const to = h('input', { id: 'list-to', type: 'number', inputmode: 'numeric', min: 1928, max: 2100 }) as HTMLInputElement;
    const fromLabel = h('label', { for: from.id }, say('dir.path.from'));
    const toField = h('div', { class: 'field year' }, h('label', { for: to.id }, say('dir.path.to')), to);
    const pick = () => {
      const presidency = list.value === PAST;
      fromLabel.textContent = say(presidency ? 'dir.path.from' : 'dir.path.year');
      toField.hidden = !presidency;
    };
    list.value = recent.list;
    from.value = recent.year;
    list.addEventListener('change', pick);
    pick();
    const save = h('button', { type: 'submit', class: 'button' }, icon('plus'), say('dir.path.add')) as HTMLButtonElement;

    const addEntry = h('form', { class: 'card stack list-add', onsubmit: async (e: Event) => {
      e.preventDefault();
      const typed = name.value.trim().replace(/\s+/g, ' ');
      const same = byName.get(norm(typed));
      // Her profile when the name is exactly one sorora's in the directory; otherwise the name as typed.
      const member_id = same?.length === 1 ? same[0].id : null;
      const recorded = member_id ? null : typed;
      const year = Number(from.value);
      const until = to.value ? Number(to.value) : null;
      const presidency = list.value === PAST;
      if (presidency && until !== null && until < year) return toast(say('dir.path.years'));
      save.disabled = true;
      const { error } = presidency
        ? await db.from('service_history').insert({ member_id, name: recorded, group_id: null, kind: 'position', label: 'Presidenta General', started: year, ended: until })
        : await db.from('awards').insert({ member_id, name: recorded, group_id: null, award: list.value, year });
      save.disabled = false;
      if (error) return toast(say(error.code === '23505' ? 'dir.lists.exists' : 'dir.error'));
      Object.assign(recent, { list: list.value, year: from.value });
      toast(say('dir.lists.added', { name: typed, list: presidency ? say('dir.lists.presidents') : list.value }));
      await draw(archive, name.id);
    } },
      h('div', { class: 'field' }, h('label', { for: list.id }, say('dir.lists.add.list')), list),
      h('div', { class: 'field' }, h('label', { for: name.id }, say('dir.lists.add.name')), name, known),
      h('div', { class: 'years' }, h('div', { class: 'field year' }, fromLabel, from), toField),
      save,
    );

    const first = h('input', { id: 'eterno-first', type: 'text', maxlength: 80, required: true, autocomplete: 'off' }) as HTMLInputElement;
    const last = h('input', { id: 'eterno-last', type: 'text', maxlength: 80, required: true, autocomplete: 'off' }) as HTMLInputElement;
    const chapter = h('select', { id: 'eterno-chapter' },
      h('option', { value: '' }, say('dir.lists.unknown')),
      ...all.filter((g) => g.kind === 'activo').map((g) => h('option', { value: g.id }, g.name)),
    ) as HTMLSelectElement;
    const keep = h('button', { type: 'submit', class: 'button' }, icon('plus'), say('dir.path.add')) as HTMLButtonElement;
    const addEterno = h('form', { class: 'card stack list-add', onsubmit: async (e: Event) => {
      e.preventDefault();
      const row = {
        first_name: first.value.trim().replace(/\s+/g, ' '),
        last_name: last.value.trim().replace(/\s+/g, ' '),
        group_id: null, status: 'eterna', pledge_chapter: chapter.value || null,
      };
      keep.disabled = true;
      const { error } = await db.from('members').insert(row);
      keep.disabled = false;
      if (error) return toast(say('dir.error'));
      toast(say('dir.lists.eterno.added', { name: `${row.first_name} ${row.last_name}` }));
      await draw(archive, first.id);
    } },
      h('h3', {}, say('dir.lists.eterno.add')),
      h('p', { class: 'muted small' }, say('dir.lists.eterno.note')),
      h('div', { class: 'form-grid' },
        h('div', { class: 'field' }, h('label', { for: first.id }, say('dir.f.first_name')), first),
        h('div', { class: 'field' }, h('label', { for: last.id }, say('dir.f.last_name')), last),
      ),
      h('div', { class: 'field' }, h('label', { for: chapter.id }, say('dir.f.pledge_chapter')), chapter),
      keep,
    );

    return h('details', { class: 'list-tools-box', id: 'anadir', open },
      h('summary', {}, icon('plus'), say('dir.lists.add.title')),
      h('p', { class: 'muted' }, say('dir.lists.add.lead')),
      h('div', { class: 'list-tools' }, addEntry, addEterno),
    );
  }
}
