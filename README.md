# GlobeSim

<a href="https://www.youtube.com/shorts/NxaWA_zgNsY"><img align="right" width="135" alt="Watch the GlobeSim trailer on YouTube" src="docs/images/trailer.jpg"></a>

Watch 18 small communities grow into cities, invent technology, trade, fight wars and settle other worlds. Follow one family, inspect a school, trace a shipment or intervene in a peace negotiation. The world keeps running while the server is on, even when you close the browser.

**[▶ Watch the 16-second trailer](https://www.youtube.com/shorts/NxaWA_zgNsY)** · [Watch on TikTok](https://www.tiktok.com/@patch.has.admin/video/7722599729053404434)

**GlobeSim runs on your own computer.** Each installation has its own world. A Rust server saves the simulation in SQLite, and your browser draws the 3D globe. All game assets are included.

<br clear="right">

See the [player guide](docs/PLAYING.md#territory-and-moving-fronts) for rural expansion, resource disputes, intervention previews, orders and quarterly battle replays. Use the [transport map](docs/PLAYING.md#roads-and-transport) to follow goods and reinforcements through towns, ports and contested crossings.

## Start playing with Docker

1. Install and start [Docker Desktop](https://docs.docker.com/get-started/get-docker/) with Linux containers, or use Docker Engine with the Compose plugin on Linux. Use Docker Compose v2 or newer and a browser with WebGL 2.
2. Download the source ZIP and extract it. Open a terminal or PowerShell in the folder containing `docker-compose.yml`.
3. Start the game with the command below. The first build needs internet access to download dependencies and can take several minutes.

```sh
docker compose up -d --build
```

4. Open **[http://127.0.0.1:8080](http://127.0.0.1:8080)** on the same computer. If you see **Year 0** and **Paused**, the world is ready.
5. Choose **1×** to start time. For a preview without advancing the clock, open **Diplomacy → Explore sample**. Choose **Return to live** when you’re done.

The Docker setup includes the compiler, SQLite and the viewer. You can skip installing Rust, Node.js and Git. The browser needs the running server for simulation updates.

### Prefer to run without Docker?

With a Rust toolchain and a C compiler installed, open a terminal in the project root and run `cargo run --locked --release`. Open [the local viewer](http://127.0.0.1:8080). This launch mode starts new worlds running and uses a separate save in `data/`.

![A growing city with a public square, workshops and residential towers](docs/images/city.png)

## Your first ten minutes

| To explore | Open |
| --- | --- |
| A settlement up close | **Settlements → Arana → Visit ground**. Drag to pan, click a building and use **◎** to return to orbit. |
| A country and its capital | Look for a star on the map. Open **Arana** to see its allegiance to **Alderia**. A provincial town links to its capital. |
| A government's decisions | Select a town and open [**Council → State**](docs/PLAYING.md#running-a-country) to inspect taxes and loyalty. Switch to **Economy** for trade routes, **Military** for divisions, **Explore** for expeditions, **Heritage** for artifacts or **Gazette** for recent stories. |
| The work behind a town | **Settlements → Supply chains** or **Daily life**. Output starts after the first production cycle. |
| Border diplomacy | **Diplomacy → Explore sample → Relations**. Select **Erdaina** and use **Trace** next to **Doredor** to see mountain travel and three border crossings. |
| A recorded war | **Wars → Watch sample battle**. Pick a front or replay the campaign. |
| A future world | **Diplomacy → Explore sample → Colonies**. Compare allegiance, trade and conflict. |
| A family's history | **Following → Arana and the sea**. Jump between chapters to see a flood and its aftermath. |
| Important milestones | **Legacy**. Choose events that should pause the simulation automatically. |

At **1×**, each year takes about 5 minutes 46 seconds. A week covers 1,750 years. Use **10×** or **50×** to watch changes sooner. Sample views are read-only. The live clock keeps its existing speed while you explore them.

[National economy](docs/images/council.png) | [Capital skyline](docs/images/skyline.png) | [Mobile battlefield](docs/images/mobile-command.png)

[Full player guide](docs/PLAYING.md) · [Capital and country](docs/images/capital.png) · [Mountain route](docs/images/mountain-route.png) · [Diplomatic network](docs/images/diplomacy.png) · [Colony map](docs/images/colonies.png) · [Phone layout](docs/images/phone.png)

## Stop, resume and save

Run these commands from the same project folder.

| Task | Command |
| --- | --- |
| Stop the server and freeze time | `docker compose stop` |
| Resume the existing container | `docker compose start` |
| Inspect the service | `docker compose ps` |
| See startup errors | `docker compose logs --tail=80 globe` |
| Rebuild after backing up and updating | `docker compose up -d --build` |

The game commits completed years and interventions to a Docker volume named `sim_data` within the Compose project. Reopening the same project restores the world and speed. Changing the folder or project name can select a different volume. **Avoid `docker compose down -v` unless you intend to erase the save.** History grows over time. Keep disk space available.

See [backups, recovery and running a second world](docs/SAVES.md) before upgrading. Some browser preferences, followed people and the last-read marker live on the device.

## Settings

You can play without changing anything. To customize a local installation, copy [`.env.example`](.env.example) to `.env` next to `docker-compose.yml`, edit the values, then run `docker compose up -d`. Keep your own `.env` private.

| Setting | Default | Meaning |
| --- | --- | --- |
| `GLOBE_PORT` | `8080` | Browser port. If busy, try `8081` and use that port in the address. |
| `GLOBE_IP` | `127.0.0.1` | Only this computer can connect by default. |
| `YEARS_PER_REAL_DAY` | `250` | Positive number of simulated years per day at 1×. |
| `START_PAUSED` | `1` | A new world waits for you. Use `0` to start immediately. |
| `WORLD_SEED` | `721` | Whole number used to generate a new planet. The included examples use the default layout. |

The last two settings only affect new worlds. The running container has a 1.5 CPU and 3 GiB memory limit. Rendering uses the browser device.

## Playing on a phone

**There is no in-game login. Anyone who can reach the server can change its world.** Use a trusted private connection with access limited to your devices. Keep the game off the public internet.

For remote play, connect the host and phone to your own private VPN. Set `GLOBE_IP` in the host’s local `.env` to the host’s private VPN address and run `docker compose up -d`. Open that address and the configured port in your phone browser. The default loopback address on a phone points to the phone itself. Keep the host awake and the private connection active.

Drag to rotate, pinch to zoom and swipe the middle of the bottom toolbar to find more tabs. Turn sideways for a side panel. On iPhone you can use Safari’s **Share → Add to Home Screen**.

## Troubleshooting

- **The Docker command fails.** Confirm Docker is running and `docker compose version` works. If only the legacy `docker-compose` command is available, install the current Compose plugin or use the Rust launch above. Make sure the terminal is in the extracted project directory.
- **The game does not open.** Check `docker compose ps` and the logs. Wait for the build to finish and confirm the port matches your settings. Open the server URL instead of opening the HTML file directly.
- **The globe is blank.** Try an up-to-date WebGL 2 browser with hardware acceleration enabled. Reload once the server is ready.
- **The year stays at zero.** Select a speed and give the first tick time to finish. Check Legacy for automatic pauses.
- **The world looks new.** Check that you opened the original Compose project and used the same save location. Docker and the direct Rust launch store their saves separately.

## Security

[Security and privacy](SECURITY.md) covers deployment and sharing bug reports.

## License

GlobeSim is available under the [MIT License](LICENSE). The bundled Three.js viewer library retains [its own MIT notice](frontend/vendor/LICENSE). Rust dependencies are recorded in [Cargo.lock](Cargo.lock).
