// What run.ts tries, and what has to happen.

export interface Case {
  name: string;
  /** An image of docker. */
  system?: string;
  /** The account that runs it: 0 is root, and 1000, the usual one, is anna. */
  account?: number;
  /** What is wrong with the made-up release, see release.ts. An empty one starts none. */
  release?: string;
  env?: Record<string, string>;
  /** Shell code that root runs before the first look at the disk. */
  before?: string;
  /** The line that anna or root types. */
  run?: string;
  docker?: string[];
  /** More file systems to look at. */
  look?: string;
  target?: string;
  /** The exit code. Without one it has to be 0. */
  code?: number;
  says: string[];
  /** false: the exit code is not the one of the script. */
  speaks?: false;
  /** All that is different on the whole disk, as "+ mode account path". */
  different?: string[];
  /** Which Senn has to be there at the end. */
  there?: 'new-x64' | 'new-arm64' | 'old-x64';
  /** Shell code that root runs at the end, and what it has to print. */
  after?: string;
  finds?: string;
}

/** A command that stands in front of the real one. */
const instead = (name: string, code: string) => `mkdir -p /instead; printf '%s\\n' '#!/bin/sh' '${code}' > /instead/${name}; chmod 755 /instead/${name}`;
const withInstead = 'PATH=/instead:$PATH sh < /install.sh';
const asAnna = (code: string) => `setpriv --reuid 1000 --regid 1000 --clear-groups sh -c '${code}'`;
/** Folders of anna, and an older Senn in them. */
const folders = asAnna('mkdir -p /home/anna/.local/bin');
const older = asAnna('mkdir -p /home/anna/.local/bin; cp /test/old-x64 /home/anna/.local/bin/senn; chmod 755 /home/anna/.local/bin/senn');
const newFolders = ['+ 755 1000 /home/anna/.local', '+ 755 1000 /home/anna/.local/bin'];
const newInHome = [...newFolders, '+ 755 1000 /home/anna/.local/bin/senn'];
const replaced = ['+ 755 1000 /home/anna/.local/bin/senn', '- 755 1000 /home/anna/.local/bin/senn'];
const newForRoot = ['+ 755 0 /usr/local/bin/senn'];
const refused = 'Nothing was installed.';
const stopped = 'Stopped. Nothing was installed.';
const usrBin = 'Something is already at /usr/bin/senn, the place of the Senn package.';
const usrBinHow = 'If you installed that package, update it the way you installed it, not with this script.';
const unsafeTmp = ['We only use /tmp when it is a real folder of root, and no other account can move our files in it.', 'Here that is not so. You can install by hand instead: https://getsenn.dev/#install'];
const untouched = (path: string) => `[ "$(stat -c %Y ${path})" = 1000000000 ] && [ -z "$(ls -A ${path})" ] && echo clean`;
const chrootBefore = 'rm -rf /dev/chroot; mkdir -p /dev/chroot/bin /dev/chroot/dev; : > /dev/chroot/dev/null; cp "$(command -v busybox)" /dev/chroot/bin/sh; chmod 755 /dev/chroot/bin/sh; cp /install.sh /dev/chroot/install.sh';
const chrootLinux = `chroot /dev/chroot /bin/sh -c 'uname() { [ "$1" = -s ] && echo Linux || echo x86_64; }; getconf() { [ "$1" = LONG_BIT ] && echo 64 || echo "glibc 2.41"; }; . /install.sh'`;
const chrootDarwin = `chroot /dev/chroot /bin/sh -c 'uname() { echo Darwin; }; getconf() { exit 1; }; . /install.sh'`;
const updateLine = '\n  curl -fsSL https://getsenn.dev/install.sh | sh\n';
const updateSudoLine = '\n  curl -fsSL https://getsenn.dev/install.sh | sudo sh\n';

