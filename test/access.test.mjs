// Signs in as each demo role against the demo database and checks each one sees and changes
// only what she should. Every change it makes, it undoes.
//
//   npm test
//
// Needs the demo data (supabase/seed-demo.sql); the Eta's own lists (supabase/seed-listas.sql)
// may be there too. These are the rules the proposal promises, so a failure here means the
// directory is not safe to show anyone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY } from '../src/directorio/config.ts';
import { DEMO_PASSWORD, DEMO_USERS } from '../src/directorio/demo.ts';

const client = () => createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
const as = async (role) => {
  const c = client();
  const { email } = DEMO_USERS.find((u) => u.role === role);
  const { error } = await c.auth.signInWithPassword({ email, password: DEMO_PASSWORD });
  assert.ifError(error);
  return c;
};
const rows = async (q) => {
  const { data, error } = await q;
  assert.ifError(error);
  return data;
};
const fails = async (q, what) => {
  const { error } = await q;
  assert.ok(error, `${what} should have been refused`);
};

const anon = client();
const hermana = await as('hermana');
const directiva = await as('directiva');
const general = await as('general');
const archivo = await as('archivo');

// Sisters the tests look at (from the demo data).
const general_ = await rows(general.from('members').select('id, email, group_id, phone, position, status, user_id'));
const byEmail = (e) => general_.find((m) => m.email === e);
const camila = byEmail('demo-hermana@example.com'); // the demo sister, Beta
const carmenBeta = byEmail('carmen.feliciano16@example.com'); // Beta, hides her phone
const isabelBeta = byEmail('isabel.colon12@example.com'); // Beta, shows her phone
const patriciaAlpha = byEmail('patricia.martinez7@example.com'); // Alpha, hides her phone
const paulaBeta = byEmail('paula.maldonado20@example.com'); // Beta, graduates in a test
const gabriela = byEmail('demo-archivo@example.com'); // the Encargada del Archivo, Zona Alpha
const madeUp = general_.filter((m) => m.email?.endsWith('@example.com'));

test('the demo data is there', async () => {
  assert.equal(madeUp.length, 108);
  for (const m of [camila, carmenBeta, isabelBeta, patriciaAlpha, paulaBeta, gabriela]) assert.ok(m);
  assert.deepEqual(
    Object.entries(Object.groupBy(madeUp, (m) => m.status)).map(([k, v]) => [k, v.length]).sort(),
    [['activa', 94], ['eterna', 4], ['inactiva', 10]],
  );
  // The chapters' archive (the Eta's own lists, if loaded, have no chapter).
  assert.equal((await rows(general.from('service_history').select('id').not('group_id', 'is', null))).length, 28);
  assert.equal((await rows(general.from('awards').select('id').not('group_id', 'is', null))).length, 12);
  assert.deepEqual(await rows(hermana.from('archivists').select('member_id')), [{ member_id: gabriela.id }]);
});

test('someone not signed in sees nothing', async () => {
  await fails(anon.rpc('directory'), 'the directory without signing in');
  assert.deepEqual(await rows(anon.from('members').select('id')), []);
  assert.deepEqual(await rows(anon.from('groups').select('id')), []);
});

test('a sister sees everyone, minus what others hid', async () => {
  const dir = await rows(hermana.rpc('directory'));
  assert.equal(dir.length, general_.length);
  assert.equal(dir.find((m) => m.id === carmenBeta.id).phone, null, 'a hidden phone stays hidden');
  assert.equal(dir.find((m) => m.id === isabelBeta.id).phone, isabelBeta.phone, 'a shown phone shows');
  assert.equal(dir.find((m) => m.id === camila.id).is_me, true);
  assert.ok(dir.find((m) => m.id === camila.id).birthday, 'she sees her own hidden birthday');
});

test('a sister reads only her own full row', async () => {
  const mine = await rows(hermana.from('members').select('id'));
  assert.deepEqual(mine.map((m) => m.id), [camila.id]);
});

