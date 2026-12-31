---
name: rotate-author-access
description: Use to change the password of the author's page /escribir/ (random or one of their own), to renew its two GitHub tokens, or when someone else may have had either ("cambiar la contraseña de Paco", "rotar las llaves", "alguien tiene la contraseña").
---

Two things open `/escribir/`: a password and, sealed behind it, two GitHub tokens. Whoever has entered once could copy the tokens, and those go on working after the password changes. So the reason decides the steps. If the user has not given it, ask.

| Why | Do |
| --- | --- |
| They want another password, or have forgotten it | Password |
| The tokens are about to expire (`README.md` has the date) | Tokens |
| Someone else had the password, or a device that remembered it is lost | Everything, starting by cutting the access |

Never write a password or a token in the chat, in a command or in a file, and never ask the user to. `.github/scripts/author-access.js` takes them from a window or from the clipboard, and prints none of them. It needs a Mac and `gh`.

## Password

- **Random, the one to recommend:** `node .github/scripts/author-access.js password`. It leaves five words in the clipboard. Tell the user at once to paste them in the password manager, before copying anything else.
- **Their own:** `node .github/scripts/author-access.js password custom`. Tell the user first that a window will ask for it twice. It needs 16 characters or more. Advise against names, places and dates: anyone can download the sealed page and try millions of passwords on it.

Both store it, publish the page again and check that the live one opens with it, in about two minutes. Then tell the user:

- They have to give it to Paco. Each browser asks for it the next time it loads the page.
- Drafts and posts stay as they are.
- A page that is already open goes on working until it is reloaded.

## Tokens

1. `node .github/scripts/author-access.js links` prints a link for each token, with everything filled in but the repository. There, choose "Only select repositories", tick the one that the link is for, and press "Generate token".
2. Copy the token and run `node .github/scripts/author-access.js token drafts`, or `token issues` for the other one. The script refuses a token that cannot do its job or that can do more, stores it and empties the clipboard.
3. With both stored, run `node .github/scripts/author-access.js deploy`.
4. Delete the two old ones at https://github.com/settings/personal-access-tokens. The new ones have the date in their name.
5. Change the expiry date in `README.md`.

Creating a token is up to the user. If they ask you to do it in their browser, stop looking at the page after the last click, because it shows the token: no screenshot and no reading, only press the copy button. A confirmation with a password or a fingerprint is theirs.

## Someone else had it

1. Cut the access first: delete both tokens at https://github.com/settings/personal-access-tokens. Until step 3, Paco's page keeps what he writes in his browser, and the site stays up but cannot be deployed. Tell the user.
2. Do steps 1 and 2 of Tokens.
3. Do Password, which also publishes the new tokens.
4. Look for what Paco did not do, and ask before undoing it: `gh issue list --state all --limit 30`, `git log --since=<date> -- content`, and the texts in the branch `borradores` of `Chemaclass/fco-sandoval-gomez-anexo`.

If a step fails, report what the script says. It stops before storing anything that is wrong, and a failed deploy leaves the page that was there.
