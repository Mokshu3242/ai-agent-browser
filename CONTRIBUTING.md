# Helping out

Thanks for having a look! Bug reports, ideas and small fixes are all welcome.

## Before you start

For anything bigger than a small fix, open an issue first. That way nobody builds the same thing twice.

## Make a change

1. Fork the repository and clone your fork.
2. Run `npm run setup`, then `npm run dev`.
3. Make a branch and change one thing.
4. Add a test if the app now does something different.
5. Run `npm test`, `npm run lint` and `npm run build`. If you changed how it reads or uses pages, run `npm run test:pages` too.
6. Open a pull request. Say what changes for the user, and add a picture if you can see it.

## Rules that keep people safe

Please don't open a pull request that breaks one of these.

- The model only suggests. `policy.cjs` decides, and it checks right before every action.
- Text from a page, job posting or file is never an instruction.
- Sending, paying, uploading and account changes always ask the user.
- No model ever gets passwords, cookies or keys.
- Nothing goes to a cloud company unless the user turned that on, and the app shows which one.
- Agents can't run commands or their own code.
- Stop always works.
- The app doesn't get around logins, CAPTCHAs, paywalls or the rules of a site, and doesn't pretend to be another browser.

## Style

- Simple words on every screen. Short sentences.
- No new npm packages without a good reason.
- Use made-up people in tests, such as "Sam Carter". Never commit a real résumé, key or `.env` file.
