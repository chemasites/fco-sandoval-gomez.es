// GitHub from the browser. The keys come sealed inside the page: see .github/scripts/lock-page.js.

export class GitHubError extends Error {
    // Status 0 means that there was no answer.
    constructor(status) {
        super(`GitHub ${status}`);
        this.status = status;
    }
}

const base64 = bytes => btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));

// "owner/name#branch", or the main branch when there is none.
export function readAddress(address) {
    const [repository, branch = 'main'] = address.split('#');
    return { repository, branch };
}

export function connect({ api, repository: address, key }) {
    const { repository, branch } = readAddress(address);

    async function ask(method, path, body, accept = 'application/vnd.github+json') {
        let answer;
        try {
            answer = await fetch(`${api}/repos/${repository}${path}`, {
                method,
                cache: 'no-store',
                headers: { Accept: accept, Authorization: `Bearer ${key}` },
                body: body && JSON.stringify(body),
                signal: AbortSignal.timeout(90000),
            });
        } catch {
            throw new GitHubError(0);
        }
        if (!answer.ok) throw new GitHubError(answer.status);
        return answer;
    }

    return {
        read: async path => (await ask('GET', path)).json(),
        send: async (method, path, body) => (await ask(method, path, body)).json(),
        // A folder comes as a list, a file with its content in base64.
        look: async path => (await ask('GET', `/contents/${path}?ref=${branch}`)).json(),
        file: path => ask('GET', `/contents/${path}?ref=${branch}`, undefined, 'application/vnd.github.raw+json'),
        async write(path, bytes, message, sha) {
            const { content } = await (await ask('PUT', `/contents/${path}`, { message, branch, content: base64(bytes), sha })).json();
            return content.sha;
        },
        remove: (path, message, sha) => ask('DELETE', `/contents/${path}`, { message, branch, sha }),
    };
}
