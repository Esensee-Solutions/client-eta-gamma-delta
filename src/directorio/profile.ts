/* /directorio/hermana/?id=…: one page that fills itself in with whichever sister was chosen. */
import { app, avatar, base, db, groupName, groups, h, header, icon, photoUrls, run, say, showDate, showPhone, signedIn, yearRange } from './app';

run(async () => {
  const me = await signedIn();
  header(me, 'none');
  const id = new URLSearchParams(location.search).get('id');
  const [all, { data, error }] = await Promise.all([groups(), db.rpc('directory')]);
  if (error) throw error;
  const s = (data as any[]).find((r) => r.id === id);
  const back = h('a', { class: 'back', href: `${base}directorio/` }, say('dir.profile.back'));
  if (!s) return app().replaceChildren(back, h('p', { class: 'notice' }, say('dir.profile.notfound')));

  const [{ data: service, error: serviceErr }, { data: honors, error: honorsErr }] = await Promise.all([
    db.from('service_history').select('group_id, kind, label, started, ended').eq('member_id', id).order('started'),
    db.from('awards').select('group_id, year').eq('member_id', id).order('year'),
  ]);
  if (serviceErr) throw serviceErr;
  if (honorsErr) throw honorsErr;
  const where = (groupId: string | null) => (groupId ? groupName(all, groupId) : say('dir.generalboard'));
  const chapterPage = (groupId: string) => `${base}directorio/capitulo/?id=${groupId}`;
  const serviceList = (kind: string) => {
    const rows = (service ?? []).filter((r) => r.kind === kind);
    return rows.length
      ? h('ol', { class: 'timeline' }, ...rows.map((r) => h('li', {}, h('span', { class: 'year' }, yearRange(r.started, r.ended)), h('span', {}, `${r.label}, ${where(r.group_id)}`))))
      : null;
  };
  const positions = serviceList('position');
  const committees = serviceList('committee');
  const honorList = (honors ?? []).length
    ? h('ul', { class: 'honors' }, ...(honors ?? []).map((r) =>
        h('li', {}, h('div', { class: 'honor' },
          icon('star'),
          h('span', { class: 'txt' }, h('span', { class: 'year' }, String(r.year)), h('strong', {}, say('dir.capitulo.awards')), h('small', {}, where(r.group_id))),
        ))))
    : null;
  const served = [
    positions && h('div', { class: 'panel' }, h('h3', {}, say('dir.profile.positions')), positions),
    committees && h('div', { class: 'panel' }, h('h3', {}, say('dir.profile.committees')), committees),
  ].filter(Boolean) as HTMLElement[];
  const trajectory = (served.length > 0 || honorList) && h('div', { class: 'dir-section' },
    h('h2', {}, say('dir.profile.trajectory')),
    served.length > 0 && h('div', { class: served.length > 1 && 'duo' }, ...served),
    honorList && h('div', { class: 'recognitions' }, h('h3', {}, say('dir.profile.awards')), honorList),
  );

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
      trajectory,
      ),
    ),
  );
});