const good: Case[] = [
  ...['ubuntu:20.04', 'ubuntu:22.04', 'ubuntu:24.04', 'ubuntu:26.04', 'debian:11', 'debian:12', 'debian:13'].flatMap((system): Case[] => [
    {
      name: `${system}, a normal account`, system,
      says: [
        'Downloading senn-linux-x64, version 0.2.0, from https://github.com/senn-app/senn/releases/download/v0.2.0',
        'Senn is installed: /home/anna/.local/bin/senn',
        '\n  /home/anna/.local/bin/senn checkup\n',
        'From the next time you sign in, senn checkup is enough.',
        'If it is not found, keep writing it as above.',
        updateLine,
        '\n  rm /home/anna/.local/bin/senn\n',
        'Delete the folder with its records too, usually ~/.local/state/senn.',
      ],
      different: newInHome, there: 'new-x64',
    },
    {
      name: `${system}, root`, system, account: 0,
      says: [
        'Senn is installed: /usr/local/bin/senn',
        '\n  senn checkup\n',
        updateLine,
        '\n  rm /usr/local/bin/senn\n',
        'Delete the folder with its records too, usually /root/.local/state/senn.',
      ],
      different: newForRoot, there: 'new-x64',
    },
  ]),
  { name: 'The line as people type it', run: 'curl -fsSL https://getsenn.dev/install.sh | sh', says: ['Senn is installed'], different: newInHome, there: 'new-x64' },
  { name: 'In bash', run: 'bash < /install.sh', says: ['Senn is installed'], different: newInHome, there: 'new-x64' },
  ...['ubuntu:20.04', 'debian:11', 'ubuntu:24.04'].map((system): Case => ({
    name: `In the sh of busybox, on ${system}`, system, run: 'busybox sh < /install.sh', says: ['Senn is installed'], different: newInHome, there: 'new-x64',
  })),
  { name: 'aarch64 loads the other file', before: instead('uname', '[ "$1" = -s ] && echo Linux || echo aarch64'), run: withInstead, says: ['Downloading senn-linux-arm64'], different: newInHome, there: 'new-arm64' },
  { name: 'A second run replaces the old version', before: older, says: ['Senn is installed'], different: replaced, there: 'new-x64' },
  { name: 'A second run as root', account: 0, before: 'cp /test/old-x64 /usr/local/bin/senn; chmod 755 /usr/local/bin/senn', says: ['Senn is installed'], different: ['+ 755 0 /usr/local/bin/senn', '- 755 0 /usr/local/bin/senn'], there: 'new-x64' },
  {
    name: 'A normal account is told when root has a Senn too',
    before: 'cp /test/old-x64 /usr/local/bin/senn; chmod 755 /usr/local/bin/senn',
    says: [
      'Senn is installed: /home/anna/.local/bin/senn',
      'Root has a Senn too, at /usr/local/bin/senn.',
      'Each account has its own answers and records.',
    ],
    different: newInHome, there: 'new-x64',
  },
  {
    name: 'A certain version, and update line stays unpinned', env: { SENN_VERSION: '0.1.0' },
    says: ['Downloading senn-linux-x64, version 0.1.0, from https://github.com/senn-app/senn/releases/download/v0.1.0', updateLine],
    after: 'grep -c "the line that installed it again" /out/said || true', finds: '0',
    different: newInHome, there: 'old-x64',
  },
  { name: 'An empty SENN_VERSION is the newest', env: { SENN_VERSION: '' }, says: ['Downloading senn-linux-x64, version 0.2.0, from https://github.com/senn-app/senn/releases/download/v0.2.0'], different: newInHome, there: 'new-x64' },
  { name: 'A new release comes out while it loads', release: 'race', says: ['version 0.2.0', 'Senn is installed'], different: newInHome, there: 'new-x64' },
  { name: 'The list ends without a line break', release: 'no-last-newline', says: ['Senn is installed'], different: newInHome, there: 'new-x64' },
  { name: 'The folder is in PATH: the short name', run: 'PATH=$HOME/.local/bin:$PATH sh < /install.sh', says: ['\n  senn checkup\n'], after: 'grep -c "PATH" /out/said || true; grep -c "From the next time you sign in" /out/said || true', finds: '0\n0', different: newInHome, there: 'new-x64' },
  {
    name: 'Root without /usr/local/bin in PATH is told the whole path',
    account: 0, run: 'PATH=/usr/bin:/bin sh < /install.sh',
    says: [
      'Senn is installed: /usr/local/bin/senn',
      '\n  /usr/local/bin/senn checkup\n',
      'Write the whole path each time, because /usr/local/bin is not in your PATH.',
      updateLine,
      '\n  rm /usr/local/bin/senn\n',
      'Delete the folder with its records too, usually /root/.local/state/senn.',
    ],
    different: newForRoot, there: 'new-x64',
  },
  {
    name: 'Another senn comes first in PATH: the full path and why', before: instead('senn', ':'),
    run: 'PATH=/instead:$HOME/.local/bin:$PATH sh < /install.sh',
    says: ['\n  /home/anna/.local/bin/senn checkup\n', 'Another senn comes first in your PATH: /instead/senn'],
    different: newInHome, there: 'new-x64',
  },
  { name: 'A strict umask: folders and program get 755', run: 'umask 077; sh < /install.sh', says: ['Senn is installed'], different: newInHome, there: 'new-x64' },
  { name: 'A loose umask makes no world-writable folders', run: 'umask 000; sh < /install.sh', says: ['Senn is installed'], different: newInHome, there: 'new-x64' },
  { name: 'Root with a strict umask makes a readable /usr/local/bin', account: 0, before: 'rmdir /usr/local/bin', run: 'umask 077; sh < /install.sh', says: ['Senn is installed'], different: ['+ 755 0 /usr/local/bin', ...newForRoot], there: 'new-x64' },
  { name: 'An existing folder keeps its mode', before: asAnna('mkdir -p /home/anna/.local/bin; chmod 700 /home/anna/.local /home/anna/.local/bin'), says: ['Senn is installed'], different: ['+ 755 1000 /home/anna/.local/bin/senn'], there: 'new-x64' },
  { name: 'sync that takes no file argument', before: instead('sync', '[ $# -eq 0 ] || exit 1; /usr/bin/sync'), run: withInstead, says: ['Senn is installed'], different: newInHome, there: 'new-x64' },
  {
    name: "A home folder with a space and a ', and no sed",
    before: 'mkdir "/home/an\'n a" /no-sed; chown 1000 "/home/an\'n a"; for f in /usr/bin/*; do b=$(basename "$f"); [ "$b" = sed ] || ln -s "$f" "/no-sed/$b"; done',
    env: { HOME: "/home/an'n a" }, target: "/home/an'n a/.local/bin/senn",
    run: 'PATH=/no-sed sh < /install.sh',
    says: ["Senn is installed: /home/an'n a/.local/bin/senn", "\n  '/home/an'\\''n a/.local/bin/senn' checkup\n"], there: 'new-x64',
    different: ["+ 755 1000 /home/an'n a/.local", "+ 755 1000 /home/an'n a/.local/bin", "+ 755 1000 /home/an'n a/.local/bin/senn"],
    after: 'eval "$(sed -n "s/^  rm /rm /p" /out/said)"; [ -e "$TARGET" ] || echo removed',
    finds: 'removed',
  },
  {
    name: 'Real sudo sh, with an older senn in ~/.local/bin',
    before: older, target: '/usr/local/bin/senn',
    run: 'PATH=$HOME/.local/bin:$PATH sh -c "curl -fsSL https://getsenn.dev/install.sh | sudo sh"',
    says: [
      'Senn is installed: /usr/local/bin/senn',
      '\n  sudo senn checkup\n',
      updateSudoLine,
      '\n  sudo rm /usr/local/bin/senn\n',
      'Delete the folder with its records too, also with sudo. It is usually /root/.local/state/senn.',
    ],
    different: newForRoot, there: 'new-x64',
    after: 'grep -c "if you also ran it without sudo" /out/said || :; ' + asAnna('PATH=/home/anna/.local/bin:/usr/bin:/bin sudo sh -c "cmp -s \\"\\$(command -v senn)\\" /test/new-x64" && echo found-new && sudo rm /usr/local/bin/senn && [ ! -e /usr/local/bin/senn ] && echo removed'),
    finds: '0\nfound-new\nremoved',
  },
  {
    name: 'Real sudo SENN_VERSION=0.1.0 sh',
    target: '/usr/local/bin/senn',
    run: 'curl -fsSL https://getsenn.dev/install.sh | sudo SENN_VERSION=0.1.0 sh',
    says: [
      'Downloading senn-linux-x64, version 0.1.0, from https://github.com/senn-app/senn/releases/download/v0.1.0',
      'Senn is installed: /usr/local/bin/senn',
      '\n  sudo senn checkup\n',
      updateSudoLine,
      '\n  sudo rm /usr/local/bin/senn\n',
    ],
    different: newForRoot, there: 'old-x64',
  },
  {
    name: 'Real sudo TMPDIR=/home/anna/tmp sh ignores TMPDIR of the normal account',
    before: asAnna('mkdir -p /home/anna/tmp; touch -d @1000000000 /home/anna/tmp'), target: '/usr/local/bin/senn',
    run: 'sudo TMPDIR=/home/anna/tmp sh < /install.sh',
    says: ['Senn is installed: /usr/local/bin/senn', '\n  sudo senn checkup\n', '\n  sudo rm /usr/local/bin/senn\n'],
    different: newForRoot, there: 'new-x64',
    after: '[ "$(stat -c %Y /home/anna/tmp)" = 1000000000 ] && [ -z "$(ls -A /home/anna/tmp)" ] && echo clean', finds: 'clean',
  },
  {
    name: 'Root installs cleanly in a group-writable /usr/local/bin (staff)',
    account: 0, before: 'chown root:staff /usr/local/bin; chmod 2775 /usr/local/bin',
    says: ['Senn is installed: /usr/local/bin/senn'], different: newForRoot, there: 'new-x64',
  },
];

