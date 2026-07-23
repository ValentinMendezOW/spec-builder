# Deployment

The supported deployable profile is one Docker host, one application replica,
and a persistent SQLite volume. It is suitable for a controlled demo or
staging environment. A production deployment requires SSO/RBAC, managed
encrypted storage, approved networking and secrets, malware scanning,
retention controls, and a security review.

## Share it with Render

Render is the shortest path to a shareable URL for the current application.
The repository includes `render.yaml`, which deploys the Docker image as one
Starter instance and mounts a 1 GB persistent disk at `/data`.

1. Push this folder to a private GitHub repository. GitHub stores the code;
   Render runs the application.
2. In Render, select **New > Blueprint** and connect that repository.
3. Render detects `render.yaml`. Enter `OPENAI_API_KEY` when prompted, then
   apply the Blueprint.
4. Wait for `/api/health` to pass, then open the generated
   `https://...onrender.com` URL.

The database is seeded only the first time the disk starts. Later deploys keep
uploaded sources, BRDs, reviews, and approvals. Keep the service at one
instance because this profile uses SQLite.

This demo profile has no application login. Share the link only with intended
participants, do not upload confidential client material, and use Render
access controls where available. Rotate any API key that has previously been
shared in chat, source code, or screenshots before entering it in Render.

## Run the container

1. Install Docker Engine/Desktop with Compose.
2. Copy `.env.example` to `.env` and keep that file out of source control.
3. For real OpenAI calls, set `DEMO_MODE=false`, `OPENAI_API_KEY`,
   `OPENAI_MODEL`, and `OPENAI_REVIEW_MODEL`. Keep `JIRA_WRITE_ENABLED=false`
   unless a separately approved Jira sandbox is configured.
4. Start the service:

```powershell
docker compose up --build --detach
docker compose ps
Invoke-RestMethod http://127.0.0.1:3000/api/health
```

Open `http://127.0.0.1:3000`. The health response must report `status: ok` and
`mode: live` when OpenAI is enabled. Follow logs with
`docker compose logs --follow specbuilder`.

The container applies checked-in Prisma migrations before each start. With
`SEED_DEMO=true`, it seeds the demo workspace only once per new volume; later
restarts preserve work. Set `SEED_DEMO=false` to start with an empty database.
SQLite is stored in the named `specbuilder-data` volume. `docker compose down`
keeps it; `docker compose down --volumes` permanently deletes it.

## Put it on a server

Copy the repository to a single Linux VM, provide `.env` from the platform's
secret manager, and run the same Compose command. Leave `BIND_ADDRESS` as
`127.0.0.1` when a same-host HTTPS reverse proxy fronts the app. Set it to
`0.0.0.0` only when the host firewall or platform load balancer restricts port 3000. Terminate TLS before the application and never expose SQLite or `.env`.

Do not scale this SQLite profile beyond one application replica. Before any
material use, add automated encrypted volume backups and test restoration.
Move to managed PostgreSQL and object storage before multi-instance or
production use; changing only `DATABASE_URL` is insufficient because the
Prisma provider and migrations are SQLite-specific.

## Update and rollback

Back up the volume, then rebuild and let migrations run:

```powershell
docker compose build --pull
docker compose up --detach
docker compose ps
Invoke-RestMethod http://127.0.0.1:3000/api/health
```

Roll back by redeploying the prior image only after confirming its schema is
compatible with the migrated database. Stop with `docker compose down`.
