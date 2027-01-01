---
name: rotate-author-access
description: Use to change the password of the author's page /admin/ (random or one of their own), to renew its two GitHub tokens or the one of the thesis annex, or when someone else may have had either ("cambiar la contraseña de Paco", "rotar las llaves", "alguien tiene la contraseña").
---

`/admin/` opens with a password. Behind it are two GitHub tokens. A third one, which only reads the thesis annex at deploy, is not in the page. Anyone who entered could have copied them, and they keep working after the password changes. Ask why it has to change if the user has not said:

| Why | Follow |
| --- | --- |
| They want another password, or forgot it | Password |
| The tokens are about to expire (`README.md` has the date) | Tokens |
| Someone else had the password, or a device that remembered it is lost | Someone else had it |

Never write a password or a token in the chat, a command or a file, or ask the user to. `.github/scripts/author-access.js` reads them from a window or the clipboard and prints none. It needs a Mac and `gh`.

## Password

- Random, which is what to recommend: `node .github/scripts/author-access.js password`. It leaves five words in the clipboard. Tell the user to paste them in the password manager before copying anything else.
- Their own: `node .github/scripts/author-access.js password custom`. Tell the user first that a window will ask for it twice. It takes 16 characters or more. Advise against names, places and dates, because anyone can download the sealed page and try passwords on it.

Both store it, deploy and check the live page, in about two minutes. Then tell the user to give it to Paco. Browsers ask for it the next time they load the page. Drafts and posts do not change.

## Tokens

1. Run `node .github/scripts/author-access.js links`. Open each link, choose "Only select repositories", tick the repository that the link is for and press "Generate token".
2. Copy the token and run `node .github/scripts/author-access.js token drafts`, or `token issues` or `token annex`, one for each link. The script refuses a token that cannot do its job or can do more. If it is right, the script stores it and empties the clipboard.
3. With all stored, run `node .github/scripts/author-access.js deploy`.
4. Delete the old ones at https://github.com/settings/personal-access-tokens. The new ones have the date in their name.
5. Change the expiry date in `README.md`.

The user creates the tokens. If they ask you to do it in their browser, take no screenshot and read nothing after the last click, because the page shows the token. Press only the copy button. A password or fingerprint prompt is for the user.

## Someone else had it

1. Delete the two tokens of the page, `Borradores de Paco` and `Publicar en la web de Paco`, at https://github.com/settings/personal-access-tokens. The one of the annex is not in the page. Tell the user that, until step 3, Paco's page saves only in his browser.
2. Follow steps 1 and 2 of Tokens for those two.
3. Follow Password. Its deploy also publishes the new tokens.
4. Look for what Paco did not do: `gh issue list --state all --limit 30`, `git log --since=<date> -- content`, and the texts in `chemasites/fco-sandoval-gomez.es-drafts`. Ask before undoing anything.

If a step fails, report what the script says. A failed deploy leaves the previous page up.
