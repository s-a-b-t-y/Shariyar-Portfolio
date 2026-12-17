# KHONDOKAR THANVIR SHARIA — Portfolio

Standalone Next.js App Router portfolio backed by Firebase Firestore and a folder-based media workflow (`public/media/` + `content/`).

## 1. Routes & Navigation

Exact 4 public routes and navbar labels:

- `/` — **Home**: Centered typographic/visual editorial cover, 3-part Profile section (portrait, introduction, skills/experience), optional Collaborators row, alternating Selected Projects spreads, and closing Contact panel + shared footer.
- `/photography` — **Photography**: Mixed portrait and landscape stills spreads with lazy loading below the fold and an accessible fullscreen lightbox viewer (`ArrowLeft`, `ArrowRight`, `Escape`, focus restoration).
- `/shoot` — **Shoot**: Cinema-wide Main Showreel showcase followed by project spread groups (lead film/frame, supporting stills, brief credits) and an accessible video/stills dialog that pauses playback on close.
- `/contact-info` — **Contact Info**: Clean matte-charcoal layout showing populated client bio, availability, representation, email, phone, WhatsApp, location, social/reel links, and a direct inquiry composer stored in Firestore.

## 2. Local Setup & Commands

```bash
npm install
cp .env.example .env
npm run media:sync
npm run dev
```

Open `http://localhost:3000`.

### Scripts

- `npm run dev` — start the local Next.js development server on port `3000`.
- `npm run media:sync` — scan `public/media/` and `content/` to verify media slots, shoot slugs, and metadata JSON files.
- `npm run build` / `npm run start` — build and serve the production Next.js app.
- `npm run lint` — run TypeScript strict checking (`tsc --noEmit`) and ESLint (including `@firebase/eslint-plugin-security-rules` on `firestore.rules`).

## 3. Media Drop Folders & Missing-Asset Notes

Until a client hero still/clip, portrait photo, collaborator logos, or shoot media are supplied, the site keeps missing fields intentionally quiet (typographic cover, monogram portrait plate, no placeholder instructions shown on live pages). Drop client assets into these exact folders without editing application code:

| Asset | Destination Folder |
| --- | --- |
| Brand logo & favicon | `public/media/brand/` |
| Profile portrait image | `public/media/profile/` |
| Approved collaborator / client logos | `public/media/collaborators/` |
| Homepage cover still or clip | `public/media/hero/` |
| Photography gallery (portrait & landscape) | `public/media/photography/` |
| Main showreel & poster | `public/media/showreel/` |
| Shoot videos | `public/media/shoot/<project-slug>/videos/` |
| Shoot supporting stills | `public/media/shoot/<project-slug>/photos/` |
| Shoot covers & video posters | `public/media/shoot/<project-slug>/posters/` |

### Content Configuration (`content/`)

- `content/site.json`:
  - `siteName`, `professionalTitle`, `location`, `bio`, `availabilityNote`
  - `skills`: array of skill/discipline strings (e.g. `["Cinematography", "Color & Editing", "Commercial Directing"]`)
  - `experience`: array of `{ "role", "organization", "period" }`
  - `collaborators`: optional array of `{ "name", "file", "url" }` (any image placed in `public/media/collaborators/` is also auto-discovered)
  - `contact`: `email`, `phone`, `whatsapp`, `representation`, `socials`
  - `media`: `logo`, `favicon`, `portrait` (`file`, `alt`), `hero` (`file`, `poster`, `alt`), `showreel` (`file`, `poster`, `title`, `alt`, `caption`)
  - `photography`: optional ordering, `alt`, and `caption` per filename
- `content/shoots/<project-slug>.json`:
  - Copy `content/shoots/example.json` and set `"published": true` with `title`, `category`, `year`, `role`, `description`, `cover`, `videos`, and `photos`.
  - `example-shoot` and `example.json` are excluded from live output.
- After dropping media or updating JSON metadata, run `npm run media:sync` to validate and refresh the browser.

## 4. Firebase Firestore & Security Rules

- Firebase configuration is stored in `firebase-applet-config.json` and initialized in `lib/firebase/client.ts` with `firebaseConfig.firestoreDatabaseId`.
- Schema blueprint is documented in `firebase-blueprint.json`, and security rules are enforced in `firestore.rules`:
  - Published portfolio settings, published shoots, and available media assets are publicly readable; administrative modifications require verified admin authentication.
  - Visitor messages submitted via the Direct Mail composer write directly into `/contactInquiries/{inquiryId}` (`status: 'new'`, strict schema/regex/timestamp validation), while reading or managing inquiries (`get`, `list`, `update`, `delete`) is restricted strictly to verified administrators.
