---
name: rotate-author-access
description: Use to change the password of the author's page /admin/, to renew its two GitHub tokens, or when someone else may have had either ("cambiar la contraseña", "rotar las llaves", "alguien tiene la contraseña").
---

`/admin/` opens with a password. Behind it are two GitHub tokens, or only the one for issues when the site keeps its drafts itself (`status` says it). Anyone who entered could have copied them, and they keep working after the password changes. Ask why it has to change if the user has not said:

| Why | Follow |
| --- | --- |
| They want another password, or forgot it | Password |
| The tokens are about to expire (`node .github/scripts/author-access.js status` says when) | Tokens |
| Someone else had the password, or a device that remembered it is lost | Someone else had it |

Never write a password or a token in the chat, a command or a file, or ask the user to. `.github/scripts/author-access.js` reads them from the clipboard and prints none. It needs a Mac and `gh`.

## Password

`node .github/scripts/author-access.js password` makes six random words, stores them, deploys and checks the live page, in about two minutes. It leaves them in the clipboard: tell the user to paste them in the password manager before copying anything else. Then the client needs them. Browsers ask for the password the next time they load the page. Drafts and posts do not change. A new domain has the same effect.

There is no way to choose one: anyone can download the sealed page and try the passwords that people choose.

## Tokens

1. Run `node .github/scripts/author-access.js links`. Open each link, choose "Only select repositories", tick the repository that the link is for and press "Generate token", and again in the window that asks to confirm.
2. Copy the token and run `node .github/scripts/author-access.js token drafts`, or `token issues` for the other. The script refuses a token that cannot do its job or can do more. If it is right, the script stores it and empties the clipboard.
3. With both stored, run `node .github/scripts/author-access.js deploy`.
4. Delete the old ones at https://github.com/settings/personal-access-tokens. The new ones have the date in their name.
5. Run `node .github/scripts/author-access.js status`: every line must say `ok`.

The user creates the tokens. If they ask you to do it in their browser, take no screenshot and read nothing after the last click, because the page shows the token. Press only the copy button. A password or fingerprint prompt is for the user.

## Move the drafts to another repository

1. Look for texts in `textos/` of the old one. If there are any, ask the client to publish or delete them first: a text names its photos by the address of the old repository.
2. On a branch, change `drafts_repository` in `config.toml`. Then `node .github/scripts/author-access.js prepare` makes the new one, private. Run the checks.
3. On that branch, make and store its token: steps 1 and 2 of Tokens. If a deploy reads something else with the old token, give that its own token before this one.
4. Merge the branch to `main` and push at once, because only `main` is deployed. Until the deploy ends, the page on the web still writes in the old repository.
5. Enter in the live page, write a draft until it says "Guardado", see it in the new repository and delete it. A page that was open from before must be loaded again.
6. Last, delete the old token, and the old repository or its `fotos/` if nothing else uses them. Ask first, because it cannot be undone.

## Someone else had it

1. Delete both tokens at https://github.com/settings/personal-access-tokens. Tell the user that, until step 3, the client's page saves only in his browser and he cannot publish.
2. Follow steps 1 and 2 of Tokens.
3. Follow Password. Its deploy also publishes the new tokens.
4. Look for what the client did not do: `gh issue list --state all --limit 30`, `git log --since=<date> -- content`, and the texts in the drafts repository. Ask before undoing anything.

If a step fails, report what the script says. A failed deploy leaves the previous page up.
