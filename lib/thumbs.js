// Small copies of post photos for /linkinbio, which is opened on phones inside Instagram and TikTok, often on mobile
// data. `node scripts/thumbs.js` (run by publish on a Mac) writes an 800px JPEG of each published post's header photo to
// content/uploads/thumbs/. thumb() returns that copy when it exists, otherwise the original, so a missing copy
// never breaks a page.
const fs = require('fs');
const path = require('path');
const UPLOADS = path.join(__dirname, '..', 'content', 'uploads');
const name = src => path.basename(decodeURIComponent(src)).replace(/\.[a-z0-9]+$/i, '') + '-800.jpg';
const local = src => typeof src === 'string' && src.startsWith('/uploads/') && !src.startsWith('/uploads/thumbs/');
function thumb(src) {
  if (!local(src)) return src;
  return fs.existsSync(path.join(UPLOADS, 'thumbs', name(src))) ? `/uploads/thumbs/${name(src)}` : src;
}
module.exports = { thumb, thumbName: name, isLocalUpload: local, UPLOADS };
