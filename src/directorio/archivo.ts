/* /directorio/administrar/archivo/: the Archivo Histórico besides each sorora's trajectory. The
   lists the archive chooses from when it adds to one (positions, committees and recognitions),
   kept by the Directiva General and its Encargada del Archivo, and each chapter or Zona's history,
   which its own board keeps too. The database refuses anything outside the caller's reach, so this
   page only offers what it will accept. */
import { adminTabs, base, db, groupName, groups, h, header, icon, isBoard, isZona, keepsArchive, run, say, show, signedIn, titles, toast, type Group, type Title } from './app';

const KINDS: Title['kind'][] = ['position', 'committee', 'award'];
/** "For", when a name is the whole sorority's. */
const EVERYONE = '*';

run(async () => {
  const me = await signedIn();
  header(me, 'admin');
  if (!isBoard(me) && !me.archive) return location.replace(`${base}directorio/`);
  const all = await groups();
  const archive = keepsArchive(me);
  // The histories this caller keeps: every chapter's and Zona's for the archive, else her board's own.
  const mine: Group[] = archive ? all : all.filter((g) => me.boards.includes(g.id));

  let shown: Title[] = [];
  const holders = new Map(KINDS.map((kind) => [kind, h('div', {})]));

  const remove = async (t: Title) => {
    if (!confirm(say('dir.titles.remove.confirm', { name: t.label }))) return;
    const { data: gone, error } = await db.from('titles').delete().eq('id', t.id).select('id');
    if (error || !gone?.length) return toast(say('dir.error'));
    toast(say('dir.titles.removed', { name: t.label }));
    await draw();
    document.getElementById(`title-${t.kind}`)?.focus();
  };

  const item = (t: Title) =>
    h('li', {},
      h('span', { class: 'what' },
        h('span', { class: 'name' }, t.label),
        h('span', { class: !t.group_id ? 'pill quiet' : isZona(t.group_id) ? 'pill zona' : 'pill' }, t.group_id ? groupName(all, t.group_id) : say('dir.titles.everyone')),
        // A chapter's page finds its past presidents, resident members and Sorora del Año by name.
        t.fixed && h('span', { class: 'pill quiet' }, say('dir.titles.fixed')),
      ),
      !t.fixed && archive && h('button', { type: 'button', class: 'title-remove', title: say('dir.titles.remove'), 'aria-label': `${say('dir.titles.remove')}: ${t.label}`,
            onclick: () => remove(t).catch(() => toast(say('dir.error'))) }, icon('close')),
    );

  async function draw() {
    // A board sees the sorority's names and its own chapter's; the archive sees them all.
    shown = (await titles()).filter((t) => archive || t.group_id === null || me.boards.includes(t.group_id));
    for (const kind of KINDS) {
      const items = shown.filter((t) => t.kind === kind);
      holders.get(kind)!.replaceChildren(
        items.length ? h('ul', { class: 'titles' }, ...items.map(item)) : h('p', { class: 'muted small' }, say('dir.titles.none')),
      );
    }
  }

  const addForm = (kind: Title['kind']) => {
    const name = h('input', { id: `title-${kind}`, type: 'text', maxlength: 80, required: true, autocomplete: 'off' }) as HTMLInputElement;
    // The archive adds for the whole sorority unless it says otherwise.
    const scope = h('select', { id: `title-for-${kind}` },
      h('option', { value: EVERYONE }, say('dir.titles.everyone')),
      ...all.map((g) => h('option', { value: g.id }, g.name)),
    ) as HTMLSelectElement;
    const save = h('button', { type: 'submit', class: 'button' }, icon('plus'), say('dir.path.add')) as HTMLButtonElement;
    return h('form', { class: 'title-add', onsubmit: async (e: Event) => {
      e.preventDefault();
      const label = name.value.trim().replace(/\s+/g, ' ');
      const group_id = scope.value === EVERYONE ? null : scope.value;
      // A name on the sorority's list is already a choice in every chapter and Zona.
      const same = (t: Title) => t.kind === kind && t.label.toLowerCase() === label.toLowerCase() && (t.group_id === null || t.group_id === group_id);
      if (shown.some(same)) return toast(say('dir.titles.exists'));
      save.disabled = true;
      const { error } = await db.from('titles').insert({ kind, label, group_id });
      save.disabled = false;
      if (error) return toast(say(error.code === '23505' ? 'dir.titles.exists' : 'dir.error'));
      toast(say('dir.titles.added', { name: label }));
      name.value = '';
      await draw().catch(() => toast(say('dir.error')));
      name.focus();
    } },
      h('div', { class: 'field' }, h('label', { for: name.id }, say(`dir.titles.new.${kind}`)), name),
      scope.options.length > 1 && h('div', { class: 'field' }, h('label', { for: scope.id }, say('dir.titles.for')), scope),
      save,
    );
  };

  show(
    h('div', { class: 'page-head' },
      h('h1', { class: 'page-title' }, say('dir.admin.title')),
      h('p', { class: 'lead' }, archive && !isBoard(me) ? say('dir.admin.lead.archive') : say('dir.admin.lead', { scope: me.boards.includes(null) ? say('dir.admin.everything') : all.filter((g) => me.boards.includes(g.id)).map((g) => g.name).join(', ') })),
    ),
    adminTabs(me, 'archive'),
    h('section', { class: 'dir-section' },
      h('h2', {}, say('dir.titles.title')),
      h('p', { class: 'muted' }, say(archive ? 'dir.titles.lead.archive' : 'dir.titles.lead')),
      h('div', { class: 'title-lists' }, ...KINDS.map((kind) =>
        h('div', { class: 'card' }, h('h3', {}, say(`dir.titles.${kind}`)), holders.get(kind)!, archive && addForm(kind)))),
    ),
    mine.length > 0 && history(mine),
  );
  await draw();
});

