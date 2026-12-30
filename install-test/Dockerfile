# A system with curl, for run.ts, and what Node needs for the made-up release. Only this step needs a network. The tests themselves have none.
ARG SYSTEM
FROM $SYSTEM
# Debian 11 is out of support, and its newest packages are gone from the usual place. Its image names a copy that stays.
RUN if grep -qs bullseye /etc/apt/sources.list; then \
      sed -i -e '/^deb /d' -e 's/^# deb /deb /' /etc/apt/sources.list && \
      echo 'Acquire::Check-Valid-Until "false";' > /etc/apt/apt.conf.d/old; \
    fi
RUN apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends curl busybox-static libatomic1 sudo > /dev/null
# The account 1000 is anna in the tests. Some of the images have one with another name, and some have none (sudo needs one).
RUN mkdir /home/anna && chown 1000:1000 /home/anna && \
    (getent passwd 1000 >/dev/null || (groupadd -g 1000 anna && useradd -u 1000 -g 1000 -d /home/anna -M -s /bin/sh anna)) && \
    printf 'Defaults !lecture\nDefaults !admin_flag\nDefaults !fqdn\nDefaults timestamp_timeout=0\nDefaults env_keep += "CURL_CA_BUNDLE"\n#1000 ALL=(root) NOPASSWD: ALL\n' > /etc/sudoers.d/test && \
    chmod 440 /etc/sudoers.d/test
