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

New designs, New variation and photo-free creative advice use a local selection of open-access artworks. One botanical study guides the living line, a landscape suggests depth, and a craft or light study suggests a joint or focal contrast. Open Behind this design on the result or artwork for the idea and sources. Advice has a Visual references disclosure. Opening a credit visits the museum without sending the page referrer. Ordinary edits, critiques, construction plans and advice on a photo receive no museum images. The artist's photograph, if chosen, is always first. No private photo enters the reference library.

The worker reserves a spatial direction, a material treatment and source IDs in the existing daily usage transaction. It excludes the last seven spatial directions and their sources and the last five treatment indices across creative requests within that UTC day. Retries reuse the job's plan. The plan guides the model and cannot guarantee visual uniqueness or physical feasibility. Check actual dimensions, balance, hydration, side views, class rules and permitted plant material before building.

The operator can populate a fresh H: runtime with `node flora/discover.mjs` using FLORA_RUNTIME. Use the optional `--extend` flag to keep existing entries and fetch missing topics only. This manual import uses fixed public search terms against the [Cleveland Museum of Art Open Access API](https://openaccess-api.clevelandart.org/). It accepts only CC0 web images and writes content-addressed WebP studies and source metadata under discovery. Never put that directory in Git or Hosting. Review the images before changing the ID selection in interpret.mjs. Keep the previous catalogue for rollback when refreshing. A worker restart loads only reviewed records with matching hashes. Check the verified count in the startup log (120 at first release). A missing catalogue degrades to composition guidance alone. Each output receipt lists only the references actually supplied. No network search, extra model call or scheduled refresh runs with a request.

## Operator

Install the dependencies from this directory's package and lock files in an isolated runtime. On Windows set FLORA_RUNTIME to that absolute H-drive directory. Use Node 20 or newer, native Codex signed into ChatGPT and existing operator ADC with Firestore permissions. No API keys or commercial fallback. Run from the repository root.

```powershell
$file = (Resolve-Path '.\flora\launch.vbs').Path
Start-Process -FilePath "$env:SystemRoot\System32\wscript.exe" -ArgumentList ('"' + $file + '" "' + $env:FLORA_RUNTIME + '"') -WindowStyle Hidden -WorkingDirectory $env:FLORA_RUNTIME
```

The owner's Windows Startup shortcut invokes this same windowless launcher at sign-in. Remove the Flora Atelier shortcut from the user's Startup folder to disable automatic startup. A session mutex prevents duplicate launches. The launcher waits for the worker to exit and retries at most four unexpected exits with increasing delays and jitter. It has no periodic trigger or public PC endpoint. One Firestore watch listens for outstanding jobs while signed in. Each provider call has a five-minute deadline. The PC must be awake, connected and signed in to process work. The settings report shows the last observed activity. The native client runs ephemeral, isolated turns with shell, apps, plugins, memories and web search disabled. Its built-in image tool writes to its own generated_images area. Only bytes tied to the exact native thread are accepted. The model name in a receipt identifies the orchestrating Codex model. The underlying image model is not exposed.

The operator runtime pins @openai/codex 0.177.4 under native-0.177.4 for GPT-6.3 Astra reasoning. FLORA_REASON_CODEX may point at another supported native executable. Image generation and editing use the existing FLORA_CODEX or global CLI with GPT-6.2 Sol. Only an explicit unsupported-default-model response permits a native Sol reasoning retry, recorded in the receipt. No paid provider is configured.

Set FLORA_REASON_MODEL, FLORA_GENERATE_MODEL and FLORA_EDIT_MODEL independently before launch. The corresponding _PROVIDER variables accept native. Unknown adapters fail closed. Other provider integrations require separate approval and implementation. The limits are ten reserved images and twenty-five text turns across the studio per UTC day. Retries reserve capacity again. Jobs use short renewable leases, immutable per-output receipts and a three-attempt limit. Interrupted attempts may consume capacity without a saved result.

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
