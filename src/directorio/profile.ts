/* /directorio/hermana/?id=…: one page that fills itself in with whichever sister was chosen.
   Her trajectory (every position, committee and recognition) runs down one line. A board also
   sees the tools to add to it, and to remove the entries of the chapters or Zonas it runs. The
   database refuses anything else, so this page only offers what it will accept. */
import { app, avatar, base, db, groupName, groups, h, header, icon, isBoard, isGeneral, photoUrls, run, say, showDate, showPhone, signedIn, titles, toast, yearRange, type Group, type Me, type Title } from './app';

/** "Where", for a position or recognition of the Directiva General: it has no chapter or Zona. */
const GENERAL = '*';

type Step = {
  table: 'service_history' | 'awards'; id: string; kind: 'position' | 'committee' | 'award';
  title: string; group_id: string | null; from: number; to: number | null;
};

run(async () => {
  const me = await signedIn();
  header(me, 'none');
  const id = new URLSearchParams(location.search).get('id');
  const [all, { data, error }] = await Promise.all([groups(), db.rpc('directory')]);
  if (error) throw error;
  const s = (data as any[]).find((r) => r.id === id);
  const back = h('a', { class: 'back', href: `${base}directorio/` }, say('dir.profile.back'));
  if (!s) return app().replaceChildren(back, h('p', { class: 'notice' }, say('dir.profile.notfound')));

  const chapterPage = (groupId: string) => `${base}directorio/capitulo/?id=${groupId}`;
  const path = await trajectory(me, all, s);

  const photo = (await photoUrls([s])).get(s.id);
  document.title = `${s.first_name} ${s.last_name} | Eta Gamma Delta`;
  const digits = s.phone ? s.phone.replace(/\D/g, '').slice(-10) : '';
  const row = (key: string, value: Node | string | null) =>
    value ? h('div', { class: 'fact' }, h('dt', {}, say(key)), h('dd', {}, value)) : null;
  const facts = [
    row('dir.f.pledge_class', s.pledge_class),
    row('dir.f.pledge_chapter', s.pledge_chapter && h('a', { href: chapterPage(s.pledge_chapter) }, groupName(all, s.pledge_chapter))),
    row('dir.f.major', s.major),
    row('dir.f.grad_year', s.grad_year && String(s.grad_year)),
    row('dir.f.employer', s.employer),
    row('dir.f.city', s.city),
    row('dir.f.birthday', s.birthday && showDate(s.birthday)),
    row('dir.f.phone', s.phone && h('a', { href: `tel:+1${digits}` }, showPhone(s.phone))),
    row('dir.f.email', s.email && h('a', { href: `mailto:${s.email}` }, s.email)),
    row('dir.f.instagram', s.instagram && h('a', { href: `https://instagram.com/${s.instagram.replace(/^@/, '')}`, rel: 'noopener', target: '_blank' }, s.instagram)),
  ];
  // Fields come back empty when she hid them; say so, so nobody thinks the directory is broken.
  const someHidden = !s.can_edit && ['phone', 'email', 'city', 'birthday'].some((k) => s[k] === null);

  app().replaceChildren(
    back,
    h('article', { class: 'profile' },
      h('div', { class: 'profile-banner' }),
      h('div', { class: 'profile-body' },
      h('header', { class: 'profile-head' },
        avatar(s.first_name, s.last_name, true, photo),
        h('div', {},
          h('h1', {}, `${s.first_name} ${s.last_name}`),
          h('span', { class: 'pills' },
            h('a', { class: s.group_id.startsWith('zona-') ? 'pill zona' : 'pill', href: chapterPage(s.group_id) }, groupName(all, s.group_id)),
            h('span', { class: 'pill' }, say(`dir.status.${s.status}`)),
            s.position && h('span', { class: 'pill cargo' }, s.position),
          ),
        ),
      ),
      (digits || s.email || s.can_edit) && h('div', { class: 'actions' },
        digits && h('a', { class: 'button', href: `tel:+1${digits}` }, icon('phone'), say('dir.profile.call')),
        digits && h('a', { class: 'button ghost', href: `https://wa.me/1${digits}`, rel: 'noopener', target: '_blank' }, icon('chat'), say('dir.profile.whatsapp')),
        s.email && h('a', { class: 'button ghost', href: `mailto:${s.email}` }, icon('mail'), say('dir.f.email')),
        s.can_edit && h('a', { class: 'button ghost', href: `${base}directorio/mi-perfil/${s.is_me ? '' : `?id=${s.id}`}` }, icon('edit'), say('dir.profile.edit')),
      ),
      s.bio && h('p', { class: 'bio' }, s.bio),
      h('dl', { class: 'facts' }, ...facts),
      someHidden && h('p', { class: 'muted small' }, say('dir.profile.hidden')),
      path,
      ),
    ),
  );
  // A board arrives from "Administrar" already pointed at her trajectory.
  if (location.hash === `#${path.id}`) path.scrollIntoView();
});

