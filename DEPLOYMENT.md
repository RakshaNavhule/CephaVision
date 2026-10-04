# CephaVision demo deployment

This deployment keeps the React app and FastAPI API on one Cloud Run origin. The model runs on CPU in the container; PostgreSQL stores account and study metadata; a private Cloudflare R2 bucket stores uploaded images and encrypted database backups. The app is configured for one allowlisted Google account, de-identified/demo images, and 30-day expiry.

## Before creating cloud resources

- Create a dedicated Google Cloud project for CephaVision. The unrelated Student Management System OAuth project is not used.
- Link a billing account and create a small budget alert. Alerts notify; they do not stop usage. Cloud Run's free compute allowance does not cover all Mumbai outbound network traffic. Artifact Registry storage above its included 0.5 GiB can also cost money.
- Create a Supabase Free project in the closest available region. Keep the database empty; do not copy local SQLite records. Use the shared session pooler connection URI on port 5432 (the app runs as a persistent Cloud Run service and native `pg_dump` needs session mode), and add `sslmode=require` if it is not already present. Daily use should reduce the chance of the documented inactivity pause; check project status during the first week.
- Create a private R2 bucket named `cephavision-private` and an R2 S3 token scoped to that bucket with object read/write. Set a lifecycle rule to expire every object after 30 days. This applies to `backups/` objects too.
- Create a new Google OAuth Web client dedicated to CephaVision and save its client ID as Secret Manager secret `cephavision-google-client-id`. The authorized JavaScript origin can be added after the first deploy reveals the service URL. Add secrets `cephavision-database-url`, `cephavision-r2-access-key`, `cephavision-r2-secret-key`, and `cephavision-backup-fernet-key`; Groq is optional and interpretation remains measurement-only if no key is set. Generate the backup key with Python: `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`.
- Grant the Cloud Run runtime service account access to those secrets. Give it Secret Manager Secret Accessor and Cloud Run's usual logging permissions. Give the Cloud Build service account Artifact Registry Writer, Cloud Run Admin, Service Account User for the runtime identity, and Secret Manager access needed for the deployed service.
- In `cloudbuild.yaml`, replace the default substitutions with your allowlisted email, Cloudflare account endpoint, bucket, and scheduler service account. The file contains no credentials.

## Checks before deployment

GitHub Actions runs the checks in `.github/workflows/ci.yml` on pushes and pull requests to `main`: frontend lint/build, backend syntax/workflow tests, Cloud Build YAML parsing, and a Docker image build. Wait for all three jobs to pass before creating the Cloud Build deployment trigger. Husky hooks are not required; the workflow is the shared check. Later, protect `main` and require these checks before merging if Cloud Build is set to deploy every push.

## First deployment

1. In Google Cloud, enable Cloud Run, Cloud Build, Artifact Registry, Secret Manager, Cloud Scheduler, and the Cloud Build GitHub app. Create an Artifact Registry Docker repository named `cephavision` in `asia-south1`.
2. Connect the public `RakshaNavhule/CephaVision` GitHub repository to Cloud Build. Do not add sample X-rays, `.env`, SQLite files, upload folders, reports, or backups to Git. One bundled sample contains a visible patient name, age, date, and imaging facility. The Docker build excludes all sample images.
3. Run the initial build from the connected repository using the `cloudbuild.yaml` config and substitutions. The service is internet reachable at the Cloud Run URL, but API records require a signed-in account whose email matches `CEPHAVISION_ALLOWED_EMAILS`; open registration is disabled. The first Google sign-in for that allowlisted email creates its account. Other Google accounts are rejected.
4. After the first build, copy the Cloud Run `status.url` and add that URL as an authorized JavaScript origin for the new OAuth client. Do not reuse another application's client credentials.
5. Configure Cloud Scheduler in `asia-south1` with two HTTP POST jobs: daily `/api/internal/maintenance/cleanup`, and weekly `/api/internal/maintenance/backup`. Use a dedicated service account as the OIDC identity, set the OIDC audience to the exact Cloud Run service URL, and set its email as `_SCHEDULER_SA` / `CEPHAVISION_SCHEDULER_SERVICE_ACCOUNT`. The first three Scheduler jobs per billing account are in the stated free allowance. The app validates both the Google token audience and that service-account email.
6. Confirm that the R2 lifecycle policy applies to the entire bucket (including `backups/`) with a 30-day expiration. No public bucket access or public custom domain is required.
7. Connect a Cloud Build push trigger for `main` after the first successful manual build. Remove old Artifact Registry images periodically; the model image can exceed the included 0.5 GiB storage.

## Runtime settings and behavior

The Cloud Build config sets one vCPU, 2 GiB RAM, concurrency 1, zero minimum instances, and a maximum of one instance in Mumbai. It scales to zero, so the first upload after idle can take longer. Cloud Run's local filesystem is only temporary; the PostgreSQL database and R2 are the persistent stores. R2 is private, and the app returns a five-minute signed download redirect only after checking the session owner.

Every uploaded object expires via the bucket lifecycle rule. Saved analyses receive a database expiry 30 days after creation; daily cleanup removes expired analyses and their corrections, chats older than 30 days, and old patients with no remaining analyses. Weekly backups are encrypted with Fernet before upload and expire in R2 after 30 days. Keep the Fernet key in Secret Manager if you need to restore a backup. To restore, download a backup, decrypt it with that key, then run `pg_restore --clean --if-exists --no-owner --dbname "$CEPHAVISION_DATABASE_URL" decrypted.dump`; run the cleanup job after restore to enforce expiry.

The free tier is a target, not a $0 guarantee. The 1 GiB Cloud Run free egress allowance is for North America, not Mumbai; Supabase free projects may pause after inactivity; Cloud Run image and outbound network charges can apply. Set the budget alert and inspect actual billing after the first week.

## Acceptance checks after deployment

- `/api/health` returns healthy and reports the trained 29-landmark model.
- The allowlisted Google account can sign in; a second Google account is rejected; registration is disabled; logout clears the session.
- Upload a de-identified image under 10 MB, receive 29 landmarks, review/correct, save a study and patient, and create HTML and PDF reports.
- Confirm an upload produces a private R2 object, an unauthorized session cannot read the image, and a container redeploy leaves the study and image available.
- Manually invoke cleanup/backup using the Scheduler service-account OIDC identity, inspect the encrypted object under `backups/`, and complete a restore into a disposable database before storing data you need.
- Confirm an uploaded image and its linked saved analysis are gone after 30 days. Do not use this research prototype for identifiable clinical records or clinical decisions.
