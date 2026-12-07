# Follow-ups

Running list of known work that is deliberately deferred. Keep each item
short, say *why* it matters, and link the place it was noticed. Tick items
off rather than deleting them so the history stays readable.

## Deployment / infrastructure

- ✅ **Automate WordPress theme deploys** — done for dev 2026-11-29. The
  theme deploys from GitHub Actions through SSM Run Command (PR preview →
  dev; release → dev, then prod), with lint, a smoke test and automatic
  rollback. See `documentation/AWS_DEPLOYMENT_GUIDE.md` → "WordPress Theme
  Deploys".
- ⬜ **Set prod up for automated theme deploys.** Deploy the prod stack,
  run `wordpress/scripts/register-ssm.sh prod`, set `THEME_ARTIFACTS_BUCKET`
  and `THEME_DEPLOY_DOCUMENT` on the `prod` GitHub Environment, then set the
  repository variable `THEME_DEPLOY_PROD=true`. Until then prod's theme is
  deployed by hand.
- ✅ **Dev migration to the Lightsail WordPress blueprint** — done
  2026-10-24, pulled forward by the critical PHP CVEs 2026-109618/19 (the
  Bitnami image was stuck on vulnerable PHP 8.2.28). Dev data is now a
  URL-rewritten prod clone. Details and the four-attempt war story:
  `archive/production_deployment_plan.md` Phase 1b.
- ⬜ **Rotate the prod media-uploader IAM access key**
  (`rae-portfolio-media-uploader-prod`): its secret was printed to a
  terminal session on 2026-10-24 while reading prod's `AS3CF_SETTINGS`
  from wp-config. Scoped to the media bucket, but rotate anyway (create new
  key → update `AS3CF_SETTINGS` in prod wp-config → delete old key).
- ⬜ Delete the pre-migration dev snapshot
  `rae-portfolio-wp-dev-pre-ls10-migration-20261024` (~$1/month for 20 GB)
  after dev has been stable for a week or so (~2026-11-01).
- ⬜ Old dev had 24 published media-projects; prod (and therefore the new
  dev clone) has 23. Probably an intentional prod-side edit since the
  2026-09 seeding, but worth a quick diff against the snapshot if anything
  seems missing. The pre-migration DB dump is not retained locally; the
  snapshot above holds it.
- ⬜ Verify unattended fresh-boot end to end (`archive/production_deployment_plan.md`
  Phase 1b item): the cloud-init deadlock fix (`systemd-run`) shipped with
  the dev migration but the migration itself needed one manual unblock
  before the fix existed, so no instance has yet booted clean with it.
- ⬜ Delete the old Vercel project (~1 week after the 2026-09 DNS cutover,
  once nothing points at it).
- ⬜ Rename the dev deploy role `github-deploy-dev` →
  `rae-portfolio-github-deploy-dev` (deploy dev stack → update the `dev`
  Environment's `AWS_DEPLOY_ROLE_ARN` → verify a dev deploy).
- ⬜ Prod WordPress still has the image's default `user` admin account —
  create the real admin, then drop/rotate `user`.
- ⬜ `sendmail` is missing on prod, so WordPress mail (password resets,
  contact-form notifications) silently fails. Pick SES or a mail plugin.
- ✅ (2026-10-03) WP Offload Media configured and backfilled on dev and
  prod. Root cause of the silent failure: the uploader IAM user couldn't
  read the bucket's ACL/public-access state, so the plugin sent ACLs the
  bucket rejects. Fixed in CDK (policy) and pinned `use-bucket-acls: false`
  on both. Procedure: `AWS_DEPLOYMENT_GUIDE.md` → "Media offload".
- ✅ (2026-12-02, #262) Dev's uploader user had two active access keys. The
  one last used on 2026-10-03 (the pre-rebuild dev instance) was deleted and
  a new key created for the dev instance. The other key is the one the
  local Docker WordPress uses.
- ✅ (2026-12-02, #262) Dev's Offload Media settings now live in an
  `AS3CF_SETTINGS` wp-config constant like prod. Dev had not offloaded
  anything since the 2026-10-24 rebuild; 375 attachments were backfilled.
- ⬜ Decide whether the local Docker WordPress should keep writing to the dev
  media bucket (it still holds a dev uploader key in its database).
- ✅ (2026-12-02, #260, PR #311) Instances locked down on dev and prod: SSH
  limited to `SSH_ALLOWED_CIDRS`, port 443 closed, and Apache refuses
  requests without CloudFront's `X-Origin-Verify` secret. Procedure:
  `AWS_DEPLOYMENT_GUIDE.md` → "Instance firewall and origin lock".
- ⬜ Confirm `rae-dev.com` is listed on the reCAPTCHA key's allowed domains.

## Dependencies

- ✅ (2026-10-25) React 19.3 (Dependabot #132, superseded by #188): merged
  solo as 19.3.1 and verified on dev via a manual `deploy-frontend.yml`
  dispatch — the Preview workflow deliberately skips Dependabot PRs, so
  dependency bumps never mint an RC; 19.3.1 confirmed in the served
  bundle, all REST endpoints + CORS + SPA routes green.
- ✅ (2026-10-25) jest 30.5 blocked by `@parcel/watcher` build script
  (#122, then #172): allowlisted `@parcel/watcher` in
  `infrastructure/pnpm-workspace.yaml` — reputable Parcel-team native
  watcher, only used by jest watch mode, never in CI.

## Features / content

- ⬜ **Media item gallery.** `MediaDetailPage.tsx` still renders hardcoded
  `picsum.photos` sample images. Plan: a "Gallery" meta box that picks
  ordered images from the media library (attachment IDs), API returns
  `{id,url,alt,caption}[]`, page drops the placeholders.
- ⬜ Album name on the turntable record label (fast-follow).
- ⬜ `songs.ts` album covers are hardcoded to
  `<api host>/wp-content/uploads/2026/09/<file>.webp` and so are served by
  the WordPress instance, not the media CDN. Deliberately left as-is
  (2026-10-03) until the turntable reads its songs from the media library.
  **Depends on Offload Media's `remove-local-file: false`** — flipping that
  deletes the local copies and 404s the covers. The CDN keys aren't
  predictable (object versioning adds a timestamp folder), so the fix is to
  resolve `source_url` from `/wp/v2/media` at runtime, not a host swap.
