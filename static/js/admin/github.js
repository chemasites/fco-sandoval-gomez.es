// GitHub from the browser. The keys come sealed inside the page: see .github/scripts/lock-page.js.

// Status 0 means that there was no answer.
const failure = status => Object.assign(new Error(`GitHub ${status}`), { status });
const base64 = bytes => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));

// `repository` is "owner/name#branch", or "owner/name" for the main branch.
export function connect({ api, repository: address, key }) {
    const [repository, branch = 'main'] = address.split('#');
    let last = Promise.resolve();

    async function ask(method, path, { body = undefined, accept = 'application/vnd.github+json', cache = /** @type {RequestCache} */ ('no-store') } = {}) {
        let answer;
        try {
            answer = await fetch(`${api}/repos/${repository}${path}`, {
                method,
                cache,
                headers: { Accept: accept, Authorization: `Bearer ${key}` },
                body: body && JSON.stringify(body),
                signal: AbortSignal.timeout(90000),
            });
        } catch {
            throw failure(0);
        }
        if (!answer.ok) throw failure(answer.status);
        return answer;
    }

    return {
        // Where people who can see the repository find its files.
        folder: `https://github.com/${repository}/raw/${branch}/`,
        // GitHub refuses two writes to one repository at the same time.
        inOrder(task) {
            last = last.then(task, task);
            return last;
        },
        read: async path => (await ask('GET', path)).json(),
        send: async (method, path, body) => (await ask(method, path, { body })).json(),
        // A folder comes as a list, a file with its content in base64.
        look: async path => (await ask('GET', `/contents/${path}?ref=${branch}`)).json(),
        file: (path, cache) => ask('GET', `/contents/${path}?ref=${branch}`, { accept: 'application/vnd.github.raw+json', cache }),
        async write(path, bytes, message, sha) {
            const { content } = await (await ask('PUT', `/contents/${path}`, { body: { message, branch, content: base64(bytes), sha } })).json();
            return content.sha;
        },
        remove: (path, message, sha) => ask('DELETE', `/contents/${path}`, { body: { message, branch, sha } }),
    };
}
