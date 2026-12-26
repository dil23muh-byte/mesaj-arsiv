// Gomulu Node'da Unicode tablolari yok: \p{..} kaliplarini acik araliklara cevirir
const fs = require('fs'), path = require('path'), babel = require('@babel/core');
const plugins = ['@babel/plugin-transform-unicode-property-regex', '@babel/plugin-transform-unicode-sets-regex'].map(require);
let n = 0;
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f);
    else if (/\.[cm]?js$/.test(f)) {
      const src = fs.readFileSync(f, 'utf8');
      if (!/\\[pP]\{/.test(src)) continue;
      const out = babel.transformSync(src, { babelrc: false, configFile: false, sourceType: 'unambiguous', plugins }).code;
      fs.writeFileSync(f, out); n++;
      if (/\\\\[pP]\{/.test(out)) console.log('UYARI, metin icinde kalip:', f);
    }
  }
})(process.argv[2]);
console.log(n, 'dosya donusturuldu');