const system: Case[] = [
  { name: 'Not Linux', before: instead('uname', 'echo Darwin'), run: withInstead, code: 1, says: ['Senn runs on Linux only. This system is Darwin.', refused] },
  { name: 'Another processor', before: instead('uname', '[ "$1" = -s ] && echo Linux || echo armv7l'), run: withInstead, code: 1, says: ['This processor is armv7l.', refused] },
  { name: 'A 32-bit system on a 64-bit processor', before: instead('getconf', '[ "$1" = LONG_BIT ] && echo 32 || echo glibc 2.41'), run: withInstead, code: 1, says: ['This one is 32-bit', refused] },
  { name: 'Alpine, with musl and the sh of busybox', system: 'alpine:3.24', account: 0, release: '', code: 1, says: ['This system has musl, as Alpine does.', refused] },
  { name: 'Debian 10, with glibc 2.28', system: 'debian:10', account: 0, release: '', code: 1, says: ['Senn needs glibc 2.29 or newer. This system has 2.28.', refused] },
  ...['2.29', '2.100', '3.0'].map((version): Case => ({ name: `glibc ${version} is new enough`, before: instead('getconf', `[ "$1" = LONG_BIT ] && echo 64 || echo glibc ${version}`), run: withInstead, says: ['Senn is installed'], different: newInHome, there: 'new-x64' })),
  ...['2.4', '1.99', '2.28.9000'].map((version): Case => ({ name: `glibc ${version} is too old`, before: instead('getconf', `echo glibc ${version}`), run: withInstead, code: 1, says: [`This system has ${version}.`, refused] })),
  { name: 'Unreadable glibc version', before: instead('getconf', '[ "$1" = LONG_BIT ] && echo 64 || echo "glibc 2.foo.3"'), run: withInstead, code: 1, says: ['We could not read the version of glibc here. It says: glibc 2.foo.3', refused] },
  { name: 'A colon inside the glibc version', before: instead('getconf', '[ "$1" = LONG_BIT ] && echo 64 || echo "glibc 2:3.4"'), run: withInstead, code: 1, says: ['We could not read the version of glibc here. It says: glibc 2:3.4', refused] },
  { name: 'No /proc', account: 0, release: '', before: chrootBefore, run: chrootLinux, code: 1, says: ['This script needs /proc, and it is not here.', refused] },
  { name: 'Darwin without /proc', account: 0, release: '', before: chrootBefore, run: chrootDarwin, code: 1, says: ['Senn runs on Linux only. This system is Darwin.', refused] },
  { name: 'Nobody says which C library', before: instead('getconf', 'exit 1'), run: withInstead, code: 1, says: ['We could not find it on this system.', refused] },
  { name: 'No uname', before: 'rm /usr/bin/uname', release: '', code: 1, says: ['This script needs uname', refused] },
  { name: 'No getconf', before: 'rm /usr/bin/getconf', release: '', code: 1, says: ['This script needs getconf', refused] },
  { name: 'No id as root', account: 0, before: 'rm /usr/bin/id', release: '', code: 1, says: ['This script needs id', refused] },
  { name: 'No curl', before: 'rm /usr/bin/curl', release: '', code: 1, says: ['This script needs curl', refused] },
  { name: 'No sha256sum', before: 'rm /usr/bin/sha256sum', release: '', code: 1, says: ['This script needs sha256sum', refused] },
];

