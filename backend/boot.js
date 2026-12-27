const fs = require('fs'), path = require('path');
const log = (m) => fs.appendFileSync(path.join(process.argv[2] || __dirname, 'log.txt'), m + '\n');
process.on('uncaughtException', (e) => log('HATA: ' + (e.stack || e)));
process.on('unhandledRejection', (e) => log('HATA: ' + (e?.stack || e)));
log('Node ' + process.version + ' basladi');
try { require('./index.js'); log('index.js yuklendi'); }
catch (e) { log('HATA: ' + e.stack); }
setInterval(() => {}, 60000); // hata olsa da surec kapanmasin
