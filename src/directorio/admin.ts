/* /directorio/administrar/: the boards' tools. A chapter or Zona board sees its own sisters; the
   Directiva General sees everyone. The database refuses anything outside a board's reach, so
   this page only offers what it will accept. */
import { adminTabs, app, avatar, base, db, groupName, groups, h, header, icon, isBoard, isGeneral, photoUrls, plural, run, say, signedIn, toast, type Group, type Me } from './app';

run(async () => {
  const me = await signedIn();
  header(me, 'admin');
  if (!isBoard(me)) return location.replace(`${base}directorio/`);
  const all = await groups();
  const mine: Group[] = isGeneral(me) ? all : all.filter((g) => me.boards.includes(g.id));
  let current = mine[0].id;

  const picker = h('select', { id: 'group', onchange: (e: Event) => { current = (e.target as HTMLSelectElement).value; draw(); } },
    ...mine.map((g) => h('option', { value: g.id }, `${g.name} · ${g.place}`))) as HTMLSelectElement;
  const list = h('div', { class: 'admin-list' });
  const count = h('p', { class: 'count', role: 'status' });
  const addForm = addSister(() => current, draw);

  app().replaceChildren(
    h('div', { class: 'page-head' },
      h('h1', { class: 'page-title' }, say('dir.admin.title')),
      h('p', { class: 'lead' }, say('dir.admin.lead', { scope: isGeneral(me) ? say('dir.admin.everything') : mine.map((g) => g.name).join(', ') })),
    ),
    adminTabs('sisters'),
    h('div', { class: 'admin-tools card' },
      h('div', { class: 'field' }, h('label', { for: 'group' }, say('dir.admin.group')), picker),
      h('button', { type: 'button', class: 'button ghost', onclick: () => exportCsv(me, all) }, icon('download'), say('dir.admin.export'))),
    count,
    list,
    addForm,
  );

  async function draw() {
    const [{ data: people, error }, { data: boards }] = await Promise.all([
      db.from('members').select('id, first_name, last_name, email, position, user_id, photo_at').eq('group_id', current).order('last_name'),
      db.from('admins').select('id, member_id, group_id').eq('group_id', current),
    ]);
    if (error) throw error;
    const photos = await photoUrls(people ?? []);
    const boardOf = new Map((boards ?? []).map((b) => [b.member_id, b.id]));
    list.replaceChildren(h('ul', { class: 'rows' }, ...(people ?? []).map((p) => {
      const name = `${p.first_name} ${p.last_name}`;
      const move = h('select', { 'aria-label': `${say('dir.admin.move')}: ${name}`, onchange: async (e: Event) => {
        const to = (e.target as HTMLSelectElement).value;
        if (!to) return;
        const { error } = await db.rpc('move_member', { p_member: p.id, p_to: to });
        if (error) return toast(error.message);
        toast(say('dir.admin.moved', { name, group: groupName(all, to) }));
        draw();
      } }, h('option', { value: '' }, say('dir.admin.move.to')),
        ...all.filter((g) => g.id !== current).map((g) => h('option', { value: g.id }, g.name)));
      const boardId = boardOf.get(p.id);
      // What a board does every day stays on the row; what it does rarely (and can't take
      // back as easily) waits behind "Más".
      const more = h('div', { class: 'row-more', id: `more-${p.id}`, hidden: true },
        h('a', { class: 'button small ghost', href: `${base}directorio/hermana/?id=${p.id}#trayectoria` }, say('dir.profile.trajectory')),
        move,
        h('button', { type: 'button', class: 'button small ghost', onclick: async () => {
          const { error } = boardId
            ? await db.from('admins').delete().eq('id', boardId)
            : await db.from('admins').insert({ member_id: p.id, group_id: current });
          if (error) return toast(say('dir.error'));
          draw();
        } }, say(boardId ? 'dir.admin.unboard' : 'dir.admin.makeboard')),
        p.id !== me.id && h('button', { type: 'button', class: 'button small danger', onclick: async () => {
          if (!confirm(say('dir.admin.remove.confirm', { name }))) return;
          const { error } = await db.from('members').delete().eq('id', p.id);
          if (error) return toast(say('dir.error'));
          draw();
        } }, say('dir.admin.remove')),
      );
      const moreButton = h('button', { type: 'button', class: 'button small ghost more', 'aria-expanded': 'false', 'aria-controls': more.id, 'aria-label': `${say('dir.admin.more')}: ${name}`, onclick: () => {
        more.hidden = !more.hidden;
        moreButton.setAttribute('aria-expanded', String(!more.hidden));
      } }, say('dir.admin.more'), icon('down'));
      return h('li', { class: 'row' },
        h('div', { class: 'row-who' }, avatar(p.first_name, p.last_name, false, photos.get(p.id)), h('div', { class: 'who' },
          h('a', { href: `${base}directorio/hermana/?id=${p.id}` }, h('strong', {}, name)),
          (p.position || boardId || !p.user_id) && h('span', { class: 'pills' },
            p.position && h('span', { class: 'pill cargo' }, p.position),
            boardId && h('span', { class: 'pill zona' }, say('dir.admin.board')),
            !p.user_id && h('span', { class: 'pill quiet' }, say('dir.admin.nologin')),
          ))),
        h('div', { class: 'row-actions' },
          h('a', { class: 'button small ghost', href: `${base}directorio/mi-perfil/?id=${p.id}` }, say('dir.admin.edit')),
          p.email && h('button', { type: 'button', class: 'button small ghost', onclick: async (e: Event) => {
            const b = e.currentTarget as HTMLButtonElement;
            b.disabled = true;
            await invite(p.id);
            b.disabled = false;
            draw();
          } }, say(p.user_id ? 'dir.admin.resend' : 'dir.admin.invite')),
          moreButton,
        ),
        more,
      );
    })));
    count.textContent = plural('dir.list.count', (people ?? []).length);
  }
  await draw();
});