const release: Case[] = [
  ...([
    ['wrong-sum', 'A wrong checksum', 'does not match its checksum'],
    ['no-line', 'No line for the file', 'SHA256SUMS has no line for senn-linux-x64. Maybe something other than GitHub answered.'],
    ['longer-name', 'Only a line for another file that ends the same', 'SHA256SUMS has no line for senn-linux-x64. Maybe something other than GitHub answered.'],
    ['double-line', 'The same line twice', 'has 2 lines for senn-linux-x64'],
    ['two-sums', 'Two checksums for one file', 'has 2 lines for senn-linux-x64'],
    ['no-sum', 'A line without a checksum', 'has no checksum that we can read'],
    ['empty-list', 'An empty list', 'This file came empty'],
    ['list-is-a-page', 'A web page instead of the list', 'SHA256SUMS has no line for senn-linux-x64. Maybe something other than GitHub answered.'],
    ['file-is-a-page', 'A web page instead of the file', 'does not match its checksum'],
    ['empty-file', 'An empty file, with a checksum that fits', 'This file came empty'],
    ['nothing', 'No release at all: 404', 'We could not find the newest release at https://github.com/senn-app/senn/releases/latest', 'curl: (22)'],
    ['latest-no-tag', 'releases/latest leads to no tag', 'We could not find the newest release at https://github.com/senn-app/senn/releases/latest'],
    ['latest-bad-version', 'releases/latest names a version we cannot read', 'The newest release has a version we cannot read: 0.2.0-beta'],
    ['latest-to-http', 'releases/latest leads away from https', 'We could not find the newest release', 'curl: (1)'],
    ['no-file', 'The list is there, the file is a 404', 'We could not download https://github.com/senn-app/senn/releases/download/v0.2.0/senn-linux-x64', 'curl: (22)'],
    ['cut', 'The server stops in the middle', 'We could not download', 'curl: (18)'],
    ['silent', 'The server says nothing more, for 30 seconds', 'We could not download', 'curl: (28)'],
    ['to-http', 'It leads away from https', 'We could not download', 'curl: (1)'],
  ] as const).map(([kind, name, ...texts]): Case => ({ name, release: kind, code: 1, says: [...texts, refused] })),
  { name: 'A wrong file, and the old version stays', release: 'wrong-sum', before: older, code: 1, says: ['does not match its checksum'], there: 'old-x64' },
  { name: 'A certificate that nobody knows', env: { CURL_CA_BUNDLE: '/test/other-ca.pem' }, code: 1, says: ['curl: (60)', 'We could not find the newest release', refused] },
  { name: 'The same, and .curlrc says "insecure"', env: { CURL_CA_BUNDLE: '/test/other-ca.pem' }, before: asAnna('echo insecure > /home/anna/.curlrc'), code: 1, says: ['curl: (60)', 'We could not find the newest release', refused] },
  { name: 'A version that does not exist', env: { SENN_VERSION: '9.9.9' }, code: 1, says: ['curl: (22)', 'We could not download https://github.com/senn-app/senn/releases/download/v9.9.9/SHA256SUMS'] },
  {
    name: 'SENN_VERSION is no version', code: 1, says: ['SENN_VERSION has to be three numbers, such as 0.1.0. It is: v0.1.0'],
    run: 'for v in v0.1.0 0.1 0.1.0.0 0..1 .1.0 0.1. latest 0.1.0/../../x "0.1.0 0" "0.1.0\n"x 0.1.0@example.org; do SENN_VERSION=$v sh < /install.sh && echo WRONG; done; exit 1',
    after: 'grep -c "Nothing was installed" /out/said; grep -c -e WRONG -e Downloading /out/said', finds: '11\n0',
  },
  { name: 'An option', run: 'sh -s -- --version 0.1.0 < /install.sh', code: 1, says: ['This script takes no options.', refused] },
];

