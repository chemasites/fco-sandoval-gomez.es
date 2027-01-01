// What the author sends as an issue becomes one post. The publishing workflow and the local demo both run this.
const fs = require('fs');
const path = require('path');
const { FormError, contentPath, createContent, deleteDraft, isDeletion, isUndated, isWithdrawal, saveContent, withdrawContent } = require('./content-creator');
const { localizeImages } = require('./content-images');
const { loadFolio } = require('./folio');

// `isNew`: the issue was just opened.
async function publishIssue(issue, /** @type {Record<string, any>} */ { root = 'content', staticRoot = 'static', isNew = false, ...images } = {}) {
  if (isWithdrawal(issue.body)) {
    return { filename: withdrawContent(issue.body, issue.number, fs, root, isNew), contentPath: '', verb: 'withdraw' };
  }
  if (isDeletion(issue.body)) {
    const filename = deleteDraft(issue.body, issue.number, fs, root, isNew);
    // Its photos have been on the web, and would stay there.
    if (filename) fs.rmSync(path.join(staticRoot, 'images', path.basename(path.dirname(filename)), path.basename(filename, '.md')), { recursive: true, force: true });
    return { filename, contentPath: '', verb: 'delete' };
  }
  // The day where the author lives: just after midnight, GitHub may still be in the day before.
  const timeZone = loadFolio(process.env.FOLIO_ROOT).timezone || 'UTC';
  // A draft without a date takes the day it is published, and not the day it was begun.
  const published = !isNew && isUndated(issue, fs, root) ? issue.updated_at : issue.created_at;
  const created = createContent(issue.body, { defaultDate: new Date(published).toLocaleDateString('sv-SE', { timeZone }), issueNumber: issue.number });
  const saved = await localizeImages(saveContent({ ...created, isNew }, fs, root), { staticRoot, ...images });
  if (created.draft) return { filename: saved.filename, contentPath: '', verb: 'draft' };
  return { filename: saved.filename, contentPath: contentPath(saved.filename), verb: saved.updated ? 'update' : 'add new' };
}

module.exports = { publishIssue, FormError };
