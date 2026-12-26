import { createClient } from '@supabase/supabase-js';

// ตัวเชื่อมฐานข้อมูลฝั่งเซิร์ฟเวอร์ ใช้คีย์ลับ (service role) ที่ไม่เคยส่งไปที่เบราว์เซอร์
// ตั้งค่า SUPABASE_SERVICE_ROLE_KEY ใน Vercel (ห้ามขึ้นต้นด้วย NEXT_PUBLIC_ และห้ามใส่ในโค้ด)
let client = null;

export function adminClient() {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('ยังไม่ได้ตั้งค่า SUPABASE_SERVICE_ROLE_KEY ใน Vercel (Settings → Environment Variables)');
  }
  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    // สำคัญ: Next.js เก็บผลลัพธ์ fetch (แคช) ไว้เป็นค่าเริ่มต้น ถ้าไม่ปิด จะได้ข้อมูลเก่า
    // (เช่น ผู้ใช้ที่ถูกปิดบัญชีแล้วยังเข้าได้ / สต็อกไม่อัปเดต) จึงสั่งไม่แคชทุกคำขอ
    global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
  });
  return client;
}
