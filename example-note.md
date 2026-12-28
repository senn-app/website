## Yours to decide

1. postgres listens on port 5432 (tcp) on every network of this server. Databases and admin tools use this port. We cannot see whether a firewall or a login stops strangers.
   Rated high.
   What to do: Let the program listen on 127.0.0.1 or on the private network only.

## What we would do, if you let us

- 12 security updates wait to be installed. They close holes that are publicly known.
  What to do: Install the security updates.

## What we could not see

- Docker containers, published ports, images and volumes: this account may not use the Docker socket. Let this account ask Docker through a read-only socket proxy that passes on only GET requests for containers, images and volumes.

## Everything we saw

- `93780e1568b77837` postgres listens on port 5432 (tcp) on every network of this server
