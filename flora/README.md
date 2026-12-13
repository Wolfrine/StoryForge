# Flora Atelier

An invite-only, shared studio on the dedicated `flora-atelier` Hosting site. Only the four public shell files belong in Hosting. The cover is an original AI-generated still life. No private work belongs in Git, Hosting, or the StoryForge content pipeline.

## Studio access

An operator initializes the first owner in Firestore with a verified Google email as the lowercase document ID under `flora/v1/members`, with the same email field, admin set to true and created in milliseconds. Web clients cannot grant administrator rights. In the studio sign in with Google and use Settings → Studio access to add or revoke a verified Google account. This shares the entire studio. Send the site address separately. Export sends the selected image file only. Speech recognition is optional and may use the browser's speech service.

All work, briefs, approved preferences, jobs, images and receipts live under `flora/v1`. The server checks membership, verified email and Google sign-in. Client uploads are re-encoded to bounded JPEG images. Keep full-resolution originals elsewhere. Image exports are copies. Revoking access cannot retrieve exported copies. The app retains job history and uses memory for the open view. It restores the study from Firestore and a tab-local route. Unsubmitted text and file selections do not survive reload.

## Operator

Install the dependencies from this directory's package and lock files in an isolated runtime. On Windows set FLORA_RUNTIME to that absolute H-drive directory. Use Node 20 or newer, native Codex signed into ChatGPT and existing operator ADC with Firestore permissions. No API keys or commercial fallback. Run from the repository root.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\flora\start-worker.ps1 -Runtime $env:FLORA_RUNTIME
```

A session listens for queued work for eight hours. Run one session at a time. No scheduler or public PC endpoint. Closing the PC leaves jobs in Firestore. Restart the session to resume. The settings report is the last observed state, not a heartbeat. The native client runs ephemeral, isolated turns with shell, apps, plugins, memories and web search disabled. Its built-in image tool writes to its own generated_images area. Only bytes tied to the exact native thread are accepted. The model name in a receipt identifies the orchestrating Codex model. The underlying image model is not exposed.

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