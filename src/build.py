# สร้าง index.html จาก src/: python3 src/build.py
import pathlib
d = pathlib.Path(__file__).parent
h = (d / 'head.html').read_text(); s = (d / 'app.js').read_text()
r = (d / 'roster-cfw-2026-12.json').read_text().replace('<', '\\u003c')
lib = (d.parent / 'lib' / 'roster.js').read_text().replace('export ', '')  # โค้ดเดียวกับที่ api/db.js ใช้
(d.parent / 'index.html').write_text(h + '<script>\n' + s.replace('__ROSTERLIB__', lib).replace('__ROSTER__', r) + '\n</script>\n</body>\n</html>\n')
print('built index.html')
