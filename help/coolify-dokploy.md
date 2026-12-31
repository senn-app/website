# Anyone can open the dashboard of my Coolify or Dokploy

After the one-line install, Coolify's dashboard is at `http://YOUR-SERVER:8000` and Dokploy's at `http://YOUR-SERVER:3000`. Anybody on the internet can open it there.

Both start like that because you don't have a domain yet. Whoever opens the page first makes the admin account, and that account can do everything on your server. [People with a fresh Dokploy report](https://github.com/Dokploy/dokploy/issues/5156) that a bot was faster than they were, in one case two minutes after the install.

## If you haven't installed it yet

Close the port first. Most providers have a firewall that sits in front of the server. Let only 22, 80 and 443 through, then run the installer. If your SSH has another port, let that one through instead of 22. ufw on the server isn't enough here, because [Docker goes around it](/help/docker-ufw/).

Then open the dashboard through SSH, from your laptop:

Coolify:

```
ssh -N -L 8000:localhost:8000 -L 6001:localhost:6001 -L 6002:localhost:6002 YOU@YOUR-SERVER
```

Dokploy:

```
ssh -N -L 3000:localhost:3000 YOU@YOUR-SERVER
```

Leave that running, open `http://localhost:8000` or `http://localhost:3000`, and make your account. Coolify gives you ten minutes for it. After that, run `docker restart coolify` on the server and reload the page.

## If it's already running

Open the dashboard. If it asks you to log in and you never made an account, somebody else did. They could do everything on that server, so I wouldn't try to repair it. Set up a new one.

If the account is yours:

1. Give the dashboard a domain with HTTPS. In Coolify that's under Settings, General, URL. In Dokploy it's under Settings, Platform, Web Server, Server Domain. Set the certificate there to Let's Encrypt.
2. Log in through the domain. In Coolify, open the terminal there once too. The terminal had a port of its own until now.
3. Close the port. The firewall of your provider does that for both, with the same three ports as above.

If your provider has no firewall:

**Dokploy** has a switch: Infrastructure, Dokploy Server, Server, Disable Port 3000. It only works while you're on the domain. It shows you a command that opens the port again. Save it.

**Coolify** has no switch. Put this into `/data/coolify/source/docker-compose.custom.yml`. If you have that file already, add it to what's there:

```
services:
  coolify:
    ports: !override
      - "127.0.0.1:8000:8080"
      - "127.0.0.1:6001:6001"
      - "127.0.0.1:6002:6002"
```

Then run Coolify's installer again, as [its docs say](https://coolify.io/docs/core/infrastructure/servers/firewall). It also updates Coolify if yours is older. Later updates leave this file alone.

## Check it

From your laptop, not from the server:

```
nc -zv -w 5 YOUR-SERVER 8000
```

On a Mac, use `-G 5` instead of `-w 5`. For Coolify try 6001 and 6002 too, for Dokploy 3000. Do it with the IPv4 address and with the IPv6 address.

"succeeded" means it's still open. "refused" or "timed out" means it's closed. Try 443 as well: that one should succeed, so you know the test works.

## What still works

Your apps stay online, because visitors come in on 80 and 443. Deploys from GitHub come in there too. If you connected GitHub before you had the domain, change the webhook address in your GitHub App to the domain.

If the domain breaks one day, get in with the SSH line from above. If you used the switch in Dokploy, run the saved command first. It opens the port for everybody again, so repair the domain soon and use the switch once more.

## The other ports

Dokploy also leaves 2377 and 7946 open. Those are for several servers that work together, and one server alone doesn't need them from outside. The firewall of your provider closes them too. Without one, they stay open.

[Senn](/) is a free program I built. It shows you which ports are open on your server, and from where they look reachable. It can't read your firewall yet, so try from outside as well.
