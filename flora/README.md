# Flora Atelier

An invite-only, shared studio on the dedicated `flora-atelier` Hosting site. Only the four public shell files belong in Hosting. The cover is an original AI-generated still life. No private work belongs in Git, Hosting, or the StoryForge content pipeline.

## Studio access

An operator initializes the first owner in Firestore with a verified Google email as the lowercase document ID under `flora/v1/members`, with the same email field, admin set to true and created in milliseconds. Web clients cannot grant administrator rights. In the studio sign in with Google and use the account icon → Administration → Studio access to add or revoke a verified Google account. This shares the entire studio. Send the site address separately. Export sends the selected image file only. Speech recognition is optional and may use the browser's speech service.

All work, briefs, approved preferences, jobs, images and receipts live under `flora/v1`. The server checks membership, verified email and Google sign-in. Client uploads are re-encoded to bounded JPEG images. Keep full-resolution originals elsewhere. Image exports are copies. Revoking access cannot retrieve exported copies. The app retains job history and uses memory for the open view. It restores the last submitted study or artwork from Firestore using account-scoped navigation identifiers after authentication. Returning home clears the cold-start shortcut. Sign-out clears both navigation stores. Choose a portfolio reference explicitly for each new composition. Only that image is attached for inspiration. Captions remain in portfolio notes. Portfolio uploads check the file digest and existing thumbnails to avoid duplicates. Different views and crops still need visual review. Unsubmitted text and file selections stay in memory when moving from Studio to another tab in the app. They do not survive a reload.

## Artist workflow

Portfolio attribution comes from the member-only `flora/v1/preferences/artist-profile` record. The operator sets `name` and `club` privately. Omit `created` so the worker’s ordered creative preference query excludes this record. The client separates it from editable feedback. Keep identifying values out of the public shell.

Type or dictate in English or Hindi. Choose Create design for a visual concept or Ask for advice for a written answer. Photo offers camera capture and file selection. A photograph can be reviewed without adding a question. Options holds image count, class selection and optional portfolio inspiration. A class has its own idea field with its brief attached. The studio uses English interface copy, replies and generated titles. Artist input and private source notes remain intact. The two earlier Hindi conversations have separate English display fields on their private job records.

Continue working opens the latest turn. One completed design becomes the target for the next edit. For several designs, open the one to change. A new version keeps its parent, and the original can still be opened, exported or refined independently. The account menu contains creative preferences and sign-out. Only administrators see access controls and provider details.

## Visual research

