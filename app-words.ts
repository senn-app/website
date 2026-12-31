// The words of the app pages and the privacy line, in one place so that a change is easy.
export const appWords = {
  title: 'Senn on your phone',
  intro: "I'm building an app that shows what your server asks. Leave your email, and I'll write when you can try it.",
  label: 'Your email',
  hint: 'On Android, the one of your Google account.',
  button: 'Send',
  small: 'Only for this test.',
  privacy: 'Privacy',
  thanks: {
    title: 'Thanks!',
    text: "I'll write when you can install it.",
  },
  again: {
    title: "That didn't work",
    before: 'Try again',
    between: ', or write to ',
    address: 'hello@getsenn.dev',
    after: '.',
  },
  privacyLine: "Your email from getsenn.dev/app comes to me as a mail, and this site doesn't store it. I only use it for the test, at Google or Apple.",
} as const;