test('a sister edits her own profile, not the board-only fields', async () => {
  await rows(hermana.from('members').update({ phone: '7870000000' }).eq('id', camila.id).select('id'));
  assert.equal(byId(await rows(general.from('members').select('id, phone')), camila.id).phone, '7870000000');
  await rows(hermana.from('members').update({ phone: camila.phone }).eq('id', camila.id).select('id'));

  await fails(hermana.from('members').update({ position: 'Presidenta' }).eq('id', camila.id), 'naming herself Presidenta');
  await fails(hermana.from('members').update({ group_id: 'alpha' }).eq('id', camila.id), 'moving herself');
  await fails(hermana.from('members').update({ status: 'inactiva' }).eq('id', camila.id), 'changing her status');
  await fails(hermana.from('members').update({ email: 'otra@example.com' }).eq('id', camila.id), 'changing her own email');
  await fails(hermana.from('members').update({ pledge_chapter: 'alpha' }).eq('id', camila.id), 'rewriting where she pledged');
});

test("a sister can't touch anyone else", async () => {
  const changed = await rows(hermana.from('members').update({ phone: '7871111111' }).eq('id', isabelBeta.id).select('id'));
  assert.deepEqual(changed, []);
  assert.equal(byId(await rows(general.from('members').select('id, phone')), isabelBeta.id).phone, isabelBeta.phone);
  await fails(hermana.from('members').insert({ first_name: 'X', last_name: 'Y', group_id: 'beta' }), 'adding a sister');
  assert.deepEqual(await rows(hermana.from('members').delete().eq('id', isabelBeta.id).select('id')), []);
  await fails(hermana.rpc('move_member', { p_member: isabelBeta.id, p_to: 'zona-beta' }), 'moving another sister');
  await fails(hermana.from('admins').insert({ member_id: camila.id, group_id: null }), 'making herself Directiva General');
  await fails(hermana.from('admins').insert({ member_id: camila.id, group_id: 'beta' }), 'making herself a board');
});

test("Beta's board runs Beta and only Beta", async () => {
  const theirs = await rows(directiva.from('members').select('group_id'));
  assert.ok(theirs.length > 0 && theirs.every((m) => m.group_id === 'beta'));

  const dir = await rows(directiva.rpc('directory'));
  assert.equal(dir.find((m) => m.id === carmenBeta.id).phone, carmenBeta.phone, 'her board sees a hidden phone');
  assert.equal(dir.find((m) => m.id === patriciaAlpha.id).phone, null, "another chapter's hidden phone stays hidden");

  await rows(directiva.from('members').update({ position: 'Tesorera' }).eq('id', isabelBeta.id).select('id'));
  await rows(directiva.from('members').update({ position: isabelBeta.position }).eq('id', isabelBeta.id).select('id'));
  assert.deepEqual(await rows(directiva.from('members').update({ position: 'X' }).eq('id', patriciaAlpha.id).select('id')), []);
  await fails(directiva.from('members').update({ group_id: 'alpha' }).eq('id', isabelBeta.id), 'moving by a plain edit');
});

test("Beta's board adds Beta sisters, and names Beta's next board; only the Directiva General removes a sister", async () => {
  const [added] = await rows(directiva.from('members').insert({ first_name: 'Nueva', last_name: 'Prueba', email: 'nueva@example.com', group_id: 'beta' }).select('id, user_id'));
  assert.equal(added.user_id, null);
  // A sister of years ago, with no email yet.
  const [noEmail] = await rows(directiva.from('members').insert({ first_name: 'Sin', last_name: 'Email', group_id: 'beta', status: 'inactiva' }).select('id, email, status'));
  assert.deepEqual([noEmail.email, noEmail.status], [null, 'inactiva']);
  assert.deepEqual(await rows(directiva.from('members').delete().eq('id', added.id).select('id')), [], "Beta's board removing a sister");
  for (const m of [added, noEmail]) assert.equal((await rows(general.from('members').delete().eq('id', m.id).select('id'))).length, 1);
  await fails(directiva.from('members').insert({ first_name: 'X', last_name: 'Y', group_id: 'alpha' }), 'adding to Alpha');
  await fails(directiva.from('members').insert({ first_name: 'X', last_name: 'Y', group_id: null, status: 'eterna' }), 'adding to the Capítulo Eterno with no chapter');

  const [board] = await rows(directiva.from('admins').insert({ member_id: isabelBeta.id, group_id: 'beta' }).select('id'));
  await rows(directiva.from('admins').delete().eq('id', board.id).select('id'));
  await fails(directiva.from('admins').insert({ member_id: isabelBeta.id, group_id: null }), 'naming a Directiva General');
  await fails(directiva.from('admins').insert({ member_id: patriciaAlpha.id, group_id: 'alpha' }), "naming Alpha's board");
  await fails(directiva.from('admins').insert({ member_id: patriciaAlpha.id, group_id: 'beta' }), 'putting an Alpha sister on Beta’s board');
});

