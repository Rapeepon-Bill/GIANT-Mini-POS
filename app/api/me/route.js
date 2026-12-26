import { NextResponse } from 'next/server';
import { getUser } from '../../../lib/server/session';

export const dynamic = 'force-dynamic';

// ให้หน้าเว็บถามว่า "ตอนนี้ล็อกอินเป็นใคร สิทธิ์อะไร" (ไว้ซ่อนปุ่มที่ไม่มีสิทธิ์)
export async function GET(req) {
  try {
    const user = await getUser(req);
    if (!user) return NextResponse.json({ user: null }, { status: 401 });
    return NextResponse.json({ user: { id: user.id, username: user.username, role: user.role } });
  } catch (e) {
    return NextResponse.json({ user: null, message: e.message }, { status: 500 });
  }
}
