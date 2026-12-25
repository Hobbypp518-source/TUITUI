# รถไฟหุ้มเกราะ

เกมขับรถไฟติดปืนฝ่า 3 แดน เล่นในเบราว์เซอร์ทั้งมือถือและคอม (three.js, JS ล้วน ไม่มีขั้นตอน build)

- `js/data.js` ตัวเลขทั้งหมด, `js/sim.js` กติกาช่วงขับ (รันใน Node ได้), `js/run.js` แผนที่ ร้าน เซฟ (`localStorage` คีย์ `rotfai-hum-kro-1`)
- `js/main.js` หน้าจอ การควบคุม กล้อง, `js/view.js` วาดขบวนกับศัตรู, `js/models.js` โมเดล, `js/world.js` พื้นกับราง, `js/gfx.js` แสงกับพื้นผิว, `js/fx.js` เอฟเฟกต์, `js/snd.js` เสียง
- แก้ไฟล์แล้วรัน `node tools/build-sw.mjs` ก่อน push ทุกครั้ง ไม่งั้นคนที่เก็บเกมไว้ออฟไลน์จะได้รุ่นเก่า
- ทดสอบ: `node tests/serve.mjs` แล้วรัน `tests/flow.mjs` (เล่นจบรอบ) `tests/offline.mjs` (ตัดเน็ต) `tests/bal.sh` (ความยาก) ใส่ `?dbg` ใน URL จะได้ `window.__g`

ที่มา: three.js (MIT), พื้นผิวจาก Poly Haven (CC0), เสียงปืนผสมจาก FreeFirearmsSFXLibrary (CC0), เพลงแต่งเองใน `tools/music.py` (เครื่องดนตรีจริงจาก VSCO 2 CE, CC0 ส่วนกีตาร์กับเบสคำนวณขึ้นเอง) แก้โน้ตแล้วรันใหม่ได้ ถ้าความยาวเปลี่ยนให้แก้ `LOOP` ใน `js/snd.js`, ฟอนต์ Kanit (OFL)