test('a board marks a sister inactiva or in the Capítulo Eterno; she stays in her chapter', async () => {
  for (const status of ['inactiva', 'eterna', 'activa']) {
    await rows(directiva.from('members').update({ status }).eq('id', isabelBeta.id).select('id'));
    const isabel = byId(await rows(general.from('members').select('id, group_id, status')), isabelBeta.id);
    assert.deepEqual([isabel.group_id, isabel.status], ['beta', status]);
  }
  await fails(directiva.from('members').update({ status: 'baja' }).eq('id', isabelBeta.id), 'a status the Eta doesn’t use');
  // The live demo's pages still say 'alumna' until they're updated: it means activa.
  await rows(directiva.from('members').update({ status: 'alumna' }).eq('id', isabelBeta.id).select('id'));
  assert.equal(byId(await rows(general.from('members').select('id, status')), isabelBeta.id).status, 'activa');
  // Nobody is left without a chapter or Zona but the Capítulo Eterno.
  await fails(general.from('members').insert({ first_name: 'X', last_name: 'Y', group_id: null }), 'a living sister with no chapter or Zona');
});

test('a graduate moves to her Zona, and only the right people can move her', async () => {
  await rows(directiva.rpc('move_member', { p_member: paulaBeta.id, p_to: 'zona-beta' }));
  let paula = byId(await rows(general.from('members').select('id, group_id, status')), paulaBeta.id);
  assert.deepEqual([paula.group_id, paula.status], ['zona-beta', 'activa'], 'moving to her Zona keeps her activa');
  await fails(directiva.rpc('move_member', { p_member: paulaBeta.id, p_to: 'beta' }), "moving a sister who's no longer Beta's");

  const log = await rows(general.from('moves').select('member_id, from_group, to_group').eq('member_id', paulaBeta.id));
  assert.deepEqual(log.at(-1), { member_id: paulaBeta.id, from_group: 'beta', to_group: 'zona-beta' });

  await fails(archivo.rpc('move_member', { p_member: paulaBeta.id, p_to: 'beta' }), 'the Archivo moving a sister');
  await rows(general.rpc('move_member', { p_member: paulaBeta.id, p_to: 'beta' }));
  await rows(general.from('moves').delete().eq('member_id', paulaBeta.id).select('id'));
  paula = byId(await rows(general.from('members').select('id, group_id, status')), paulaBeta.id);
  assert.deepEqual([paula.group_id, paula.status], ['beta', 'activa']);
});

test('the Directiva General sees and runs everyone', async () => {
  const dir = await rows(general.rpc('directory'));
  assert.equal(dir.find((m) => m.id === patriciaAlpha.id).phone, patriciaAlpha.phone);
  assert.ok(dir.every((m) => m.can_edit));
});

test('photos: she and her board can change hers; nobody else can; only sisters can see them', async () => {
  const jpg = new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9])], { type: 'image/jpeg' });
  const up = (c, id) => c.storage.from('fotos').upload(`${id}.jpg`, jpg, { upsert: true, contentType: 'image/jpeg' });
  const gone = (id) => general.storage.from('fotos').remove([`${id}.jpg`]);

  assert.ifError((await up(hermana, camila.id)).error);
  assert.ok((await up(hermana, isabelBeta.id)).error, "a sister changing another sister's photo should be refused");
  assert.ok((await up(hermana, 'not-a-sister')).error, 'a file that isn’t a sister’s photo should be refused');

  assert.ifError((await up(directiva, isabelBeta.id)).error); // her board, for her
  assert.ok((await up(directiva, patriciaAlpha.id)).error, "Beta's board changing an Alpha sister's photo should be refused");

  const { data: signed, error } = await hermana.storage.from('fotos').createSignedUrls([`${isabelBeta.id}.jpg`], 60);
  assert.ifError(error);
  assert.ok(signed[0].signedUrl, 'a sister sees another sister’s photo');
  const { data: anonSigned } = await anon.storage.from('fotos').createSignedUrls([`${camila.id}.jpg`], 60);
  assert.ok(!anonSigned?.[0]?.signedUrl, 'someone not signed in sees no photo');

  assert.ok((await hermana.storage.from('fotos').remove([`${isabelBeta.id}.jpg`])).data?.length === 0, "a sister can't delete another's photo");
  await gone(camila.id);
  await gone(isabelBeta.id);
});

