# ระบบจองคิวนวด โรงพยาบาลเกตุม (แผนไทย / แผนจีน)

Frontend: Vue 3 + Vite · Backend: Node.js + Express · Database: MySQL 8 · Real-time: Socket.IO · API: REST

## โครงสร้าง
```
db/schema.sql        สร้างฐานข้อมูลและตารางทั้งหมด (30 ตาราง)
backend/             Express + Socket.IO + mysql2   (พอร์ต 3000)
frontend/            Vue 3 + Vite                    (พอร์ต 5173)
```

## ขั้นตอนติดตั้ง
1. **ฐานข้อมูล** — รัน `db/schema.sql` ใน MySQL Workbench แล้วสร้างผู้ใช้สำหรับแอป
   ```sql
   CREATE USER 'ketum_app'@'localhost' IDENTIFIED BY 'รหัสผ่านที่แข็งแรง';
   GRANT SELECT,INSERT,UPDATE,DELETE ON ketum_booking.* TO 'ketum_app'@'localhost';
   ```
   ตั้งค่า `my.ini` ให้มี `default-time-zone='+07:00'` และ `ngram_token_size=2` (ค้นบทความภาษาไทย) แล้วรีสตาร์ต MySQL
2. **Backend**
   ```bash
   cd backend
   copy .env.example .env      # (Mac/Linux: cp)  แล้วแก้ค่า DB_PASS และ JWT_SECRET
   npm install
   npm run seed                # สร้างบัญชีตัวอย่าง แพทย์ ตารางเวลา และบทความ
   npm run dev
   ```
   ตรวจที่ http://localhost:3000/api/health
3. **Frontend**
   ```bash
   cd frontend
   npm install
   npm run dev                 # เปิด http://localhost:5173
   ```

## บัญชีตัวอย่าง (หลังรัน seed)  รหัสผ่านเริ่มต้น `Ketum@1234` (เปลี่ยนที่ SEED_PASSWORD)
| บทบาท | อีเมล |
|---|---|
| ผู้ดูแลระบบ | admin@ketum.local |
| เจ้าหน้าที่ | staff@ketum.local |
| แพทย์แผนไทย / แผนจีน | doctor.thai1@ketum.local / doctor.cn1@ketum.local |
| ผู้ใช้บริการ | patient@ketum.local |

## หมายเหตุสำคัญ
- **OTP/Email**: ถ้าไม่ตั้งค่า SMTP ใน `.env` รหัส OTP และอีเมลจะถูกพิมพ์ใน console ของ backend
- **LINE**: ใส่ `LINE_CHANNEL_ACCESS_TOKEN` และให้ผู้ใช้กรอก LINE User ID ในหน้าบัญชี
- **PDF ภาษาไทย**: วางไฟล์ฟอนต์ไทย (เช่น THSarabunNew.ttf) ที่ `backend/fonts/THSarabunNew.ttf` ไม่เช่นนั้นภาษาไทยใน PDF จะไม่แสดง
- **เวลา**: ตั้งค่า timezone ของเครื่องเป็น Asia/Bangkok (และ MySQL เป็น +07:00)
- **ก่อนใช้งานจริง**: เปลี่ยนรหัสผ่านบัญชีตัวอย่าง, ตั้ง JWT_SECRET ใหม่, ใช้ HTTPS, ตั้งสำรองข้อมูล, ทบทวน PDPA
