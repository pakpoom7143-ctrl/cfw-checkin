# CFW Fulfilment เช็คอินตามกะ: ติดตั้งบน Vercel + Supabase

หน้าตาและการทำงานเหมือนเวอร์ชันบน Claude ทุกอย่าง (จุดลงเวลา, Back-office, Plan/Show/Diff, Audit, สรุปเดือน, นำเข้าตารางกะจาก Excel)
ต่างกันที่ข้อมูลเก็บใน Supabase และพนักงานไม่ต้องมีบัญชี Claude แต่ต้องใส่ **รหัสเข้าใช้** ครั้งเดียวต่อเครื่อง

## โครงสร้างไฟล์
| ไฟล์ | หน้าที่ |
|---|---|
| `index.html` | หน้าเว็บทั้งหมด (มีตารางกะ ธ.ค. 2569 ฝังไว้แล้ว) |
| `api/db.js` | API บน Vercel ตรวจรหัสเข้าใช้แล้วอ่าน/เขียน Supabase (คีย์ลับอยู่ฝั่งเซิร์ฟเวอร์เท่านั้น) |
| `supabase.sql` | สร้างตารางและฟังก์ชันใน Supabase |
| `package.json` | ตั้งค่า Node สำหรับ Vercel |

## ทำไมเลือก Supabase
- ฟรีสำหรับขนาดนี้ (50 คน x 365 วัน = ข้อมูลไม่กี่ MB) ได้ Postgres จริง มีหน้าเว็บดูและ export ข้อมูลเป็น CSV ได้
- ต่อกับ Vercel ได้ตรง ๆ และย้ายไปใช้ Google Sheets / Power BI ภายหลังได้
- หมายเหตุ: โปรเจกต์ฟรีของ Supabase จะหยุดชั่วคราวถ้าไม่มีการใช้งาน 7 วัน (แอปนี้ใช้ทุกวัน จึงไม่ค่อยเจอ)

## ขั้นตอนติดตั้ง (ประมาณ 20 นาที)

### 1. สร้างฐานข้อมูล Supabase
1. ไปที่ https://supabase.com สมัคร/ล็อกอิน แล้วกด **New project**
2. ตั้งชื่อ เช่น `cfw-checkin`, Region เลือก **Southeast Asia (Singapore)**, ตั้งรหัสผ่านฐานข้อมูล แล้วกดสร้าง
3. เมนูซ้าย **SQL Editor** > New query > คัดลอกเนื้อหาไฟล์ `supabase.sql` ทั้งหมดไปวาง > กด **Run**
4. เมนู **Project Settings > API** จดค่า 2 ค่า:
   - **Project URL** (เช่น `https://xxxx.supabase.co`)
   - **service_role key** (ห้ามเผยแพร่ ใช้ใน Vercel เท่านั้น)

### 2. เอาโค้ดขึ้น GitHub
1. ไปที่ https://github.com/new สร้าง repository แบบ **Private** ชื่อ `cfw-checkin`
2. กด **uploading an existing file** แล้วลากไฟล์ทั้งหมดในโฟลเดอร์นี้ขึ้นไป (รวมโฟลเดอร์ `api`) > **Commit changes**

### 3. Deploy บน Vercel
1. ไปที่ https://vercel.com ล็อกอินด้วย GitHub > **Add New… > Project** > เลือก repo `cfw-checkin` > Import
2. Framework Preset: **Other** (ไม่ต้องตั้ง Build command)
3. เปิด **Environment Variables** ใส่ 3 ค่า:
   | Name | Value |
   |---|---|
   | `SUPABASE_URL` | Project URL จากข้อ 1.4 |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role key จากข้อ 1.4 |
   | `ACCESS_CODE` | รหัสเข้าใช้ที่ตั้งเอง ยาว 8 ตัวขึ้นไป เช่น `Cfw-2569-ffm` |
4. กด **Deploy** รอ 1 นาที จะได้ลิงก์ เช่น `https://cfw-checkin.vercel.app`

### 4. เริ่มใช้งาน
- แท็บเล็ตหน้าทางเข้า: เปิด `https://<ลิงก์ของคุณ>/#kiosk` ใส่รหัสเข้าใช้ครั้งเดียว แล้วกด "Add to Home screen" / ตั้ง Screen pinning
- คอมพิวเตอร์หัวหน้า: เปิด `https://<ลิงก์ของคุณ>/#office`
- เดือนใหม่: Back-office > "ตั้งค่าตารางกะ" > เลือกเดือน > วางแถวจาก Excel > บันทึก

## ความปลอดภัย
- เว็บไม่มีข้อมูลใดเปิดสาธารณะ ทุกคำขอต้องมีรหัสเข้าใช้ ตาราง Supabase เปิด RLS และไม่มี policy ให้ anon จึงเข้าตรงไม่ได้
- ถ้ารหัสรั่ว ให้เปลี่ยน `ACCESS_CODE` ใน Vercel > Settings > Environment Variables แล้วกด Redeploy ทุกเครื่องจะต้องใส่รหัสใหม่
- เวอร์ชันนี้ใช้รหัสเดียวทั้งจุดลงเวลาและ Back-office ถ้าต้องการแยกสิทธิ์หัวหน้า/พนักงาน แจ้งได้ ทำเพิ่มได้

## ดูข้อมูลดิบ / Export
Supabase > **Table Editor > kv** แต่ละแถวคือ 1 วัน (`att/2026-12-14`) ข้อมูลเข้า-ออกอยู่ในคอลัมน์ `data.rows` หรือใช้ปุ่ม "คัดลอก CSV" ในหน้า Back-office
