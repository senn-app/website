# Is my Postgres reachable from the internet?

If you installed it with `apt` and never changed its settings, it isn't. It only listens on the server itself.

If it runs in Docker with `ports: "5432:5432"`, it probably is, also with ufw turned on. The reason is in [ufw says closed, but the Docker port is open](/help/docker-ufw/).

## Look on the server

```
ss -tln | grep 5432
```

- `127.0.0.1:5432` or `[::1]:5432` means only the server itself gets in.
- `0.0.0.0:5432`, `[::]:5432` or `*:5432` means it listens on every network.
- If there's no line, nothing listens on that port. Your Postgres may use another one.

## Try it from your laptop

Use the IPv4 address of your own server, and turn off your VPN first.

On a Mac:

```
nc -zv -G 5 YOUR-SERVER 5432
```

On Linux:

```
nc -zv -w 5 YOUR-SERVER 5432
```

On Windows, in PowerShell:

```
Test-NetConnection YOUR-SERVER -Port 5432
```

If it connects, anybody can get as far as the password. With `POSTGRES_HOST_AUTH_METHOD=trust` in your Compose file there isn't even one.

If it doesn't connect, that's good but no proof. Your network may block it, so try from another network, and try IPv6 too if your server has it. `No route to host` usually means your network has no IPv6, so you haven't tested it.

## Close it

**In Docker**, take the `ports` lines out if only your other containers need the database. They reach it by its name in the Compose file. If you need it on the server itself, put the address in front:

```
ports:
  - "127.0.0.1:5432:5432"
```

Then run `docker compose up -d`.

**Installed with apt**, set this in `/etc/postgresql/VERSION/main/postgresql.conf`:

```
listen_addresses = 'localhost'
```

If there's a `#` in front of the line, take it away. Then run `sudo systemctl restart postgresql`. A reload isn't enough for this setting.

After that, only programs on this server reach the database. Two kinds of apps need something else:

- **An app on another server:** put both servers in a private network and add this server's private address, as in `listen_addresses = 'localhost,10.0.0.2'`. It also needs a line for the other server in `pg_hba.conf`, in the same folder.
- **An app in a container on this server:** with `network_mode: host` it reaches the database at `127.0.0.1`. If the container has a network of its own, leave the setting as it is, and close port 5432 in your provider's firewall.

Your database tool on the laptop still works through SSH:

```
ssh -N -L 63333:localhost:5432 YOU@YOUR-SERVER
```

Leave that open and connect the tool to `localhost`, port `63333`. If Postgres runs in Docker, this needs the `127.0.0.1` line from above.

## If it was open

Change the passwords of the database users. Then run `\du` in `psql` and look for users you didn't create. Postgres writes failed logins to its log, but not the ones that worked, unless you turned that on. So an empty log doesn't tell you much.

If you find somebody else's traces, I'd set the server up again and take the data from an older backup.

## The other ports

[Senn](/) is a free program I built. It shows you which ports are open on your server, and from where they look reachable. It can't read your firewall yet, so try from outside as well.
