// One issue of the author becomes one post. The publishing workflow and the local demo both run this.
const fs = require('fs');
const path = require('path');
const { FormError, contentPath, createContent, isWithdrawal, saveContent, withdrawContent } = require('./content-creator');
const { localizeImages } = require('./content-images');

async function publishIssue(issue, { root = 'content', staticRoot = 'static', ...images } = {}) {
  if (isWithdrawal(issue.body)) {
    return { filename: withdrawContent(issue.body, issue.number, fs, root), contentPath: '', verb: 'withdraw' };
  }
  const created = createContent(issue.body, issue.labels.map(label => label.name), {
    // The day in Spain: just after midnight, GitHub is still in the day before.
    defaultDate: new Date(issue.created_at).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' }),
    issueNumber: issue.number,
    published: issue.state === 'closed',
  });
  created.filename = path.join(root, path.relative('content', created.filename));
  const saved = await localizeImages(saveContent(created, fs, root), { staticRoot, ...images });
  return { filename: saved.filename, contentPath: contentPath(saved.filename), verb: saved.updated ? 'update' : 'add new' };
}

module.exports = { publishIssue, FormError };
