// Signs in as each demo role against the demo database and checks each one sees and changes
// only what she should. Every change it makes, it undoes.
//
//   npm test
//
// Needs the demo data (supabase/seed-demo.sql). These are the rules the proposal promises, so
// a failure here means the directory is not safe to show anyone.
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

// Sisters the tests look at (from the demo data).
const general_ = await rows(general.from('members').select('id, email, group_id, phone, position, status'));
const byEmail = (e) => general_.find((m) => m.email === e);
const camila = byEmail('demo-hermana@example.com'); // the demo sister, Beta
const carmenBeta = byEmail('carmen.feliciano16@example.com'); // Beta, hides her phone
const isabelBeta = byEmail('isabel.colon12@example.com'); // Beta, shows her phone
const patriciaAlpha = byEmail('patricia.martinez7@example.com'); // Alpha, hides her phone
const paulaBeta = byEmail('paula.maldonado20@example.com'); // Beta, graduates in a test

test('the demo data is there', async () => {
  assert.equal(general_.length, 107);
  for (const m of [camila, carmenBeta, isabelBeta, patriciaAlpha, paulaBeta]) assert.ok(m);
  assert.equal((await rows(general.from('service_history').select('id'))).length, 28);
  assert.equal((await rows(general.from('awards').select('id'))).length, 12);
});

test('someone not signed in sees nothing', async () => {
  await fails(anon.rpc('directory'), 'the directory without signing in');
  assert.deepEqual(await rows(anon.from('members').select('id')), []);
  assert.deepEqual(await rows(anon.from('groups').select('id')), []);
});

