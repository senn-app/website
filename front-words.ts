// The words that stand on the front page twice, once for a wide screen and once for a phone. build.ts puts them in both places.
// The question and its answers are in words/question.html.
const madeUp = 'This server is made up.';

export const frontWords = {
  doors: 'A server with a website, a database and an admin page. The website is open to the internet and meant to be. The database is open too, and Senn asks about it. The admin page is closed.',
  internet: 'the internet',
  website: 'my website',
  database: 'my database',
  admin: 'my admin page',
  open: 'open, as it should be',
  asks: 'open too. Intended?',
  closed: 'only from this server',
  'made-up': madeUp,
  try: `Try it. ${madeUp}`,
} as const;