/** Her trajectory: every position, committee and recognition, oldest first, down one line.
    Returns the section, already drawn; it redraws itself after a board adds or removes an entry. */
async function trajectory(me: Me, all: Group[], s: Record<string, any>): Promise<HTMLElement> {
  const section = h('section', { class: 'dir-section', id: 'trayectoria' });
  const board = isBoard(me);
  // An entry belongs to the chapter or Zona she earned it in (none: the Directiva General), and
  // only that one's board, or the Directiva General, keeps it.
  const keeps = (groupId: string | null) => isGeneral(me) || (groupId !== null && me.boards.includes(groupId));
  const where = (groupId: string | null) => (groupId ? groupName(all, groupId) : say('dir.generalboard'));

  const remove = async (step: Step, what: string) => {
    if (!confirm(say('dir.path.remove.confirm', { what }))) return;
    const { data: gone, error } = await db.from(step.table).delete().eq('id', step.id).select('id');
    if (error || !gone?.length) return toast(say('dir.error'));
    toast(say('dir.path.removed'));
    await draw();
    tools?.open.focus();
  };

  const stepItem = (step: Step) => {
    const years = step.kind === 'award' ? String(step.from) : yearRange(step.from, step.to);
    const mine = keeps(step.group_id);
    return h('li', { class: `step ${step.kind}` },
      step.kind === 'award' && h('span', { class: 'node', 'aria-hidden': 'true' }, icon('star')),
      h('div', { class: mine ? 'step-card mine' : 'step-card' },
        h('span', { class: 'year' }, years),
        h('strong', {}, step.title),
        h('small', {}, `${say(`dir.profile.kind.${step.kind}`)} · `,
          step.group_id ? h('a', { href: `${base}directorio/capitulo/?id=${step.group_id}` }, where(step.group_id)) : where(null)),
        mine && h('button', { type: 'button', class: 'step-remove', title: say('dir.path.remove'), 'aria-label': `${say('dir.path.remove')}: ${step.title}, ${years}`,
          onclick: () => remove(step, `${step.title}, ${years}`).catch(() => toast(say('dir.error'))) }, icon('close')),
      ),
    );
  };

  const tools = board ? addTools(me, all, await titles(), s, () => draw()) : null;

  async function draw() {
    const [{ data: service, error: serviceErr }, { data: honors, error: honorsErr }] = await Promise.all([
      db.from('service_history').select('id, group_id, kind, label, started, ended').eq('member_id', s.id),
      db.from('awards').select('id, group_id, award, year').eq('member_id', s.id),
    ]);
    if (serviceErr) throw serviceErr;
    if (honorsErr) throw honorsErr;
    const steps: Step[] = [
      ...(service ?? []).map((r): Step => ({ table: 'service_history', id: r.id, kind: r.kind, title: r.label, group_id: r.group_id, from: r.started, to: r.ended })),
      ...(honors ?? []).map((r): Step => ({ table: 'awards', id: r.id, kind: 'award', title: r.award, group_id: r.group_id, from: r.year, to: r.year })),
    ].sort((a, b) => a.from - b.from || (a.to ?? Infinity) - (b.to ?? Infinity) || a.title.localeCompare(b.title));

    const parts = [
      h('div', { class: 'section-head' }, h('h2', {}, say('dir.profile.trajectory')), tools?.open),
      tools?.form,
      steps.length
        ? h('ol', { class: 'path' }, ...steps.map(stepItem))
        : h('p', { class: 'muted small' }, say('dir.path.none')),
    ];
    section.replaceChildren(...parts.filter((p): p is HTMLElement => Boolean(p)));
    // With nothing in it yet, only a board (who can start it) sees the section.
    section.hidden = !board && steps.length === 0;
  }
  await draw();
  return section;
}

/** What a board uses to add to her trajectory: the button that opens the form, and the form.
    `names` are the lists it chooses from (Administrar → Archivo). */
