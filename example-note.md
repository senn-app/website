## Yours to decide

To answer one, type this on the server: `senn answer 93780e intended`, or `wrong` in place of `intended`. Each finding has its id beside it.

1. `93780e` postgres listens on port 5432 (tcp) on every network of this server. Databases and admin tools use this port. We cannot see whether a firewall or a login stops strangers.
   Rated high.
   What to do: If it should not be open to everybody, let the program listen on 127.0.0.1 or on the private network only.

## What we would do, if you let us

- 12 security updates wait to be installed. They close holes that are publicly known.
  What to do: If you have no reason to hold them back, install them. A service may restart on the way.

## What we could not see

- Docker containers, published ports, images and volumes: this account may not use the Docker socket. To see them, run the check-up as root, and then always as root: each account keeps its own records.

## Everything we saw

- `93780e1568b77837` postgres listens on port 5432 (tcp) on every network of this server