Every new composition, multi-image edit, New variation and photo-free idea discussion starts with an isolated native reasoning turn. It interprets the artist’s request, class and recent directions, then proposes different questions to investigate. The worker searches live [iNaturalist](https://api.inaturalist.org/v1/docs/), [Wikimedia Commons](https://commons.wikimedia.org/) and [Cleveland Museum of Art](https://openaccess-api.clevelandart.org/) records. Only short public subject terms made up of lowercase dictionary words may go to those APIs. The subject of interest can be inferred from a search term. No photograph, whole prompt, chat history or portfolio caption is submitted to a search service. The selected private source still goes to the configured native model.

The worker checks the licence on the actual photograph or museum record, accepts CC0 only, restricts hosts, disables redirects and bounds time, image size and search volume. A visual editor sees the retrieved pictures together and chooses a pair for each composition. The image turn receives those actual pictures and an interpretation of specific observed details. A chosen artist photograph comes first. Previous ideas and source IDs in the UTC day’s recent history discourage repetition. A separate visual review sees the finished batch and compares it with craft criteria derived from portfolio review. The worker never attaches the full portfolio. Specific single edits, photo advice, critiques and construction requests stay focused on the original. Physical construction, side views and the full rules still need checking.

Open Behind this design for the review, source previews and credits. The optional Pinterest link opens a related public search only on request. No pins are scraped or treated as licensed inputs. Reference thumbnails are private and links suppress the page referrer. The immutable output receipt records source URLs, licences, image digests, search outcomes, selected concept, translation and provider calls. A review failure preserves the saved image and is disclosed separately.

If a live search yields too few results, saved museum studies can supplement them. The optional offline collection is maintained manually using `node flora/discover.mjs` with FLORA_RUNTIME on H:. Use `--extend` for missing topics. Only reviewed IDs with matching hashes are eligible. Keep this directory outside Git and Hosting. No scheduled discovery or refresh is required. If neither live nor reviewed sources suffice, the request stops before generation.

## Operator

Install the dependencies from this directory's package and lock files in an isolated runtime. On Windows set FLORA_RUNTIME to that absolute H-drive directory. Use Node 20 or newer, native Codex signed into ChatGPT and existing operator ADC with Firestore permissions. No API keys or commercial fallback. Run from the repository root.

```powershell
$file = (Resolve-Path '.\flora\launch.vbs').Path
Start-Process -FilePath "$env:SystemRoot\System32\wscript.exe" -ArgumentList ('"' + $file + '" "' + $env:FLORA_RUNTIME + '"') -WindowStyle Hidden -WorkingDirectory $env:FLORA_RUNTIME
```

The owner's Windows Startup shortcut invokes this same windowless launcher at sign-in. Remove the Flora Atelier shortcut from the user's Startup folder to disable automatic startup. A session mutex prevents duplicate launches. The launcher waits for the worker to exit and retries at most four unexpected exits with increasing delays and jitter. It has no periodic trigger or public PC endpoint. One Firestore watch listens for outstanding jobs while signed in. Each provider call has a five-minute deadline. The PC must be awake, connected and signed in to process work. The settings report shows the last observed activity. The native client runs ephemeral, isolated turns with shell, apps, plugins, memories and web search disabled. Its built-in image tool writes to its own generated_images area. Only bytes tied to the exact native thread are accepted. The model name in a receipt identifies the orchestrating Codex model. The underlying image model is not exposed.

The operator runtime pins @openai/codex 0.177.4 under native-0.177.4 for GPT-6.3 Astra reasoning. FLORA_REASON_CODEX may point at another supported native executable. Image generation and editing use the existing FLORA_CODEX or global CLI with GPT-6.2 Sol. Only an explicit unsupported-default-model response permits a native Sol reasoning retry, recorded in the receipt. No paid provider is configured.

Set FLORA_REASON_MODEL, FLORA_GENERATE_MODEL and FLORA_EDIT_MODEL independently before launch. The corresponding _PROVIDER variables accept native. Unknown adapters fail closed. Other provider integrations require separate approval and implementation. Set optional FLORA_DAILY_IMAGES and FLORA_DAILY_NOTES before launching the worker. Each is a nonnegative integer across the studio per UTC day. Zero pauses that category, unset defers to the native provider. Invalid values stop startup. The administrator sees the active settings. Provider usage limits and outages never trigger a paid switch or reset. Each creative batch reserves two planning turns and one image per requested output, plus one text review for the batch. Set FLORA_VISUAL_REVIEW=off to omit that review. Photo-free advice reserves planning and the answer. Ordinary photo requests reserve only their requested operations. A retry reserves outstanding operations again and skips stored outputs. Jobs use short renewable leases, immutable per-output receipts and a three-attempt limit. Interrupted attempts may consume capacity without a saved result.

## Release

From a verified main checkout, use the existing owner Firebase CLI and a separate build directory. For a Flora-only commit use the repository's [skip ci] convention so the default StoryForge deployment stays untouched.

```powershell
node flora/build.mjs $output
Push-Location $output
try { firebase-owner.cmd deploy --project lumio-forge --only hosting:flora-atelier --non-interactive }
finally { Pop-Location }
```

Do not deploy the root firestore.rules over the shared production policy. It omits independently managed applications. For changes to Flora rules inspect the current live release privately, then run `node flora/rules.mjs <reviewed-live-sha256>`. This replaces only the marked fragment, verifies the release and prints the previous ruleset ID for rollback. Coordinate any project-wide rules release with the other applications. Verify anonymous denial, the installed policy and signed-in use after releases.

For signed-out local design review on 127.0.0.1 the local studio uses only memory, has no cloud data, and disables AI. The deployed domain uses Google authentication.