test('every sister sees the Archivo Histórico; only the Directiva General and the Encargada del Archivo keep it', async () => {
  const history = await rows(hermana.from('service_history').select('member_id, group_id, kind, label').limit(1));
  assert.ok(history.length > 0, 'a sister sees service history');
  const honors = await rows(hermana.from('awards').select('member_id, group_id, year').limit(1));
  assert.ok(honors.length > 0, 'a sister sees awards');
  assert.deepEqual(await rows(anon.from('service_history').select('id')), [], 'service history without signing in');

  const committee = { member_id: isabelBeta.id, group_id: 'beta', kind: 'committee', label: 'Comité de Prueba', started: 2024, ended: 2025 };
  await fails(hermana.from('service_history').insert(committee), 'a sister adding to the Archivo Histórico');
  await fails(directiva.from('service_history').insert(committee), "Beta's board adding to its own chapter's archive");
  await fails(directiva.from('awards').insert({ member_id: isabelBeta.id, group_id: 'beta', year: 2024 }), "Beta's board naming Beta's Sorora del Año");

  // The Encargada del Archivo writes every chapter's and the Directiva General's.
  for (const c of [archivo, general]) {
    const [added] = await rows(c.from('service_history').insert(committee).select('id'));
    assert.ok(added);
    assert.deepEqual(await rows(directiva.from('service_history').delete().eq('id', added.id).select('id')), [], "Beta's board removing an entry");
    assert.deepEqual(await rows(directiva.from('service_history').update({ label: 'X' }).eq('id', added.id).select('id')), [], "Beta's board rewriting an entry");
    assert.equal((await rows(c.from('service_history').delete().eq('id', added.id).select('id'))).length, 1);
  }
  const [award] = await rows(archivo.from('awards').insert({ member_id: patriciaAlpha.id, group_id: 'alpha', year: 2024 }).select('id'));
  assert.equal((await rows(archivo.from('awards').delete().eq('id', award.id).select('id'))).length, 1);
});

test("a sister's trajectory: one entry each, in order, and the Directiva General's positions too", async () => {
  const count = async (table) => (await rows(general.from(table).select('id'))).length;
  const [service, honors] = [await count('service_history'), await count('awards')];
  const vice = { kind: 'position', label: 'Vicepresidenta', started: 2024, ended: 2025 };

  // What a sister did in Beta is recorded under Beta, wherever she is today.
  const [served] = await rows(archivo.from('service_history').insert({ member_id: patriciaAlpha.id, group_id: 'beta', ...vice }).select('id'));
  assert.ok(served, 'the Archivo recording a term served in Beta');
  assert.deepEqual(await rows(hermana.from('service_history').delete().eq('id', served.id).select('id')), [], 'a sister removing an entry');
  await fails(archivo.from('service_history').insert({ member_id: patriciaAlpha.id, group_id: 'beta', ...vice }), 'the same entry twice');
  await fails(archivo.from('service_history').insert({ member_id: isabelBeta.id, group_id: 'beta', ...vice, started: 2025, ended: 2024 }), 'a term that ends before it starts');
  assert.equal((await rows(archivo.from('service_history').delete().eq('id', served.id).select('id'))).length, 1);

  // A position on the Directiva General has no chapter or Zona.
  await fails(directiva.from('service_history').insert({ member_id: isabelBeta.id, group_id: null, ...vice }), "Beta's board naming a Directiva General position");
  const [national] = await rows(archivo.from('service_history').insert({ member_id: isabelBeta.id, group_id: null, ...vice }).select('id'));
  await fails(general.from('service_history').insert({ member_id: isabelBeta.id, group_id: null, ...vice }), 'the same Directiva General position twice');
  assert.equal((await rows(general.from('service_history').delete().eq('id', national.id).select('id'))).length, 1);

  // Sorora del Año: once per sister and year.
  await fails(hermana.from('awards').insert({ member_id: camila.id, group_id: 'beta', year: 2024 }), 'a sister naming herself Sorora del Año');
  const [honor] = await rows(archivo.from('awards').insert({ member_id: isabelBeta.id, group_id: 'beta', year: 2024 }).select('id'));
  await fails(general.from('awards').insert({ member_id: isabelBeta.id, group_id: 'beta', year: 2024 }), 'the same Sorora del Año twice');
  assert.deepEqual(await rows(directiva.from('awards').delete().eq('id', honor.id).select('id')), [], "Beta's board removing a Sorora del Año");
  assert.equal((await rows(archivo.from('awards').delete().eq('id', honor.id).select('id'))).length, 1);

  assert.deepEqual([await count('service_history'), await count('awards')], [service, honors], 'everything this test added is gone');
});