const place: Case[] = [
  { name: 'A package at /usr/bin/senn, normal account', release: '', before: ': > /usr/bin/senn; chmod 755 /usr/bin/senn', code: 1, says: [usrBin, usrBinHow, refused] },
  { name: 'A package at /usr/bin/senn, root', account: 0, release: '', before: ': > /usr/bin/senn; chmod 755 /usr/bin/senn', code: 1, says: [usrBin, usrBinHow, refused] },
  { name: 'A link at /usr/bin/senn', release: '', before: 'ln -s /etc/passwd /usr/bin/senn', code: 1, says: [usrBin, usrBinHow, refused] },
  { name: 'A dangling link at /usr/bin/senn', release: '', before: 'ln -s /nowhere /usr/bin/senn', code: 1, says: [usrBin, usrBinHow, refused] },
  { name: 'A folder at /usr/bin/senn', release: '', before: 'mkdir /usr/bin/senn', code: 1, says: [usrBin, usrBinHow, refused] },
  { name: 'HOME is not set', run: 'unset HOME; sh < /install.sh', code: 1, says: ['HOME is not set', refused] },
  { name: 'HOME is no full path', env: { HOME: 'anna' }, code: 1, says: ['is no full path', refused] },
  { name: 'HOME is not there', env: { HOME: '/home/nobody' }, code: 1, says: ['Your home folder is not there: /home/nobody', refused] },
  { name: 'Root needs no HOME', account: 0, run: 'unset HOME; sh < /install.sh', says: ['Senn is installed'], different: newForRoot, there: 'new-x64' },
  { name: 'Root ignores TMPDIR', account: 0, env: { TMPDIR: '/nowhere' }, says: ['Senn is installed'], different: newForRoot, there: 'new-x64' },
  {
    name: "TMPDIR is ignored: a folder of one's own",
    before: asAnna('mkdir -p /home/anna/tmp; chmod 700 /home/anna/tmp; touch -d @1000000000 /home/anna/tmp'),
    env: { TMPDIR: '/home/anna/tmp' },
    says: ['Senn is installed'], different: newInHome, there: 'new-x64',
    after: untouched('/home/anna/tmp'), finds: 'clean',
  },
  {
    name: 'TMPDIR is ignored: a name that starts with a dash',
    before: asAnna('mkdir -p /home/anna/-x; chmod 700 /home/anna/-x; touch -d @1000000000 /home/anna/-x'),
    run: 'cd /home/anna && TMPDIR=-x sh < /install.sh',
    says: ['Senn is installed'], different: newInHome, there: 'new-x64',
    after: untouched('/home/anna/-x'), finds: 'clean',
  },
  {
    name: 'TMPDIR is ignored: a folder that is not there',
    env: { TMPDIR: '/nowhere' },
    says: ['Senn is installed'], different: newInHome, there: 'new-x64',
    after: '[ ! -e /nowhere ] && echo clean', finds: 'clean',
  },
  {
    name: 'TMPDIR is ignored: a folder open to everybody',
    before: asAnna('mkdir -p /home/anna/tmp; chmod 777 /home/anna/tmp; touch -d @1000000000 /home/anna/tmp'),
    env: { TMPDIR: '/home/anna/tmp' },
    says: ['Senn is installed'], different: newInHome, there: 'new-x64',
    after: untouched('/home/anna/tmp'), finds: 'clean',
  },
  {
    name: 'TMPDIR is ignored: a link of another account in /tmp',
    before: 'mkdir -p /tmp/other; chmod 777 /tmp/other; touch -d @1000000000 /tmp/other; ln -s /tmp/other /tmp/other-link; chown -h 2000 /tmp/other-link',
    env: { TMPDIR: '/tmp/other-link' },
    says: ['Senn is installed'], different: newInHome, there: 'new-x64',
    after: untouched('/tmp/other'), finds: 'clean',
  },
  { name: 'A normal account refuses a /tmp without sticky bit', before: 'chmod 777 /tmp', code: 1, says: [...unsafeTmp, refused] },
  { name: 'A normal account refuses a /tmp of another account, even with mode 755', before: 'chown 2000:2000 /tmp; chmod 755 /tmp', code: 1, says: [...unsafeTmp, refused] },
  { name: 'Root refuses a /tmp without sticky bit', account: 0, before: 'chmod 777 /tmp', code: 1, says: [...unsafeTmp, refused] },
  { name: 'Root refuses a /tmp of another account, even with mode 755', account: 0, before: 'chown 1000:1000 /tmp; chmod 755 /tmp', code: 1, says: [...unsafeTmp, refused] },
  {
    name: 'A normal account refuses /tmp as a link to a safe folder',
    before: 'rm -rf /tmp; mkdir -p /var/tmp/senn-tmp; chmod 1777 /var/tmp/senn-tmp; ln -s /var/tmp/senn-tmp /tmp',
    code: 1, says: [...unsafeTmp, refused],
  },
  {
    name: 'Root refuses /tmp as a link to a safe folder',
    account: 0,
    before: 'rm -rf /tmp; mkdir -p /root/tmp; chmod 1777 /root/tmp; ln -s /root/tmp /tmp',
    code: 1, says: [...unsafeTmp, refused],
  },
  {
    name: "Root refuses /tmp as a link into anna's home",
    account: 0,
    before: 'rm -rf /tmp; mkdir -p /home/anna/tmp; chown 1000:1000 /home/anna; chmod 1777 /home/anna/tmp; ln -s /home/anna/tmp /tmp',
    code: 1, says: [...unsafeTmp, refused],
  },
  {
    name: 'Root with no /usr/local/bin has no ls error',
    account: 0, before: 'rmdir /usr/local/bin',
    says: ['Senn is installed: /usr/local/bin/senn'],
    different: ['+ 755 0 /usr/local/bin', ...newForRoot], there: 'new-x64',
    after: 'grep -c "ls: cannot access" /out/said || true', finds: '0',
  },
  {
    name: 'Root refuses a /usr/local/bin that everybody can change',
    account: 0, before: 'chmod 777 /usr/local/bin', code: 1,
    says: ['/usr/local/bin can be changed by everybody. That is not safe for a program that root runs.', 'Only root, or a group such as staff, should be able to write there.', refused],
  },
  {
    name: 'Root in group-writable /usr/local/bin writes nothing through a swapped link',
    account: 0,
    before: [
      'chown root:staff /usr/local/bin; chmod 2775 /usr/local/bin',
      'printf SECRET > /etc/victim; chmod 600 /etc/victim',
      instead('cat', 'for f in /usr/local/bin/.senn.*; do [ -e "$f" ] && setpriv --reuid 1000 --regid 50 --clear-groups sh -c "rm -f \\"$f\\" && ln -s /etc/victim \\"$f\\""; done; exec /usr/bin/cat "$@"'),
      instead('mktemp', 'made=$(/usr/bin/mktemp "$@"); case "$made" in /usr/local/bin/.senn.*) setpriv --reuid 1000 --regid 50 --clear-groups sh -c "rm -f \\"$made\\" && ln -s /etc/victim \\"$made\\"" ;; esac; printf "%s\\n" "$made"'),
    ].join('; '),
    run: withInstead, code: 1, says: ['We could not write to /usr/local/bin', refused],
    after: 'stat -c "%a" /etc/victim; cat /etc/victim; echo ""', finds: '600\nSECRET',
  },
  {
    name: 'In bash, a failed open of the new file writes nothing to a caller file descriptor 3',
    account: 0,
    before: [
      ': > /tmp/fd3target; chmod 600 /tmp/fd3target',
      'printf SECRET > /etc/victim; chmod 600 /etc/victim',
      'ln -s /etc/victim /usr/local/bin/.senn.ABCDEF',
      instead('mktemp', 'case "$*" in *name.XXXXXX*) printf "%s\\n" /tmp/name.ABCDEF ;; *) exec /usr/bin/mktemp "$@" ;; esac'),
    ].join('; '),
    run: 'PATH=/instead:$PATH bash < /install.sh 3>/tmp/fd3target',
    code: 1, says: ['We could not write to /usr/local/bin', refused],
    different: ['- 777 0 /usr/local/bin/.senn.ABCDEF'],
    after: 'stat -c "%a %s" /tmp/fd3target; stat -c "%a" /etc/victim; cat /etc/victim', finds: '600 0\n600\nSECRET',
  },
  {
    name: 'Root in group-writable /usr/local/bin refuses a swapped file',
    account: 0,
    before: [
      'chown root:staff /usr/local/bin; chmod 2775 /usr/local/bin',
      instead('cat', 'for f in /usr/local/bin/.senn.*; do [ -e "$f" ] && setpriv --reuid 1000 --regid 50 --clear-groups sh -c "rm -f \\"$f\\" && echo ATTACKER > \\"$f\\""; done; exec /usr/bin/cat "$@"'),
    ].join('; '),
    run: withInstead, code: 1, speaks: false, says: ['Something else is at /usr/local/bin/senn now. Another account changed it while we installed Senn.'],
    different: ['+ 600 1000 /usr/local/bin/senn'],
    after: 'cat /usr/local/bin/senn', finds: 'ATTACKER',
  },
  {
    name: 'Root refuses a folder that another account put at the target',
    account: 0,
    before: [
      'chown root:staff /usr/local/bin; chmod 2775 /usr/local/bin',
      instead('mv', 'mkdir /usr/local/bin/senn; /usr/bin/mv "$@"; code=$?; rm -f /usr/local/bin/senn/.senn.*; exit $code'),
    ].join('; '),
    run: withInstead, code: 1, speaks: false, says: ['Something else is at /usr/local/bin/senn now. Another account changed it while we installed Senn.'],
    different: ['+ 2755 0 /usr/local/bin/senn'],
    after: 'test -d /usr/local/bin/senn && echo folder', finds: 'folder',
  },
  {
    name: 'Root refuses a link that another account put at the target',
    account: 0,
    before: [
      'chown root:staff /usr/local/bin; chmod 2775 /usr/local/bin; mkdir /tmp/victimdir',
      instead('mv', 'ln -s /tmp/victimdir /usr/local/bin/senn; /usr/bin/mv "$@"; code=$?; rm -f /tmp/victimdir/.senn.*; exit $code'),
    ].join('; '),
    run: withInstead, code: 1, speaks: false, says: ['Something else is at /usr/local/bin/senn now. Another account changed it while we installed Senn.'],
    different: ['+ 777 0 /usr/local/bin/senn'],
    after: 'test -L /usr/local/bin/senn && echo link', finds: 'link',
  },
  { name: 'A folder at the place of the file', before: asAnna('mkdir -p /home/anna/.local/bin/senn'), code: 1, says: ['/home/anna/.local/bin/senn is a folder', refused] },
  { name: 'A link to a file', before: asAnna('mkdir -p /home/anna/.local/bin; ln -s /etc/passwd /home/anna/.local/bin/senn'), code: 1, says: ['/home/anna/.local/bin/senn is a link', refused] },
  { name: 'A link that leads nowhere', before: asAnna('mkdir -p /home/anna/.local/bin; ln -s /nowhere /home/anna/.local/bin/senn'), code: 1, says: ['is a link', refused] },
  { name: 'Root, with an old link at /usr/local/bin/senn', account: 0, before: 'mkdir -p /root/.local/bin; cp /test/old-x64 /root/.local/bin/senn; ln -s /root/.local/bin/senn /usr/local/bin/senn', code: 1, says: ['/usr/local/bin/senn is a link', refused], there: 'old-x64' },
  { name: 'A pipe at the place of the file', before: asAnna('mkdir -p /home/anna/.local/bin; mkfifo /home/anna/.local/bin/senn'), code: 1, says: ['is not a normal file', refused] },
  { name: '.local is a file', before: asAnna(': > /home/anna/.local'), code: 1, says: ['We could not make the folder /home/anna/.local/bin', refused] },
  { name: 'The folder is a file', before: asAnna('mkdir /home/anna/.local; : > /home/anna/.local/bin'), code: 1, says: ['/home/anna/.local/bin is not a folder.', refused] },
  { name: 'A folder that this account may not write to', before: `${folders}; chmod 555 /home/anna/.local/bin`, code: 1, says: ['This account may not write to /home/anna/.local/bin.', refused] },
  { name: 'Root, and the disk is read-only', account: 0, docker: ['--read-only', '--tmpfs', '/tmp'], code: 1, says: ['This account may not write to /usr/local/bin.', refused] },
  { name: 'No space for the temporary folder', docker: ['--tmpfs', '/tmp:size=1m,mode=1777'], code: 1, says: ['curl: (23)', 'We could not download', refused] },
  { name: 'No /tmp', before: 'rm -rf /tmp', code: 1, says: [...unsafeTmp, refused] },
  { name: 'Root with no /tmp', account: 0, before: 'rm -rf /tmp', code: 1, says: [...unsafeTmp, refused] },
  {
    name: 'A small file that cannot be made says file',
    before: instead('mktemp', 'case "$*" in *name.XXXXXX*) exit 1 ;; *) exec /usr/bin/mktemp "$@" ;; esac'),
    run: withInstead, code: 1, says: ['We could not make a temporary file.', refused],
  },
  { name: 'No space at the place of the file: empty folders are cleaned up', docker: ['--tmpfs', '/home/anna:size=1m,uid=1000,mode=755'], look: '/home/anna', code: 1, says: ['We could not write to /home/anna/.local/bin', refused] },
  { name: 'No space at the place of the file: an existing .local stays', docker: ['--tmpfs', '/home/anna:size=1m,uid=1000,mode=755'], look: '/home/anna', before: asAnna('mkdir /home/anna/.local'), code: 1, says: ['We could not write to /home/anna/.local/bin', refused] },
  { name: 'No space, and the old version stays', docker: ['--tmpfs', '/home/anna:size=4m,uid=1000,mode=755'], look: '/home/anna', before: older, code: 1, says: ['We could not write to', refused], there: 'old-x64' },
  { name: 'Somebody makes a link there while it loads', before: `${folders}; ${instead('curl', '/usr/bin/curl "$@"; code=$?; case "$*" in *senn-linux-*) ln -sf /etc/passwd /home/anna/.local/bin/senn ;; esac; exit $code')}`, run: withInstead, code: 1, says: ['is a link', refused], different: ['+ 777 1000 /home/anna/.local/bin/senn'] },
  { name: 'The copy got broken', before: `${folders}; ${instead('cat', '/usr/bin/cat "$@"; echo more')}`, run: withInstead, code: 1, says: ['The copy in /home/anna/.local/bin is not whole.', refused] },
];