test('a sister sees everyone, minus what others hid', async () => {
  const dir = await rows(hermana.rpc('directory'));
  assert.equal(dir.length, 107);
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
  await fails(hermana.from('members').update({ status: 'alumna' }).eq('id', camila.id), 'changing her status');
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

test("Beta's board adds and removes Beta sisters, and names Beta's next board", async () => {
  const [added] = await rows(directiva.from('members').insert({ first_name: 'Nueva', last_name: 'Prueba', email: 'nueva@example.com', group_id: 'beta' }).select('id, user_id'));
  assert.equal(added.user_id, null);
  await rows(directiva.from('members').delete().eq('id', added.id).select('id'));
  await fails(directiva.from('members').insert({ first_name: 'X', last_name: 'Y', group_id: 'alpha' }), 'adding to Alpha');

  const [board] = await rows(directiva.from('admins').insert({ member_id: isabelBeta.id, group_id: 'beta' }).select('id'));
  await rows(directiva.from('admins').delete().eq('id', board.id).select('id'));
  await fails(directiva.from('admins').insert({ member_id: isabelBeta.id, group_id: null }), 'naming a Directiva General');
  await fails(directiva.from('admins').insert({ member_id: patriciaAlpha.id, group_id: 'alpha' }), "naming Alpha's board");
  await fails(directiva.from('admins').insert({ member_id: patriciaAlpha.id, group_id: 'beta' }), 'putting an Alpha sister on Beta’s board');
});

test('a graduate moves to her Zona, and only the right people can move her', async () => {
  await rows(directiva.rpc('move_member', { p_member: paulaBeta.id, p_to: 'zona-beta' }));
  let paula = byId(await rows(general.from('members').select('id, group_id, status')), paulaBeta.id);
  assert.deepEqual([paula.group_id, paula.status], ['zona-beta', 'alumna']);
  await fails(directiva.rpc('move_member', { p_member: paulaBeta.id, p_to: 'beta' }), "moving a sister who's no longer Beta's");

  const log = await rows(general.from('moves').select('member_id, from_group, to_group').eq('member_id', paulaBeta.id));
  assert.deepEqual(log.at(-1), { member_id: paulaBeta.id, from_group: 'beta', to_group: 'zona-beta' });

  await rows(general.rpc('move_member', { p_member: paulaBeta.id, p_to: 'beta' }));
  await rows(general.from('members').update({ status: 'activa' }).eq('id', paulaBeta.id).select('id'));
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

test('every sister sees the Archivo Histórico; only the board of an entry\'s group (or the Directiva General) keeps it', async () => {
  const history = await rows(hermana.from('service_history').select('member_id, group_id, kind, label').limit(1));
  assert.ok(history.length > 0, 'a sister sees service history');
  const honors = await rows(hermana.from('awards').select('member_id, group_id, year').limit(1));
  assert.ok(honors.length > 0, 'a sister sees awards');

  assert.deepEqual(await rows(anon.from('service_history').select('id')), [], 'service history without signing in');
  await fails(hermana.from('service_history').insert({ member_id: isabelBeta.id, group_id: 'beta', kind: 'committee', label: 'Comité de Prueba', started: 2024 }), 'a sister adding to the Archivo Histórico');

  const [added] = await rows(directiva.from('service_history').insert({ member_id: isabelBeta.id, group_id: 'beta', kind: 'committee', label: 'Comité de Prueba', started: 2024, ended: 2025 }).select('id'));
  assert.ok(added);
  await rows(directiva.from('service_history').delete().eq('id', added.id).select('id'));
  await fails(directiva.from('service_history').insert({ member_id: patriciaAlpha.id, group_id: 'alpha', kind: 'committee', label: 'Comité de Prueba', started: 2024 }), "Beta's board adding to Alpha's history");

  const [award] = await rows(general.from('awards').insert({ member_id: isabelBeta.id, group_id: 'beta', year: 2024 }).select('id'));
  assert.ok(award);
  await rows(general.from('awards').delete().eq('id', award.id).select('id'));
  await fails(directiva.from('awards').insert({ member_id: patriciaAlpha.id, group_id: 'alpha', year: 2024 }), "Beta's board naming Alpha's Sorora del Año");
});

test("a sister's trajectory: a board adds and removes only its own chapter's entries; the Directiva General's are its own", async () => {
  const count = async (table) => (await rows(general.from(table).select('id'))).length;
  const [service, honors] = [await count('service_history'), await count('awards')];
  const vice = { kind: 'position', label: 'Vicepresidenta', started: 2024, ended: 2025 };

  // What a sister did in Beta is Beta's board's to record, wherever she is today.
  const [served] = await rows(directiva.from('service_history').insert({ member_id: patriciaAlpha.id, group_id: 'beta', ...vice }).select('id'));
  assert.ok(served, "Beta's board recording a term served in Beta");
  assert.deepEqual(await rows(hermana.from('service_history').delete().eq('id', served.id).select('id')), [], 'a sister removing an entry');
  await fails(directiva.from('service_history').insert({ member_id: patriciaAlpha.id, group_id: 'beta', ...vice }), 'the same entry twice');
  await fails(directiva.from('service_history').insert({ member_id: isabelBeta.id, group_id: 'beta', ...vice, started: 2025, ended: 2024 }), 'a term that ends before it starts');
  assert.equal((await rows(directiva.from('service_history').delete().eq('id', served.id).select('id'))).length, 1);

  // Another chapter's entries stay as they are.
  const [alphas] = await rows(general.from('service_history').select('id').eq('group_id', 'alpha').limit(1));
  assert.deepEqual(await rows(directiva.from('service_history').delete().eq('id', alphas.id).select('id')), [], "Beta's board removing Alpha's entry");
  assert.deepEqual(await rows(directiva.from('service_history').update({ label: 'X' }).eq('id', alphas.id).select('id')), [], "Beta's board rewriting Alpha's entry");

  // A position on the Directiva General (no chapter or Zona) is the Directiva General's alone.
  await fails(directiva.from('service_history').insert({ member_id: isabelBeta.id, group_id: null, ...vice }), "Beta's board naming a Directiva General position");
  const [national] = await rows(general.from('service_history').insert({ member_id: isabelBeta.id, group_id: null, ...vice }).select('id'));
  assert.deepEqual(await rows(directiva.from('service_history').delete().eq('id', national.id).select('id')), [], "Beta's board removing a Directiva General position");
  await fails(general.from('service_history').insert({ member_id: isabelBeta.id, group_id: null, ...vice }), 'the same Directiva General position twice');
  assert.equal((await rows(general.from('service_history').delete().eq('id', national.id).select('id'))).length, 1);

  // Sorora del Año: named by the chapter's own board, once per sister and year.
  await fails(hermana.from('awards').insert({ member_id: camila.id, group_id: 'beta', year: 2024 }), 'a sister naming herself Sorora del Año');
  const [honor] = await rows(directiva.from('awards').insert({ member_id: isabelBeta.id, group_id: 'beta', year: 2024 }).select('id'));
  assert.ok(honor, "Beta's board naming Beta's Sorora del Año");
  await fails(general.from('awards').insert({ member_id: isabelBeta.id, group_id: 'beta', year: 2024 }), 'the same Sorora del Año twice');
  assert.deepEqual(await rows(hermana.from('awards').delete().eq('id', honor.id).select('id')), [], 'a sister removing a Sorora del Año');
  assert.equal((await rows(directiva.from('awards').delete().eq('id', honor.id).select('id'))).length, 1);
  const [alphaHonor] = await rows(general.from('awards').select('id').eq('group_id', 'alpha').limit(1));
  assert.deepEqual(await rows(directiva.from('awards').delete().eq('id', alphaHonor.id).select('id')), [], "Beta's board removing Alpha's Sorora del Año");

  assert.deepEqual([await count('service_history'), await count('awards')], [service, honors], 'everything this test added is gone');
});

test("the lists of positions, committees and recognitions: a board keeps its own chapter's, the Directiva General the sorority's, and the fixed names stay", async () => {
  const count = async (table) => (await rows(general.from(table).select('id'))).length;
  const [names, honors] = [await count('titles'), await count('awards')];
  const premio = { kind: 'award', label: 'Premio de Prueba' };

  // Every sister sees the lists; only a board adds to them.
  assert.ok((await rows(hermana.from('titles').select('id'))).length >= 6, 'a sister sees the lists');
  assert.deepEqual(await rows(anon.from('titles').select('id')), [], 'the lists without signing in');
  await fails(hermana.from('titles').insert({ ...premio, group_id: 'beta' }), 'a sister adding to a list');

  // A board adds to its own chapter's list and nobody else's; the sorority's is the Directiva General's.
  const [betas] = await rows(directiva.from('titles').insert({ ...premio, group_id: 'beta' }).select('id'));
  assert.ok(betas, "Beta's board adding a recognition of its own");
  await fails(directiva.from('titles').insert({ kind: 'award', label: 'premio de prueba', group_id: 'beta' }), 'the same name twice');
  await fails(directiva.from('titles').insert({ ...premio, group_id: 'alpha' }), "Beta's board adding to Alpha's list");
  await fails(directiva.from('titles').insert({ ...premio, group_id: null }), "Beta's board adding to the sorority's list");
  await fails(directiva.from('titles').insert({ kind: 'award', label: 'Otro de Prueba', group_id: 'beta', fixed: true }), 'adding a name nobody could remove');
  const [everyones] = await rows(general.from('titles').insert({ kind: 'position', label: 'Cargo de Prueba', group_id: null }).select('id'));
  assert.ok(everyones, "the Directiva General adding to the sorority's list");
  assert.deepEqual(await rows(directiva.from('titles').delete().eq('id', everyones.id).select('id')), [], "Beta's board removing from the sorority's list");
  assert.deepEqual(await rows(hermana.from('titles').delete().eq('id', betas.id).select('id')), [], 'a sister removing from a list');
  assert.deepEqual(await rows(directiva.from('titles').update({ label: 'X' }).eq('id', betas.id).select('id')), [], 'renaming a name on a list');

  // The names a chapter's page finds its entries by stay, whoever asks.
  const [presidenta] = await rows(general.from('titles').select('id').eq('label', 'Presidenta'));
  assert.deepEqual(await rows(general.from('titles').delete().eq('id', presidenta.id).select('id')), [], 'removing Presidenta from the list');

  // A recognition is kept under its name: the new one sits beside Sorora del Año, the same year.
  const year = 2024;
  const [named] = await rows(directiva.from('awards').insert({ member_id: isabelBeta.id, group_id: 'beta', award: premio.label, year }).select('id, award'));
  assert.equal(named.award, premio.label);
  const [sorora] = await rows(directiva.from('awards').insert({ member_id: isabelBeta.id, group_id: 'beta', year }).select('id, award'));
  assert.equal(sorora.award, 'Sorora del Año');
  await fails(directiva.from('awards').insert({ member_id: isabelBeta.id, group_id: 'beta', award: premio.label, year }), 'the same recognition twice');

  // The Directiva General gives its own, with no chapter or Zona; a board can't.
  await fails(directiva.from('awards').insert({ member_id: isabelBeta.id, group_id: null, award: premio.label, year }), "Beta's board giving a Directiva General recognition");
  const [national] = await rows(general.from('awards').insert({ member_id: isabelBeta.id, group_id: null, award: premio.label, year }).select('id'));
  assert.ok(national, 'the Directiva General giving a recognition of its own');
  await fails(general.from('awards').insert({ member_id: isabelBeta.id, group_id: null, award: premio.label, year }), 'the same Directiva General recognition twice');
  assert.deepEqual(await rows(directiva.from('awards').delete().eq('id', national.id).select('id')), [], "Beta's board removing a Directiva General recognition");

  // Taking a name off a list leaves what was already written under it.
  assert.equal((await rows(directiva.from('titles').delete().eq('id', betas.id).select('id'))).length, 1);
  assert.equal((await rows(hermana.from('awards').select('id').eq('id', named.id))).length, 1, 'a recognition outlives its name on the list');

  for (const id of [named.id, sorora.id, national.id]) assert.equal((await rows(general.from('awards').delete().eq('id', id).select('id'))).length, 1);
  assert.equal((await rows(general.from('titles').delete().eq('id', everyones.id).select('id'))).length, 1);
  assert.deepEqual([await count('titles'), await count('awards')], [names, honors], 'everything this test added is gone');
});

test("a chapter's own board keeps its history and founding year; nobody else can", async () => {
  const betaBefore = byId(await rows(general.from('groups').select('id, history').eq('id', 'beta')), 'beta').history;

  const blocked = await rows(directiva.from('groups').update({ history: 'cambiado' }).eq('id', 'alpha').select('id'));
  assert.deepEqual(blocked, [], "Beta's board editing Alpha's history should be refused");

  await rows(directiva.from('groups').update({ history: 'Historia de prueba' }).eq('id', 'beta').select('id'));
  assert.equal(byId(await rows(general.from('groups').select('id, history').eq('id', 'beta')), 'beta').history, 'Historia de prueba');
  await rows(general.from('groups').update({ history: betaBefore }).eq('id', 'beta').select('id'));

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