test('the lists reach back before the directory: an entry can be a name the archive recorded', async () => {
  const medal = { group_id: null, award: 'Medalla de Honor', year: 1961 };
  const [byName] = await rows(archivo.from('awards').insert({ name: 'Nombre de Prueba', ...medal }).select('id, member_id, name'));
  assert.deepEqual([byName.member_id, byName.name], [null, 'Nombre de Prueba']);
  assert.ok((await rows(hermana.from('awards').select('id').eq('id', byName.id))).length === 1, 'every sister sees it');
  await fails(archivo.from('awards').insert({ name: 'Nombre de Prueba', ...medal }), 'the same name, medal and year twice');
  await fails(archivo.from('awards').insert({ ...medal, year: 1962 }), 'an entry with neither a sister nor a name');
  await fails(archivo.from('awards').insert({ name: ' Con espacios ', ...medal }), 'a name with spaces around it');
  await fails(directiva.from('awards').insert({ name: 'Otra de Prueba', ...medal }), "a chapter's board adding to the Cuadro de Honor");
  const [past] = await rows(general.from('service_history').insert({ name: 'Expresidenta de Prueba', group_id: null, kind: 'position', label: 'Presidenta General', started: 1950, ended: 1951 }).select('id'));
  assert.equal((await rows(archivo.from('service_history').delete().eq('id', past.id).select('id'))).length, 1);
  assert.equal((await rows(archivo.from('awards').delete().eq('id', byName.id).select('id'))).length, 1);
});

test('the Capítulo Eterno: the Archivo keeps the names with no chapter on record; a chapter keeps its own', async () => {
  // A sorora the archive knows only by name: no chapter, no email, no way in.
  const [eterna] = await rows(archivo.from('members').insert({ first_name: 'Eterna', last_name: 'De Prueba', group_id: null, status: 'eterna', pledge_chapter: 'alpha' }).select('id, group_id'));
  assert.equal(eterna.group_id, null);
  const seen = (await rows(hermana.rpc('directory'))).find((m) => m.id === eterna.id);
  assert.equal(seen?.status, 'eterna', 'every sister sees her');
  assert.ok((await rows(archivo.rpc('directory'))).find((m) => m.id === eterna.id).can_edit, 'the Archivo may edit her');
  await rows(archivo.from('members').update({ pledge_class: 'Enero 1950' }).eq('id', eterna.id).select('id'));
  await fails(archivo.from('members').update({ status: 'activa' }).eq('id', eterna.id), 'bringing a record with no chapter back to life');
  assert.deepEqual(await rows(directiva.from('members').update({ pledge_class: 'X' }).eq('id', eterna.id).select('id')), [], "a chapter's board editing her");
  assert.equal(await rows(general.rpc('can_invite', { p_member: eterna.id })), false, 'an invitation for the Capítulo Eterno');
  assert.deepEqual(await rows(directiva.from('members').delete().eq('id', eterna.id).select('id')), [], "a chapter's board removing her");
  assert.equal((await rows(archivo.from('members').delete().eq('id', eterna.id).select('id'))).length, 1);

  // A sorora of a chapter or Zona stays her board's; the Archivo doesn't run the chapters.
  assert.deepEqual(await rows(archivo.from('members').update({ position: 'X' }).eq('id', isabelBeta.id).select('id')), [], 'the Archivo editing a Beta sister');
  await fails(archivo.from('members').insert({ first_name: 'X', last_name: 'Y', group_id: 'beta' }), 'the Archivo adding to Beta');
  assert.deepEqual(await rows(archivo.from('members').delete().eq('id', isabelBeta.id).select('id')), [], 'the Archivo removing a Beta sister');
  assert.equal(await rows(archivo.rpc('can_invite', { p_member: isabelBeta.id })), false, 'the Archivo inviting a Beta sister');
  const mine = await rows(archivo.from('members').select('id, group_id'));
  assert.ok(mine.every((m) => m.id === gabriela.id || m.group_id === null), 'the Archivo reads in full only her own row and the records with no chapter');
  await fails(archivo.from('admins').insert({ member_id: gabriela.id, group_id: null }), 'the Archivo making herself Directiva General');
  await fails(archivo.from('archivists').insert({ member_id: camila.id }), 'the Archivo naming another Encargada');
});

