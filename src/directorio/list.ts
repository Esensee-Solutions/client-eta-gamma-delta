/* /directorio/: every sister, with search and filters. One list for 50 or 3,000 sisters. */
import { app, avatar, base, db, groupLetter, groupName, groups, h, header, photoUrls, run, say, signedIn } from './app';

type Row = {
  id: string; first_name: string; last_name: string; group_id: string; status: string;
  pledge_class: string | null; position: string | null; major: string | null; city: string | null;
  employer: string | null; grad_year: number | null; is_me: boolean; photo_at: string | null;
};

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

run(async () => {
  const me = await signedIn();
  header(me, 'list');
  const [all, { data, error }, { data: general, error: generalErr }] = await Promise.all([
    groups(),
    db.rpc('directory'),
    db.from('admins').select('member_id').is('group_id', null),
  ]);
  if (error) throw error;
  if (generalErr) throw generalErr;
  const rows = data as Row[];
  const photos = await photoUrls(rows);

  // Every chapter and Zona has its own page: history, board, Wall of Sisters, past presidents
  // and residents, and Sorora del Año.
  const groupLinks = h('div', { class: 'dir-section' },
    h('h2', {}, say('dir.list.groups')),
    h('ul', { class: 'group-mini-list' }, ...all.map((g) =>
      h('li', {}, h('a', { class: 'group-mini', href: `${base}directorio/capitulo/?id=${g.id}` },
        h('span', { class: 'letter', 'aria-hidden': 'true' }, groupLetter(g.name)),
        h('span', {}, h('strong', {}, g.name), h('small', {}, g.place)),
      )),
    )),
  );

  // The Directiva General: the admins table rows with group_id null.
  const generalIds = new Set((general ?? []).map((a) => a.member_id));
  const generalBoard = rows.filter((r) => generalIds.has(r.id));
  const generalSection = generalBoard.length
    ? h('div', { class: 'dir-section general-panel' },
        h('h2', {}, say('dir.generalboard')),
        h('ul', { class: 'cards' }, ...generalBoard.map((r) =>
          h('li', {}, h('a', { class: 'card person', href: `${base}directorio/hermana/?id=${r.id}` },
            avatar(r.first_name, r.last_name, false, photos.get(r.id)),
            h('span', { class: 'who' }, h('strong', {}, `${r.first_name} ${r.last_name}`), r.position && h('span', { class: 'muted small' }, r.position)),
          )),
        )),
      )
    : null;

  const search = h('input', { type: 'search', id: 'q', placeholder: say('dir.list.search'), 'aria-label': say('dir.list.search') }) as HTMLInputElement;
  const group = h(
    'select',
    { id: 'g', 'aria-label': say('dir.f.group') },
    h('option', { value: '' }, say('dir.list.all')),
    ...all.map((g) => h('option', { value: g.id }, `${g.name} · ${g.place}`)),
  ) as HTMLSelectElement;
  let status = '';
  const chips = h(
    'div',
    { class: 'chips', role: 'group' },
    ...[['', 'dir.list.everyone'], ['activa', 'dir.list.activas'], ['alumna', 'dir.list.alumnas']].map(([value, key]) =>
      h('button', { type: 'button', class: 'chip', 'aria-pressed': String(value === ''), 'data-v': value, onclick: (e: Event) => {
        status = value;
        chips.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
        draw();
      } }, say(key)),
    ),
  );
  const count = h('p', { class: 'count', role: 'status' });
  const list = h('ul', { class: 'cards' });

  const card = (r: Row) =>
    h('li', {},
      h('a', { class: 'card person', href: `${base}directorio/hermana/?id=${r.id}` },
        avatar(r.first_name, r.last_name, false, photos.get(r.id)),
        h('span', { class: 'who' },
          h('strong', {}, `${r.first_name} ${r.last_name}`, r.is_me && h('span', { class: 'tag' }, say('dir.list.you'))),
          h('span', { class: 'pills' },
            h('span', { class: r.group_id.startsWith('zona-') ? 'pill zona' : 'pill' }, groupName(all, r.group_id)),
            r.position && h('span', { class: 'pill cargo' }, r.position),
          ),
          h('span', { class: 'muted' }, [r.pledge_class, r.status === 'alumna' ? r.employer : r.major, r.city].filter(Boolean).join(' · ')),
        ),
      ),
    );

  const draw = () => {
    const words = fold(search.value).split(/\s+/).filter(Boolean);
    const shown = rows.filter((r) => {
      if (group.value && r.group_id !== group.value) return false;
      if (status && r.status !== status) return false;
      const text = fold([r.first_name, r.last_name, r.pledge_class, r.major, r.city, r.employer, r.position, groupName(all, r.group_id), r.grad_year].join(' '));
      return words.every((w) => text.includes(w));
    });
    count.textContent = say('dir.list.count', { n: shown.length });
    list.replaceChildren(...(shown.length ? shown.map(card) : [h('li', { class: 'notice' }, say('dir.list.none'))]));
  };
  search.addEventListener('input', draw);
  group.addEventListener('change', draw);

  app().replaceChildren(
    h('h1', { class: 'page-title' }, say('dir.list.title')),
    groupLinks,
    generalSection,
    h('div', { class: 'filters' }, h('div', { class: 'search' }, search), group, chips),
    count,
    list,
  );
  draw();
});