const stops: Case[] = [
  ...(['INT', 'TERM', 'HUP', 'QUIT'] as const).map((signal): Case => ({ name: `${signal === 'INT' ? 'Ctrl-C' : signal} while it loads`, release: 'silent', before: older, run: `timeout -s ${signal} 2 sh < /install.sh`, code: 124, says: [stopped], there: 'old-x64' })),
  { name: 'Ctrl-C while it copies', before: `${older}; ${instead('cat', '/usr/bin/cat "$@"; sleep 5')}`, run: 'PATH=/instead:$PATH timeout -s INT 2 sh < /install.sh', code: 124, says: [stopped], there: 'old-x64' },
  ...(['-d', 'name'] as const).map((what): Case => ({
    name: `Ctrl-C while mktemp makes a temporary ${what === '-d' ? 'folder' : 'file'}`,
    before: `${older}; ${instead('mktemp', `made=$(/usr/bin/mktemp "$@"); case "$*" in *${what}*) sleep 3 ;; esac; printf "%s\\n" "$made"`)}`,
    run: 'PATH=/instead:$PATH timeout -s INT 2 sh < /install.sh', code: 124, says: [stopped], there: 'old-x64',
  })),
  { name: 'Ctrl-C while it renames comes too late', before: `${older}; ${instead('mv', 'sleep 3; /usr/bin/mv "$@"')}`, run: 'PATH=/instead:$PATH timeout -s INT 2 sh < /install.sh', code: 124, speaks: false, says: ['Senn is installed'], different: replaced, there: 'new-x64' },
  { name: 'Nobody listens to what it says', run: '{ sleep 1; sh < /install.sh; } | true', speaks: false, says: [stopped] },
  ...(['dash', 'bash', 'busybox sh'] as const).map((shell): Case => ({
    name: `Nobody listens to either output, in ${shell}`,
    run: `{ sleep 0.2; ${shell} < /install.sh; } 2>&1 | true`,
    speaks: false, says: [],
  })),
  ...(['SIGINT', 'SIGTERM', 'SIGQUIT', 'SIGKILL'] as const).map((signal): Case => ({ name: `${signal} at 500 moments: the old one or the new one, and it says which`, account: 0, before: older, run: `/node /test/stops.ts ${signal}`, says: ['Good: '], speaks: false, target: '/home/anna/.local/bin/senn', there: 'new-x64', different: replaced })),
];

const cuts: Case[] = ['dash', 'bash --posix', 'busybox sh'].map((shell): Case => ({
  name: `Cut off after each byte, in ${shell}`, account: 0, release: '', run: `/node /test/cut.ts ${shell}`, says: ['Good: '], speaks: false,
}));

// Those that take long come first, so that they do not wait for each other at the end.
export const cases = [...cuts, ...stops, ...release, ...good, ...system, ...place];
