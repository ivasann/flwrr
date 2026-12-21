from pathlib import Path
import re
code=''
for file,exports in [('json','json'),('auth','handleAuth,verifySession'),('vault','journalVault'),('billing','handleBilling,regionalPrice')]:
 src=Path('backend/src/'+file+'.js').read_text()
 src=re.sub('^import .*$', '',src,flags=re.M).replace('export ','')
 code+='const {'+exports+'}=(()=>{\n'+src+'\nreturn {'+exports+'};})();\n'
Path('frontend/_worker.js').write_text(code+Path('pages-router.js').read_text())