test("the lists of positions, committees and recognitions: the Directiva General and the Archivo keep them, and the fixed names stay", async () => {
  const count = async (table) => (await rows(general.from(table).select('id'))).length;
  const [names, honors] = [await count('titles'), await count('awards')];
  const premio = { kind: 'award', label: 'Premio de Prueba' };

  // Every sister sees the lists; only the Directiva General and the Archivo add to them.
  assert.ok((await rows(hermana.from('titles').select('id'))).length >= 6, 'a sister sees the lists');
  assert.deepEqual(await rows(anon.from('titles').select('id')), [], 'the lists without signing in');
  await fails(hermana.from('titles').insert({ ...premio, group_id: 'beta' }), 'a sister adding to a list');
  await fails(directiva.from('titles').insert({ ...premio, group_id: 'beta' }), "Beta's board adding to its own list");

  // The Archivo adds a chapter's own name, or the sorority's.
  const [betas] = await rows(archivo.from('titles').insert({ ...premio, group_id: 'beta' }).select('id'));
  assert.ok(betas, "the Archivo adding a recognition of Beta's own");
  await fails(archivo.from('titles').insert({ kind: 'award', label: 'premio de prueba', group_id: 'beta' }), 'the same name twice');
  await fails(archivo.from('titles').insert({ kind: 'award', label: 'Otro de Prueba', group_id: 'beta', fixed: true }), 'adding a name nobody could remove');
  const [everyones] = await rows(general.from('titles').insert({ kind: 'position', label: 'Cargo de Prueba', group_id: null }).select('id'));
  assert.ok(everyones, "the Directiva General adding to the sorority's list");
  assert.deepEqual(await rows(directiva.from('titles').delete().eq('id', everyones.id).select('id')), [], "Beta's board removing from the sorority's list");
  assert.deepEqual(await rows(hermana.from('titles').delete().eq('id', betas.id).select('id')), [], 'a sister removing from a list');
  assert.deepEqual(await rows(archivo.from('titles').update({ label: 'X' }).eq('id', betas.id).select('id')), [], 'renaming a name on a list');

  // The names a page finds its entries by stay, whoever asks: a chapter's past presidents, the
  // Directiva General's, and the Cuadro de Honor's three medals.
  for (const label of ['Presidenta', 'Presidenta General', 'Medalla de Excelencia', 'Medalla de Honor', 'Medalla de Servicios Distinguidos']) {
    const [fixed] = await rows(general.from('titles').select('id').eq('label', label).is('group_id', null));
    assert.ok(fixed, `${label} is on the list`);
    assert.deepEqual(await rows(archivo.from('titles').delete().eq('id', fixed.id).select('id')), [], `removing ${label} from the list`);
  }

  // A recognition is kept under its name: the new one sits beside Sorora del Año, the same year.
  const year = 2024;
  const [named] = await rows(archivo.from('awards').insert({ member_id: isabelBeta.id, group_id: 'beta', award: premio.label, year }).select('id, award'));
  assert.equal(named.award, premio.label);
  const [sorora] = await rows(archivo.from('awards').insert({ member_id: isabelBeta.id, group_id: 'beta', year }).select('id, award'));
  assert.equal(sorora.award, 'Sorora del Año');
  await fails(archivo.from('awards').insert({ member_id: isabelBeta.id, group_id: 'beta', award: premio.label, year }), 'the same recognition twice');

  // The whole sorority's recognitions have no chapter or Zona; a board can't give them.
  await fails(directiva.from('awards').insert({ member_id: isabelBeta.id, group_id: null, award: premio.label, year }), "Beta's board giving a Directiva General recognition");
  const [national] = await rows(general.from('awards').insert({ member_id: isabelBeta.id, group_id: null, award: premio.label, year }).select('id'));
  assert.ok(national, 'the Directiva General giving a recognition of its own');
  await fails(general.from('awards').insert({ member_id: isabelBeta.id, group_id: null, award: premio.label, year }), 'the same Directiva General recognition twice');
  assert.deepEqual(await rows(directiva.from('awards').delete().eq('id', national.id).select('id')), [], "Beta's board removing a Directiva General recognition");

  // Taking a name off a list leaves what was already written under it.
  assert.equal((await rows(archivo.from('titles').delete().eq('id', betas.id).select('id'))).length, 1);
  assert.equal((await rows(hermana.from('awards').select('id').eq('id', named.id))).length, 1, 'a recognition outlives its name on the list');

  for (const id of [named.id, sorora.id, national.id]) assert.equal((await rows(general.from('awards').delete().eq('id', id).select('id'))).length, 1);
  assert.equal((await rows(general.from('titles').delete().eq('id', everyones.id).select('id'))).length, 1);
  assert.deepEqual([await count('titles'), await count('awards')], [names, honors], 'everything this test added is gone');
});

