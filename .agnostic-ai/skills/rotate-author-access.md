---
name: rotate-author-access
description: Use to change the password of the author's page /admin/, to renew its two GitHub tokens, or when someone else may have had either ("cambiar la contraseña", "rotar las llaves", "alguien tiene la contraseña").
---

The password opens `/admin/`. Behind it are two GitHub tokens, or one when the site keeps its drafts in its own repository. Anyone who opened the panel could have copied them, and they keep working after the password changes.

Never write a password or token in chat, a command or a file, and never ask the user for one. `.github/scripts/author-access.js` reads them from the clipboard and prints none. It needs a Mac and `gh`.

Ask why, if the user has not said:

| Reason | Section |
| --- | --- |
| They want a new password, or forgot it | Password |
| The tokens expire soon (`author-access.js status` shows when, and the `Keys` workflow fails) | Tokens |
| Someone else had the password, or a device that remembers it is lost | Leaked |

## Password

1. Run `node .github/scripts/author-access.js password`. It creates six random words, stores them, copies them to the clipboard, deploys, and tests the live page.
2. Tell the user to paste the password into their password manager before copying anything else, and to send it to the client through a private channel.

Every browser asks for the new password on its next visit. Drafts and posts stay as they are. Nobody can choose the password, because anyone can download the encrypted page and try likely ones.

If the deploy fails, the new password is already stored and the next deploy will use it. Fix the deploy and run `author-access.js deploy`.

## Tokens

The user creates the tokens. If they ask you to do it in their browser, take no screenshot and read nothing after the last click, because the page shows the token. Press only the copy button. Leave password and fingerprint prompts to the user.

1. Run `node .github/scripts/author-access.js links`. Open each link, choose "Only select repositories", select the repository named there, press "Generate token" and confirm.
2. Copy the token and run `node .github/scripts/author-access.js token drafts`, or `token issues`. The script rejects a token with too few or too many permissions. It stores a valid one and clears the clipboard.
3. Run `node .github/scripts/author-access.js deploy`.
4. Delete the old tokens at https://github.com/settings/personal-access-tokens. New ones have the date in their name.
5. Check that `node .github/scripts/author-access.js status` says `ok` on every line.

## Leaked

1. Delete both tokens at https://github.com/settings/personal-access-tokens. Tell the user that the client cannot publish until step 3, and that the panel saves only in the browser.
2. Follow steps 1 and 2 of Tokens.
3. Follow Password. Its deploy also uses the new tokens.
4. Look for changes that the client did not make: `gh issue list --state all --limit 30`, `git log --since=<date> -- content`, and the drafts repository. Ask before you undo anything.

## Move the drafts to another repository

1. Look in `textos/` of the old repository. If it has texts, ask the client to publish or delete them first, because each text links to its photos there.
2. On a branch, change `drafts_repository` in `config.toml`. Run `node .github/scripts/author-access.js prepare` to create the new private repository, and run the checks.
3. Create and store its token: steps 1 and 2 of Tokens. If a deploy step also uses the old token, give that step its own token first.
4. Merge to `main` and push at once. Since step 3, the live panel cannot publish photos, and only `main` is deployed.
5. Reload the live panel, write a draft until it says "Guardado", find it in the new repository, and delete it.
6. Delete the old token and the old repository, or only its `fotos/`, if nothing else uses them. Ask the user first, because this cannot be undone.

If a step fails, report what the script says. After a failed deploy, the previous page stays online.
