# ufw says closed, but the Docker port is open

You turned on ufw and allowed SSH, 80 and 443. Your database runs in Docker with `ports: "5432:5432"`. `ufw status` doesn't list 5432, and it's still reachable from the internet.

You did nothing wrong. Docker sends the traffic for its containers another way, before ufw's rules get to see it. [Docker's own docs](https://docs.docker.com/engine/network/packet-filtering-firewalls/#docker-and-ufw) say so.

## Check it

On the server:

```
docker ps --format 'table {{.Names}}\t{{.Ports}}'
```

- `0.0.0.0:5432->5432/tcp` is open on every network of the server.
- `127.0.0.1:5432->5432/tcp` can only be reached from the server itself. With a Docker older than 28, a neighbour in the same network could get in too.
- `5432/tcp` without an arrow isn't open to the internet.

Then try it from your laptop, with the IPv4 address of your server:

```
nc -zv -w 5 YOUR-SERVER 5432
```

On a Mac, use `-G 5` instead of `-w 5`.

If it connects, so can everybody else.

Try the IPv6 address too, but don't stop there. ufw often closes the port over IPv6, and it's still open over IPv4.

## Close it

If only your other containers need the database, take the `ports` lines out. Containers in the same Compose file reach it by its name.

If you want to get to it from the server itself, put the address in front:

```
ports:
  - "127.0.0.1:5432:5432"
```

Then run `docker compose up -d` and try the `nc` line again.

A firewall at your provider works too. It sits in front of the server, so Docker can't go around it.

## Find the others

[Senn](/) is a free program I built. It shows you which ports are open on your server, and from where they look reachable. It can't read your firewall yet, so try from outside as well.
