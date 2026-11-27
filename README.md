# Brick Breaker — Neon Arcade

เกม Brick Breaker แบบเล่นบนเว็บ 5 ด่าน สร้างด้วย React + Phaser, API ด้วย Elysia และเก็บคะแนนใน SQLite ผ่าน Bun

ระหว่างเล่นมีไอเทมดรอป: ขยายแท่น ชะลอลูกบอล หรือคูณคะแนน x2 ชั่วคราว 8 วินาที หรือเพิ่มชีวิต (สูงสุด 5 ดวง)

เสียงเอฟเฟกต์สร้างด้วย Web Audio โดยไม่ใช้ไฟล์เสียงภายนอก และปิดเสียงได้จากปุ่มบนหน้าเกม พร้อม particle effects ตอนบล็อกแตกและเก็บไอเทม

หน้าเกมรองรับภาษาไทยและภาษาอังกฤษ เลือกภาษาได้จากปุ่มมุมขวาบน และระบบจะจำภาษาที่เลือกไว้ใน browser

## คะแนนที่ตรวจสอบจากเซิร์ฟเวอร์

ก่อนเริ่มเกม UI จะสร้าง session ผ่าน `POST /api/game-sessions` แล้วบันทึก input เป็น replay แบบ deterministic 60 Hz เมื่อจบเกม `POST /api/scores` จะส่ง `sessionId`, `name` และ `replay` โดยไม่ส่งคะแนนที่ client อ้าง เซิร์ฟเวอร์จำลองเกมซ้ำและบันทึกเฉพาะคะแนนที่คำนวณได้จาก replay ที่จบเกมแล้ว

แต่ละ session ใช้ส่งคะแนนได้ครั้งเดียวและหมดอายุใน 2 ชั่วโมง ระบบลบ session ที่หมดอายุเมื่อเริ่ม server และทำซ้ำทุกชั่วโมง โดยไม่ลบคะแนนเดิม มี rate limit ต่อ process: สร้าง session ได้ 30 ครั้ง/นาที และส่งคะแนนได้ 10 ครั้ง/นาที; anomaly ของ replay จะถูกบันทึกใน server log แต่ไม่ปฏิเสธคะแนนโดยอัตโนมัติ

โดยปกติ rate limit ใช้ IP จาก socket และไม่เชื่อ `X-Real-IP` ที่ client ส่งเอง หากอยู่หลัง reverse proxy ให้ตั้ง `TRUSTED_PROXY_IPS` เป็น IP ของ proxy แบบ comma-separated และตั้ง proxy ให้เขียนทับ (ไม่ append) header `X-Real-IP` ด้วย IP ผู้ใช้จริง ห้ามตั้ง proxy ที่ไม่เชื่อถือเป็น trusted proxy ส่วนการ deploy หลาย server process ต้องใช้ shared rate-limit store เพื่อให้โควตาครอบคลุมทุก instance

## เริ่มเล่น

ต้องติดตั้ง [Bun](https://bun.sh/) ก่อน จากนั้นรัน:

```sh
bun install
bun run dev
```

เปิดเว็บที่ `http://localhost:5173` เกมจะบันทึกฐานข้อมูลไว้ที่ `brick-breaker.sqlite` ในโฟลเดอร์โปรเจกต์

```sh
bun run build
bun test
bun run test:e2e
```

`bun run test:e2e` จะเปิด Chromium, Elysia และ Vite ในโหมดทดสอบ พร้อมใช้ฐานข้อมูลชั่วคราวที่แยกจากคะแนนจริง