function addTools(me: Me, all: Group[], names: Title[], s: Record<string, any>, added: () => Promise<void>) {
  const mine = all.filter((g) => isGeneral(me) || me.boards.includes(g.id));

  // The Directiva General's own positions and recognitions have no chapter or Zona; only it
  // can record them.
  const general = isGeneral(me) && h('option', { value: GENERAL }, say('dir.generalboard'));
  // A board that keeps one chapter or Zona has nothing to choose. One that keeps several says
  // where each time, so an entry never lands in the wrong archive by default.
  const choose = mine.length + (general ? 1 : 0) > 1 && h('option', { value: '' }, say('dir.path.where.pick'));
  const group = h('select', { id: 'path-group', required: true }, choose, ...mine.map((g) => h('option', { value: g.id }, g.name)), general) as HTMLSelectElement;

  const what = h('select', { id: 'path-what' }) as HTMLSelectElement;
  const name = h('input', { id: 'path-name', type: 'text', maxlength: 120, autocomplete: 'off' }) as HTMLInputElement;
  const nameLabel = h('label', { for: 'path-name' });
  const nameField = h('div', { class: 'field wide' }, nameLabel, name);
  const year = (id: string) => h('input', { id, type: 'number', inputmode: 'numeric', min: 1928, max: 2100 }) as HTMLInputElement;
  const from = year('path-from');
  const to = year('path-to');
  from.required = true;
  const fromLabel = h('label', { for: 'path-from' });
  const toField = h('div', { class: 'field' }, h('label', { for: 'path-to' }, say('dir.path.to')), to);
  const toNote = h('p', { class: 'hint' }, say('dir.path.to.note'));
  const save = h('button', { type: 'submit', class: 'button' }, say('dir.path.add')) as HTMLButtonElement;

  const kindOf = () => what.value.slice(0, what.value.indexOf(':'));
  // Shows only the fields the chosen entry has: a name when it isn't on a list, and one year
  // instead of two for a recognition.
  const sync = () => {
    const kind = kindOf();
    const named = what.value === 'position:' || what.value === 'committee:';
    nameField.hidden = !named;
    name.required = named;
    nameLabel.textContent = say(kind === 'committee' ? 'dir.path.name.committee' : 'dir.path.name.position');
    fromLabel.textContent = say(kind === 'award' ? 'dir.path.year' : 'dir.path.from');
    toField.hidden = toNote.hidden = kind === 'award';
  };
  // What there is to add depends on where: the sorority's lists, then that chapter or Zona's
  // own, and one more of each for a position or committee that isn't on a list.
  const offer = () => {
    const before = what.value;
    const listed = (kind: Title['kind']) => {
      const seen = new Set<string>();
      const options: HTMLElement[] = [];
      for (const t of names) {
        const key = t.label.toLowerCase();
        if (t.kind !== kind || (t.group_id !== null && t.group_id !== group.value) || seen.has(key)) continue;
        seen.add(key);
        options.push(h('option', { value: `${kind}:${t.label}` }, t.label));
      }
      return options;
    };
    const awards = listed('award');
    what.replaceChildren(
      h('optgroup', { label: say('dir.titles.position') }, ...listed('position'), h('option', { value: 'position:' }, say('dir.path.other'))),
      h('optgroup', { label: say('dir.titles.committee') }, ...listed('committee'), h('option', { value: 'committee:' }, say('dir.path.committee'))),
      ...(awards.length ? [h('optgroup', { label: say('dir.titles.award') }, ...awards)] : []),
    );
    if ([...what.options].some((o) => o.value === before)) what.value = before;
    sync();
  };
  what.addEventListener('change', sync);
  group.addEventListener('change', offer);

  const form = h('form', { class: 'path-form', id: 'path-form', hidden: true, onsubmit: async (e: Event) => {
    e.preventDefault();
    const kind = kindOf();
    const label = what.value.slice(kind.length + 1) || name.value.trim();
    const group_id = group.value === GENERAL ? null : group.value;
    const started = Number(from.value);
    const ended = kind === 'award' || !to.value ? null : Number(to.value);
    if (ended !== null && ended < started) return toast(say('dir.path.years'));
    save.disabled = true;
    const { error } = kind === 'award'
      ? await db.from('awards').insert({ member_id: s.id, group_id, award: label, year: started })
      : await db.from('service_history').insert({ member_id: s.id, group_id, kind, label, started, ended });
    save.disabled = false;
    // 23505: she already has that entry. 23514: the years don't add up.
    if (error) return toast(say(error.code === '23505' ? 'dir.path.exists' : error.code === '23514' ? 'dir.path.years' : 'dir.error'));
    toast(say('dir.path.added'));
    name.value = from.value = to.value = '';
    await added().catch(() => toast(say('dir.error')));
    toggle(false);
  } },
    h('fieldset', { class: 'stack' },
      h('legend', {}, say('dir.path.legend')),
      h('p', { class: 'muted small' }, say('dir.path.note')),
      h('div', { class: 'form-grid' },
        h('div', { class: 'field wide' }, h('label', { for: 'path-group' }, say('dir.path.where')), group),
        h('div', { class: 'field wide' }, h('label', { for: 'path-what' }, say('dir.path.what')), what),
        nameField,
        h('div', { class: 'field' }, fromLabel, from),
        toField,
      ),
      toNote,
      h('p', { class: 'hint' }, `${say('dir.path.lists.note')} `, h('a', { href: `${base}directorio/administrar/archivo/` }, say('dir.path.lists'))),
      h('div', { class: 'actions' },
        save,
        h('button', { type: 'button', class: 'button ghost', onclick: () => toggle(false) }, say('dir.path.cancel')),
      ),
    ),
  ) as HTMLFormElement;

  const open = h('button', { type: 'button', class: 'button small ghost', 'aria-expanded': 'false', 'aria-controls': form.id,
    onclick: () => toggle(form.hidden) }, icon('plus'), say('dir.path.add'));
  function toggle(show: boolean) {
    form.hidden = !show;
    open.setAttribute('aria-expanded', String(show));
    // Starts at the first thing there is to choose.
    (show ? (group.options.length > 1 ? group : what) : open).focus();
  }
  offer();
  return { open, form };
}
