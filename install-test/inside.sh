#!/bin/sh
# Runs one test inside its container, as root: look at every file, do BEFORE, run RUN, look again.
#   BEFORE, RUN, AFTER   shell code            ACCOUNT  the number of the account that runs RUN
#   RELEASE              see release.ts        LOOK     more places to look at, on file systems of their own
# Prints what RUN said, its exit code, what is different on the disk, and which Senn is there.
everything() {
  # /out is ours. Neither time nor size of a folder counts: a file that came and went changes both.
  find / /tmp $LOOK -xdev \( -path /out -o -path /proc -o -path /sys -o -path /dev \) -prune -o -type d -exec stat -c '%a %u %n' {} + \
    -o -exec stat -c '%a %u %n %s' {} + 2>/dev/null | sort -u
}

if [ -n "$RELEASE" ]; then
  /node --disable-warning=ExperimentalWarning /test/release.ts "$RELEASE" >/out/server 2>&1 &
  tries=0
  until curl -s -o /dev/null --cacert /test/ca.pem https://github.com/; do
    tries=$((tries + 1))
    # Without it, a test of a broken download would look good for the wrong reason.
    [ $tries -lt 100 ] || { echo 'The made-up release does not start:'; cat /out/server; exit 1; } >&2
    sleep 0.1
  done
fi
eval "$BEFORE"
everything >/out/before
if [ "$ACCOUNT" = 0 ]; then sh -c "$RUN" >/out/said 2>&1
else setpriv --reuid "$ACCOUNT" --regid "$ACCOUNT" --clear-groups sh -c "$RUN" >/out/said 2>&1
fi
code=$?
everything >/out/after
cat /out/said
echo "=== code"
echo "$code"
echo "=== different"
comm -13 /out/before /out/after | sed 's/^/+ /'
comm -23 /out/before /out/after | sed 's/^/- /'
echo "=== there"
for name in new-x64 new-arm64 old-x64; do
  if [ -f "$TARGET" ] && cmp -s "$TARGET" "/test/$name"; then echo "$name"; fi
done
echo "=== after"
eval "$AFTER"
exit 0
