# Eta Gamma Delta

This is the website and private members' directory of Eta Gamma Delta (ΗΓΔ), a Puerto Rican
sorority founded in 1928, with active chapters on four campuses and alumnae Zonas in Puerto Rico
and Florida. The domain is still to confirm (`src/settings.ts`). Spanish first, and English.

**Status: DEMO.** Built to show the Eta before they sign (proposal in Esensee_Solutions,
`docs/proposals/eta-gamma-delta/`). If they sign, they're a **Client** on the Custom Plan.

Read `docs/brief.md` (the Design brief) before changing anything. Every change is checked against it.

## Words

Use these in code, commits and pull requests.

- **Estable**: the business that builds and runs this site. The owner, working with AI assistants.
- **Client** (or **Founding Partner**): the Eta. Never "customer" or "user" for them.
- **Customer**: someone who buys from the Eta. The people this site is for.
- **Design brief**: `docs/brief.md`. The business, its Customers, the site's one job, and the one detail only this business has.
- **Site kit**: the invisible parts every Client site has (SEO, language switch, contact buttons, build and deploy). Never the look. Here they are plain files, listed in `README.md`; they become a private package later.
- **Update**: a small content change the Eta asks for (text, prices, hours, photos).
- **Change request**: anything bigger than an Update (a new page or section, a new feature).
- **Launch**: the day the site is live on `[domain]` and the Mailboxes work.

## How the site works

- Astro, static output: `npm run dev` to work, `npm run build` to make `dist/`. Details in `README.md`.
- All copy lives in `src/content/site.ts`, under each language with the same keys. Components look text up with `t('key')`.
- The business's facts (name, domain, languages, phone, address, brand color) are in `src/settings.ts`.
- Every page is listed once in `src/pages.ts`.
- Cloudflare serves `dist/` from the Worker `[worker]` (`wrangler.jsonc`). There is no Worker code.

## From pull request to live

Every change reaches the site the same way. The pull request is the unit of approval.

1. **Pull request.** GitHub Actions (`.github/workflows/site.yml`) checks and builds it, uploads
   it as a preview version and comments its link on the pull request:
   `https://pr-<number>-[worker].<account>.workers.dev`.
2. **Approval.** Estable opens the preview link on a phone. For a Design direction or a Change
   request, Estable sends the link to the Eta and waits for their yes. The link only
   shows the change; approving is the yes, and nothing goes live from it.
3. **Merge into `main`.** GitHub Actions deploys it: the change is live within a minute.

Where "live" is:

- **Before Launch**: the Worker's own address, `https://[worker].<account>.workers.dev`.
- **From Launch**: `https://[domain]` only, with `www` forwarding to it. At Launch, the pull
  request that connects the domain adds the `routes` custom domain in `wrangler.jsonc` and sets
  `"workers_dev": false`, so the site answers on one address. `"preview_urls": true` stays
  written out, which keeps step 1's preview links working.
- **Going back**: `npx wrangler rollback` returns to the previous version. A Paused site is a new
  version (the Paused site page), and restoring is a rollback to the version before it.

Links sent to the Eta or anyone outside Estable are preview links (for a yes) or
`https://[domain]` (after Launch).

## Rules

- **Update or Change request.** If a request is more than text, prices, hours, photos or links,
  stop and say it's a Change request. *Client:* Estable quotes it first. *Founding Partner:*
  Estable decides on it first. Build it after the yes.
- **The look belongs to this site.** [Palette, fonts, the one visual detail] (see `README.md`).
  The brand color is `BRAND` in `src/settings.ts`, which sets `--brand` on `:root` and
  `<meta name="theme-color">`; the Credit in the footer takes its mark's color from there.
  Every design choice comes from the brief, never from another site.
