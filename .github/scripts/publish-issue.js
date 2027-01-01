// What the author sends as an issue becomes one post. The publishing workflow and the local demo both run this.
const fs = require('fs');
const { FormError, contentPath, createContent, deleteDraft, isDeletion, isUndated, isWithdrawal, saveContent, withdrawContent } = require('./content-creator');
const { localizeImages } = require('./content-images');
const { loadFolio } = require('./folio');

async function publishIssue(issue, /** @type {Record<string, any>} */ { root = 'content', staticRoot = 'static', ...images } = {}) {
  if (isWithdrawal(issue.body)) {
    return { filename: withdrawContent(issue.body, issue.number, fs, root), contentPath: '', verb: 'withdraw' };
  }
  if (isDeletion(issue.body)) return { filename: deleteDraft(issue.body, issue.number, fs, root), contentPath: '', verb: 'delete' };
  // The day where the author lives: just after midnight, GitHub may still be in the day before.
  const timeZone = loadFolio(process.env.FOLIO_ROOT).timezone || 'UTC';
  // A draft without a date takes the day it is published, and not the day it was begun.
  const published = isUndated(issue, fs, root) ? issue.updated_at : issue.created_at;
  const created = createContent(issue.body, { defaultDate: new Date(published).toLocaleDateString('sv-SE', { timeZone }), issueNumber: issue.number });
  const saved = await localizeImages(saveContent(created, fs, root), { staticRoot, ...images });
  if (created.draft) return { filename: saved.filename, contentPath: '', verb: 'draft' };
  return { filename: saved.filename, contentPath: contentPath(saved.filename), verb: saved.updated ? 'update' : 'add new' };
}

module.exports = { publishIssue, FormError };
