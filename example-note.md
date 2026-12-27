# Check-up of alp, 5 March 2027

We looked at 4 areas of this server and changed nothing.
Things that are yours to decide: 2.
Areas we could not see: 1. They are listed below, because "nothing found" would be wrong for them.

## Yours to decide

1. postgres listens on port 5432 (tcp) on every network of this server. Databases and admin tools use this port. We cannot see whether a firewall or a login stops strangers.
   What to do: Let the program listen on 127.0.0.1 or on the private network only.
2. node_exporter listens on port 9100 (tcp) on every network of this server. We cannot see whether a firewall or a login stops strangers. If nobody outside needs it, it should not be open.
   What to do: If nobody outside needs it, let the program listen on 127.0.0.1 or on the private network only.

## What we would do, if you let us

- 12 security updates wait to be installed. They close holes that are publicly known.
  What to do: Install the security updates.
  After that: The known holes in these packages are closed.
  Can be undone: partly. The previous package version can be installed again. A change a package makes to its data cannot be taken back.

## What we could not see

- Docker containers, published ports, images and volumes: this account may not use the Docker socket. Let this account ask Docker through a read-only socket proxy that passes on only GET requests for containers, images and volumes.

## Everything we saw

**Too much reachable: 2**

- `154d3c08a27be961` postgres listens on port 5432 (tcp) on every network of this server
- `8b17492e006d7944` node_exporter listens on port 9100 (tcp) on every network of this server
