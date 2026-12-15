/* /directorio/: every sorora, with search and filters. One list for 50 or 3,000 sororas. Nobody
   leaves it: an inactiva is under her own filter, and the Capítulo Eterno under its own. */
import { app, avatar, base, db, groupLetter, groupName, groupPill, groups, h, header, icon, isZona, photoUrls, plural, run, say, signedIn, statusPill, type Group } from './app';

type Row = {
  id: string; first_name: string; last_name: string; group_id: string | null; status: string;
  pledge_class: string | null; position: string | null; major: string | null; city: string | null;
  employer: string | null; grad_year: number | null; is_me: boolean; photo_at: string | null;
};

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** From this many sisters on, the list gets a divider at each new letter of the last name. */
const DIVIDERS_FROM = 24;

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
  const living = rows.filter((r) => r.status !== 'eterna');
  const photos = await photoUrls(rows);
  const chapters = all.filter((g) => g.kind === 'activo');
  const zonas = all.filter((g) => g.kind === 'zona');
  const size = new Map<string, number>();
  for (const r of living) if (r.group_id) size.set(r.group_id, (size.get(r.group_id) ?? 0) + 1);

  // The search sits in the hero, because finding a sister is what the page is for.
  const search = h('input', { type: 'search', id: 'q', placeholder: say('dir.list.search'), 'aria-label': say('dir.list.search'), autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search' }) as HTMLInputElement;
  const stat = (n: number, label: string) => h('li', {}, h('strong', {}, String(n)), h('span', {}, label));
  const hero = h('header', { class: 'dir-hero' },
    h('span', { class: 'watermark', 'aria-hidden': 'true' }, 'ΗΓΔ'),
    h('p', { class: 'eyebrow' }, say('dir.brand')),
    h('h1', {}, say('dir.list.hello', { name: me.first_name })),
    h('p', { class: 'hero-lead' }, say('dir.list.lead')),
    h('ul', { class: 'stats' },
      stat(living.length, plural('dir.list.stat.sisters', living.length)),
      stat(chapters.length, say('dir.list.stat.chapters')),
      stat(zonas.length, say('dir.list.stat.zonas')),
    ),
    h('div', { class: 'search hero-search' }, search),
  );

  // Every chapter and Zona has its own page: history, board, Wall of Sisters, past presidents
  // and residents, and Sorora del Año.
  const groupCards = (list: Group[]) =>
    h('ul', { class: 'group-mini-list' }, ...list.map((g) =>
      h('li', {}, h('a', { class: 'group-mini', href: `${base}directorio/capitulo/?id=${g.id}` },
        h('span', { class: g.kind === 'zona' ? 'letter zona' : 'letter', 'aria-hidden': 'true' }, groupLetter(g.name)),
        h('span', { class: 'txt' }, h('strong', {}, g.name), h('small', {}, g.place)),
        h('span', { class: 'n', title: plural('dir.list.count', size.get(g.id) ?? 0) }, String(size.get(g.id) ?? 0)),
      )),
    ));
  const groupLinks = h('section', { class: 'dir-section', 'aria-label': say('dir.list.groups') },
    h('h2', { class: 'sub' }, say('dir.list.chapters')),
    groupCards(chapters),
    h('h2', { class: 'sub' }, say('dir.list.zonas')),
    groupCards(zonas),
  );

  // The Directiva General: the admins table rows with group_id null.
  const generalIds = new Set((general ?? []).map((a) => a.member_id));
  const generalBoard = rows.filter((r) => generalIds.has(r.id));
  const generalSection = generalBoard.length
    ? h('section', { class: 'general-panel' },
        h('div', {}, h('p', { class: 'sub' }, 'Eta Gamma Delta'), h('h2', {}, say('dir.generalboard'))),
        h('ul', { class: 'cards' }, ...generalBoard.map((r) =>
          h('li', {}, h('a', { class: 'card person', href: `${base}directorio/hermana/?id=${r.id}` },
            avatar(r.first_name, r.last_name, false, photos.get(r.id)),
            h('span', { class: 'who' }, h('strong', {}, `${r.first_name} ${r.last_name}`), r.position && h('span', { class: 'muted small' }, r.position)),
          )),
        )),
      )
    : null;
  // What a sister browses when she isn't searching. It steps aside while she types.
  const browse = h('div', { class: 'browse' }, groupLinks, generalSection);

  const group = h(
    'select',
    { id: 'g', 'aria-label': say('dir.f.group') },
    h('option', { value: '' }, say('dir.list.all')),
    ...all.map((g) => h('option', { value: g.id }, `${g.name} · ${g.place}`)),
  ) as HTMLSelectElement;
  // A chapter's page links here with ?g=<its id>, to show only its sisters.
  const preset = new URLSearchParams(location.search).get('g');
  if (preset && all.some((g) => g.id === preset)) group.value = preset;
  let status = '';
  const chips = h(
    'div',
    { class: 'chips', role: 'group' },
    ...[['', 'dir.list.everyone'], ['activa', 'dir.list.activas'], ['inactiva', 'dir.list.inactivas'], ['eterna', 'dir.status.eterna']].map(([value, key]) =>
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
            groupPill(all, r.group_id),
            statusPill(r.status, r.group_id),
            r.position && r.status !== 'eterna' && h('span', { class: 'pill cargo' }, r.position),
          ),
          h('span', { class: 'muted' }, [r.pledge_class, isZona(r.group_id) ? r.employer : r.major, r.city].filter(Boolean).join(' · ')),
        ),
      ),
    );

  let searching = false;
  const draw = () => {
    const words = fold(search.value).split(/\s+/).filter(Boolean);
    const shown = rows.filter((r) => {
      if (group.value && r.group_id !== group.value) return false;
      // "Todas" is every sorora with us; the Capítulo Eterno has its own filter.
      if (status ? r.status !== status : r.status === 'eterna') return false;
      const text = fold([r.first_name, r.last_name, r.pledge_class, r.major, r.city, r.employer, r.position, groupName(all, r.group_id), r.grad_year].join(' '));
      return words.every((w) => text.includes(w));
    });
    count.textContent = plural('dir.list.count', shown.length);

    // A long list (it arrives in last-name order) gets a divider at each new letter.
    const items: HTMLElement[] = [];
    let letter = '';
    for (const r of shown) {
      const first = fold(r.last_name).charAt(0).toUpperCase();
      if (!words.length && shown.length >= DIVIDERS_FROM && first !== letter) {
        letter = first;
        items.push(h('li', { class: 'alpha', 'aria-hidden': 'true' }, letter));
      }
      items.push(card(r));
    }
    list.replaceChildren(...(shown.length ? items : [h('li', { class: 'notice' }, say('dir.list.none'))]));

    // While she types, the results come up to meet the search box.
    const now = words.length > 0;
    browse.hidden = now;
    if (now && !searching) search.scrollIntoView({ block: 'start' });
    searching = now;
  };
  search.addEventListener('input', draw);
  group.addEventListener('change', draw);

  const sisters = h('section', { class: 'dir-section', id: 'hermanas' },
    h('div', { class: 'section-head' }, h('h2', {}, say('dir.list.title')), count),
    h('div', { class: 'filters' }, group, chips),
    list,
  );
  // The printable step-by-step guide, for whoever is new to the directory.
  const guide = h('p', { class: 'guide-link' }, h('a', { href: `${base}directorio/guia/` }, icon('print'), say('dir.guide.link')));
  app().replaceChildren(hero, browse, sisters, guide);
  draw();
  if (location.hash === '#hermanas') sisters.scrollIntoView({ block: 'start' });
});
