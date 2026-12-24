const fs = require('fs');
const path = require('path');
const oturum = require('./_oturum');

module.exports = (req, res) => {
  const page = oturum.valid(req) ? 'panel.html' : 'giris.html';
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(fs.readFileSync(path.join(process.cwd(), 'private', page)));
};
