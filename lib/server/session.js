import { SignJWT, jwtVerify } from 'jose';
import { adminClient } from './admin';

export const COOKIE_NAME = 'pos_session';
export const SESSION_HOURS = 12;

function secretKey() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) {
    throw new Error('ยังไม่ได้ตั้งค่า SESSION_SECRET (ต้องยาวอย่างน้อย 32 ตัวอักษร) ใน Vercel');
  }
  return new TextEncoder().encode(s);
}

// สร้าง session (JWT ลงลายเซ็นด้วยรหัสลับของเซิร์ฟเวอร์ เก็บใน cookie แบบ HttpOnly)
export async function signSession(user) {
  return new SignJWT({ u: user.username, r: user.role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(user.id))
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(secretKey());
}

export function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_HOURS * 3600,
  };
}

function readCookie(req, name) {
  const header = req.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

// อ่าน session จาก cookie แล้วเช็กกับฐานข้อมูลอีกครั้ง
// (ผู้ใช้ที่ถูกปิดใช้งานหรือถูกเปลี่ยน Role จะมีผลทันที ไม่ต้องรอ session หมดอายุ)
export async function getUser(req) {
  const token = readCookie(req, COOKIE_NAME);
  if (!token) return null;
  let payload;
  try {
    ({ payload } = await jwtVerify(token, secretKey(), { algorithms: ['HS256'] }));
  } catch (e) {
    if (String(e && e.message).includes('SESSION_SECRET')) throw e;
    return null;
  }
  const id = Number(payload.sub);
  if (!id) return null;
  const { data, error } = await adminClient()
    .from('pos_users')
    .select('id, username, role, is_active')
    .eq('id', id)
    .maybeSingle();
  if (error || !data || !data.is_active) return null;
  return { id: data.id, username: data.username, role: data.role };
}

// กันการยิงคำขอข้ามเว็บ: ถ้ามี Origin ต้องเป็นโดเมนเดียวกับเว็บเรา
export function sameOrigin(req) {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.get('host');
  } catch (e) {
    return false;
  }
}

// สำหรับ API ที่ใช้ได้เฉพาะ Admin: คืน { user } หรือ { error: { status, message } }
export async function requireAdmin(req) {
  if (!sameOrigin(req)) return { error: { status: 403, message: 'คำขอไม่ถูกต้อง' } };
  let user;
  try {
    user = await getUser(req);
  } catch (e) {
    return { error: { status: 500, message: e.message } };
  }
  if (!user) return { error: { status: 401, message: 'หมดเวลาเข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่' } };
  if (user.role !== 'admin') return { error: { status: 403, message: 'เฉพาะ Admin เท่านั้น' } };
  return { user };
}
