# Managing saved worlds

[Return to setup](../README.md)

## Back up a Docker world

Use the project directory and Compose project name that started the game. The commands assume the default project. If you used `-p`, include the same option on each command.

1. Pick a new folder outside the game directory. The example uses `../globesim-backup`. Change it if that folder already exists.
2. Stop the running service and copy the entire data directory, including any SQLite sidecar files.

```sh
docker compose stop globe
docker compose cp globe:/data/. ../globesim-backup
docker compose start globe
```

3. Check that the backup contains a nonempty `world.db`. Keep the game version or source ZIP with the backup. If copying fails, start the original service again and retry with a new destination.

A source ZIP does not contain your saved game. Keep backups private. You can read more about the [Compose copy command](https://docs.docker.com/reference/cli/docker/compose/cp/).

## Restore to a separate world

Use the version that made the backup. Pick an unused project name and port. In this example `globesim-recovery` must be a new project. Use the same backup directory as above and confirm `world.db` is present before copying. Run the following in the game folder with a POSIX shell. On Windows, use WSL with Docker integration or the PowerShell version below.

```sh
export GLOBE_IP=127.0.0.1 GLOBE_PORT=8081
docker compose -p globesim-recovery build
docker compose -p globesim-recovery run --rm --no-deps -v "$(cd ../globesim-backup && pwd):/backup:ro" --entrypoint cp globe -R /backup/. /data/
```

In PowerShell, use these commands instead.

```powershell
$env:GLOBE_IP = "127.0.0.1"
$env:GLOBE_PORT = "8081"
$backup = (Resolve-Path -LiteralPath "../globesim-backup" -ErrorAction Stop).Path
docker compose -p globesim-recovery build
docker compose -p globesim-recovery run --rm --no-deps -v "${backup}:/backup:ro" --entrypoint cp globe -R /backup/. /data/
```

If the copy succeeded, start the recovery project in the same terminal.

```sh
docker compose -p globesim-recovery up -d
```

Open [the recovery world](http://127.0.0.1:8081) and check the year and settlements. A world that was running will resume at its saved speed. Stop the recovery project with `docker compose -p globesim-recovery stop`. Close that terminal to discard the temporary port settings.

## Try a new world

For a separate, freshly generated planet, open the project in a new terminal. Set `GLOBE_PORT` to an unused port and `WORLD_SEED` to another number in a local copy of `.env`. Start a separate project with `docker compose -p globesim-second up -d --build`. Use that project name for future commands. Restore your original settings before working with the first world.

## Direct Rust launches

Stop the program, then copy the entire `data` directory to a safe folder outside the source tree. If you set `DATA_DIR`, use that directory instead. To restore, point `DATA_DIR` at a fresh copy of the backup before restarting. Keep the original backup intact.