test("a chapter's own board keeps its history and founding year, and so does the Archivo; nobody else can", async () => {
  const betaBefore = byId(await rows(general.from('groups').select('id, history').eq('id', 'beta')), 'beta').history;
  const alphaBefore = byId(await rows(general.from('groups').select('id, history').eq('id', 'alpha')), 'alpha').history;

  const blocked = await rows(directiva.from('groups').update({ history: 'cambiado' }).eq('id', 'alpha').select('id'));
  assert.deepEqual(blocked, [], "Beta's board editing Alpha's history should be refused");

  await rows(directiva.from('groups').update({ history: 'Historia de prueba' }).eq('id', 'beta').select('id'));
  assert.equal(byId(await rows(general.from('groups').select('id, history').eq('id', 'beta')), 'beta').history, 'Historia de prueba');
  await rows(archivo.from('groups').update({ history: 'Del Archivo' }).eq('id', 'alpha').select('id'));
  assert.equal(byId(await rows(general.from('groups').select('id, history').eq('id', 'alpha')), 'alpha').history, 'Del Archivo');
  await rows(general.from('groups').update({ history: betaBefore }).eq('id', 'beta').select('id'));

  await rows(general.from('groups').update({ history: alphaBefore }).eq('id', 'alpha').select('id'));

  const sisterBlocked = await rows(hermana.from('groups').update({ history: 'x' }).eq('id', 'beta').select('id'));
  assert.deepEqual(sisterBlocked, [], "a sister editing her chapter's history should be refused");
});

test('only her board or the Directiva General may send a sister her invitation', async () => {
  const may = async (c, m) => (await rows(c.rpc('can_invite', { p_member: m.id })));
  assert.equal(await may(hermana, isabelBeta), false, 'a sister');
  assert.equal(await may(directiva, isabelBeta), true, "Beta's board, a Beta sister");
  assert.equal(await may(directiva, patriciaAlpha), false, "Beta's board, an Alpha sister");
  assert.equal(await may(general, patriciaAlpha), true, 'the Directiva General');
  await fails(anon.rpc('can_invite', { p_member: isabelBeta.id }), 'asking without signing in');
});

test('nobody signs herself up: an email that is not in the directory gets no account and no link', async () => {
  const stranger = `nadie-${Date.now()}@example.com`;
  const refused = ({ data, error }, what) => {
    assert.ok(error, `${what} should have been refused`);
    assert.notEqual(error.status, 429, `${what} was only held back for asking too often: run the tests again in a minute`);
    assert.equal(data.user, null);
  };
  // What the sign-in page asks for: a link, never a new account.
  refused(await client().auth.signInWithOtp({ email: stranger, options: { shouldCreateUser: false } }), 'a link for an email with no account');
  // What anyone can ask Supabase for with the site's public key. The database refuses the account.
  refused(await client().auth.signInWithOtp({ email: stranger }), 'a link that makes the account on the way');
  refused(await client().auth.signUp({ email: stranger, password: DEMO_PASSWORD }), 'signing up with a password');
});

function byId(list, id) {
  return list.find((m) => m.id === id);
}