- **Every language together.** Every text change is made in [Spanish and English] in the same pull request.
- **What the site never says** (from the brief): [the brief's Avoid list]. The same list is `NEVER_SAY` in `check.mjs`.
- **Sitemap, robots and llms.** The site always answers with `/sitemap.xml`, `/robots.txt` and
  `/llms.txt`, made from `src/pages.ts`. A new page is added there in the same pull request, and
  `robots.txt` never blocks AI crawlers. If a page or fact changes (hours, phone, address,
  services), check `llms.txt` says the same.
- **Legal pages.** If the site starts setting cookies or tracking, including Cloudflare Web
  Analytics, the Privacy Policy changes in the same pull request.
- **Phone first.** No horizontal scroll at 390px. WCAG AA contrast, and the reduced-motion setting respected.
- **Secrets live in GitHub.** The Cloudflare token and account ID are organization secrets; the
  repository holds none.

## Working

- Work on a branch and open a pull request into `main`. Merging puts the site live.
- Before every pull request: `npm run check` and `npm run build`, then the change in a
  browser at phone width, in every language.

## The members' directory

Pages under `/entrar/` and `/directorio/` are a members-only app. They're static pages; each
one's script (`src/directorio/`) signs the sister in with Supabase and fills itself in from the
database. One profile page (`/directorio/hermana/?id=…`) shows whichever sister was chosen.
Nothing about any sister is ever in a built file.

- **Who sees and changes what is decided in the database**, never only in the pages:
  `supabase/migrations/`. A sister sees everyone minus what others hid, and edits her own
  profile, but not her name, email, status, Iniciación or cargo. A chapter or Zona board runs its own
  sisters: adds them, corrects an email (which resends the invitation), marks one inactiva or
  Capítulo Eterno, moves a graduate to her Zona, names its next board and writes its own page's
  history. Nobody is removed for being inactive: a sister is activa, inactiva (she didn't pay the
  year's cuota) or in the Capítulo Eterno, and only the Directiva General removes one, and only if
  she resigned. The Archivo Histórico (the Directiva General and the Encargada del Archivo, named
  in `archivists`) keeps the record: the positions, committees and recognitions on each sister's
  profile; the Listados (Expresidentas, Cuadro de Honor, medals and the Capítulo Eterno, where a
  name can be on record without a profile in the directory); and the lists of names under
  Administrar → Archivo. Someone signed in who isn't in `members` sees nothing.
- **`npm test` must pass before any change to the database or the directory ships.** It signs
  in as each demo role and checks each one sees and changes only what she should. Add a test
  with every new rule. Also check Supabase's security advisor after any database change.
- **An account exists only for a sister.** Supabase emails a sign-in link to any address that
  has an account, so the database keeps accounts to sisters: it refuses a new one unless a board
  already added that email, and removes a sister's account when she is removed, when her board
  changes her email, or when she joins the Capítulo Eterno (`supabase/migrations/…_cuentas.sql`,
  `…_archivo_y_estados.sql`). Nobody signs herself up.
- **Never put a secret key in the site.** `src/directorio/config.ts` holds the public URL and
  publishable key only.
- Sister data reaches the page with `textContent` (`h()` in `src/directorio/app.ts`), never as HTML.
- Copy for the directory is the `dir.*` keys in `src/content/site.ts`.
- The names the Archivo picks from are the `titles` table, kept under Administrar → Archivo: add
  and remove only, and removing a name leaves what sisters already hold. Presidenta, Miembro
  Residente, Sorora del Año, Presidenta General and the Cuadro de Honor's three medals are fixed,
  because the pages find them by name.
- `supabase/seed-listas.sql` loads the Listados from the Eta's Anuario 2025-2026 (Expresidentas,
  medals, Capítulo Eterno). It only adds, so running it again changes nothing. Check the lists
  with the Encargada del Archivo before loading them into the real directory.

### Demo only, to remove before real sisters are added

- `src/directorio/demo.ts`, the "entra como…" buttons on `/entrar/` and the DEMO line on the homepage.
- The demo database (`eta-directorio-demo`, project `impxoowvtpljoxbojdir` in scasellas's Supabase org, free plan;
  pauses after a week unused). The real one goes on Pro in an org under the LLC.
- `supabase/seed-demo.sql` (made-up sisters; `node scripts/demo-seed.mjs` writes it, running it
  resets the demo) and the four demo sign-ins.

### Still to build for the real directory

- Emails are built: the `invitar` function (`supabase/functions/invitar/`) sends a sister her
  invitation, or a sign-in link if she already has an account, after `can_invite` says the caller
  runs her chapter or Zona. The Spanish templates are `supabase/emails/`, pasted into Supabase.
  Supabase sends them through custom SMTP: the demo uses Estable's Google Workspace (an app
  password); the real directory moves to GoHighLevel's LC Email SMTP (a dedicated sending domain
  in GHL, its SMTP credentials pasted into Supabase), and the real domain goes into Supabase's
  Site URL and Redirect URLs. Changing sender is a Supabase setting, not code.
- In Supabase, turn off **Allow new users to sign up** (Authentication → Sign In / Providers):
  an invitation is then the only way to get an account. It is still on in the demo. The
  database already refuses an account for an email that isn't in `members`; the setting also
  stops someone registering a sister's email, with a password of their own, before her board
  invites her.
- The design from the brief, and loading the Eta's real list. (Photos are built: private
  bucket `fotos`, one `<member id>.jpg` each, rules in `supabase/migrations/…_fotos.sql`.)