/** A chapter or Zona's founding year and the few lines of history at the top of its page. */
function history(mine: Group[]) {
  const pick = h('select', { id: 'history-group' }, ...mine.map((g) => h('option', { value: g.id }, g.name))) as HTMLSelectElement;
  const year = h('input', { id: 'history-year', type: 'number', inputmode: 'numeric', min: 1900, max: 2100 }) as HTMLInputElement;
  const text = h('textarea', { id: 'history-text', rows: 7, maxlength: 4000 }) as HTMLTextAreaElement;
  const page = h('a', { class: 'more' }, say('dir.history.view'), icon('right')) as HTMLAnchorElement;
  const save = h('button', { type: 'submit', class: 'button' }, say('dir.me.save')) as HTMLButtonElement;
  const chosen = () => mine.find((g) => g.id === pick.value)!;
  const load = () => {
    const g = chosen();
    year.value = g.founded_year ? String(g.founded_year) : '';
    text.value = g.history ?? '';
    page.href = `${base}directorio/capitulo/?id=${g.id}`;
  };
  pick.addEventListener('change', load);
  load();

  return h('section', { class: 'dir-section' },
    h('div', { class: 'section-head' }, h('h2', {}, say('dir.history.title')), page),
    h('p', { class: 'muted' }, say('dir.history.lead')),
    h('form', { class: 'card stack history-form', onsubmit: async (e: Event) => {
      e.preventDefault();
      const g = chosen();
      const changes = { founded_year: year.value ? Number(year.value) : null, history: text.value.trim() || null };
      save.disabled = true;
      const { data: saved, error } = await db.from('groups').update(changes).eq('id', g.id).select('id');
      save.disabled = false;
      if (error || !saved?.length) return toast(say('dir.error'));
      Object.assign(g, changes);
      toast(say('dir.me.saved'));
    } },
      mine.length > 1 && h('div', { class: 'field' }, h('label', { for: pick.id }, say('dir.f.group')), pick),
      h('div', { class: 'field year' }, h('label', { for: year.id }, say('dir.history.founded')), year),
      h('div', { class: 'field' }, h('label', { for: text.id }, say('dir.capitulo.history.title')), text),
      save,
    ),
  );
}
