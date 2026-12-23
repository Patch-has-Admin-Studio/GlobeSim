# Security and privacy

GlobeSim is a single-world game for trusted players. A client with access to the server can read the world, change time, start wars and issue permanent interventions. The application has no individual accounts, access roles or built-in TLS.

- Keep the default loopback binding for local play. For another device, use a private network restricted to the intended players. Do not publish the game port directly to the internet.
- Keep local configuration, database files, backups, test worlds, logs and generated builds outside source control. The viewer stores followed characters and reading progress in browser storage.
- Share only sanitized reproduction steps and synthetic sample worlds. Check screenshots for browser chrome, usernames and addresses.
- If a hosted repository offers private vulnerability reporting, use that channel. Otherwise request a private contact from the maintainer without disclosing sensitive details in public.