function addSister(group: () => string, done: () => void) {
  const field = (name: string, type = 'text') =>
    h('div', { class: 'field' }, h('label', { for: `new-${name}` }, say(`dir.f.${name}`)), h('input', { id: `new-${name}`, name, type, required: true }));
  const form = h('form', { class: 'card stack add-sister', onsubmit: async (e: Event) => {
    e.preventDefault();
    const f = new FormData(form as HTMLFormElement);
    const { data: added, error } = await db.from('members').insert({
      first_name: String(f.get('first_name')).trim(),
      last_name: String(f.get('last_name')).trim(),
      email: String(f.get('email')).trim().toLowerCase(),
      group_id: group(),
      status: group().startsWith('zona-') ? 'alumna' : 'activa',
    }).select('id').single();
    if (error) return toast(say(error.code === '23505' ? 'dir.admin.exists' : 'dir.error'));
    await invite(added.id);
    (form as HTMLFormElement).reset();
    done();
  } },
    h('h2', {}, say('dir.admin.add')),
    h('p', { class: 'muted small' }, say('dir.admin.add.note')),
    h('div', { class: 'form-grid three' }, field('first_name'), field('last_name'), field('email', 'email')),
    h('button', { type: 'submit', class: 'button' }, say('dir.admin.add.button')),
  );
  return form;
}

/** Emails her the way in: an invitation if she has never signed in, otherwise a sign-in link.
    The `invitar` function checks this board may invite her before it sends anything. */
async function invite(member: string) {
  const { data, error } = await db.functions.invoke('invitar', {
    body: { member, redirectTo: `${location.origin}${base}directorio/` },
  });
  if (error || !data?.sent) return toast(say('dir.admin.sendfail'));
  toast(say(data.sent === 'invite' ? 'dir.admin.invited' : 'dir.admin.linksent', { email: data.email }));
}

/** Everyone this board runs, as a file Excel opens. */
async function exportCsv(me: Me, all: Group[]) {
  const { data, error } = await db.from('members').select('*').order('group_id').order('last_name');
  if (error) return toast(say('dir.error'));
  const cols = ['first_name', 'last_name', 'group_id', 'status', 'pledge_class', 'pledge_chapter', 'position', 'email', 'phone', 'city', 'major', 'grad_year', 'birthday', 'instagram', 'employer'];
  const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    cols.map((c) => cell(c === 'group_id' ? say('dir.f.group') : say(`dir.f.${c}`) === `dir.f.${c}` ? c : say(`dir.f.${c}`))).join(','),
    ...(data ?? []).map((r) => cols.map((c) => cell(c === 'group_id' ? groupName(all, r.group_id) : c === 'pledge_chapter' && r.pledge_chapter ? groupName(all, r.pledge_chapter) : r[c])).join(',')),
  ];
  // The BOM makes Excel read the accents correctly.
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `directorio-eta-${new Date().toISOString().slice(0, 10)}.csv` });
  document.body.append(a);
  a.click();
  a.remove();
  void me;
}
