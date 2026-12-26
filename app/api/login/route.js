import { NextResponse } from 'next/server';
import { adminClient } from '../../../lib/server/admin';
import { signSession, cookieOptions, COOKIE_NAME, sameOrigin } from '../../../lib/server/session';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  if (!sameOrigin(req)) {
    return NextResponse.json({ ok: false, message: 'คำขอไม่ถูกต้อง' }, { status: 403 });
  }
  let body;
  try {
    body = await req.json();
  } catch (e) {
    return NextResponse.json({ ok: false, message: 'ข้อมูลไม่ถูกต้อง' }, { status: 400 });
  }
  const username = String(body?.username ?? '').trim().slice(0, 100);
  const password = String(body?.password ?? '').slice(0, 200);
  if (!username || !password) {
    return NextResponse.json({ ok: false, message: 'กรุณากรอกชื่อผู้ใช้และรหัสผ่าน' }, { status: 400 });
  }

  try {
    // ตรวจรหัสผ่านในฐานข้อมูล (แฮช bcrypt) พร้อมระบบล็อกเมื่อใส่ผิดหลายครั้ง
    const { data, error } = await adminClient().rpc('pos_login', { p_username: username, p_password: password });
    if (error) throw error;
    if (!data?.ok) {
      return NextResponse.json(
        { ok: false, message: data?.message || 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' },
        { status: data?.code === 'locked' ? 429 : 401 }
      );
    }
    const token = await signSession({ id: data.id, username: data.username, role: data.role });
    const res = NextResponse.json({ ok: true, user: { username: data.username, role: data.role } });
    res.cookies.set(COOKIE_NAME, token, cookieOptions());
    return res;
  } catch (e) {
    return NextResponse.json({ ok: false, message: 'เข้าสู่ระบบไม่สำเร็จ: ' + (e.message || e) }, { status: 500 });
  }
}
