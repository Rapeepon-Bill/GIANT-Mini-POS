import { NextResponse } from 'next/server';
import { adminClient } from '../../../lib/server/admin';
import { getUser, sameOrigin } from '../../../lib/server/session';

export const dynamic = 'force-dynamic';

// ===== สิทธิ์การใช้ข้อมูล (บังคับที่เซิร์ฟเวอร์ ไม่ว่าหน้าเว็บจะซ่อนปุ่มหรือไม่) =====
// อ่านได้ทั้ง Admin และ User
const READ_TABLES = new Set(['pos_menu', 'pos_order_history', 'pos_stock', 'pos_stock_log']);
// แก้ไขตารางได้เฉพาะ Admin
const WRITE_TABLES = new Set(['menu_items']);
// ฟังก์ชันที่เรียกได้ และ Role ที่ใช้ได้
const RPC_ROLES = {
  checkout_pos_order: ['admin', 'user'], // ขายของ
  adjust_stock: ['admin'], // ปรับสต็อก
  edit_pos_order: ['admin'], // แก้ไข/ยกเลิกบิล
};
const READ_METHODS = new Set(['select', 'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'is', 'order', 'range', 'limit']);
const WRITE_METHODS = new Set(['insert', 'update']);

const fail = (status, message) => NextResponse.json({ data: null, error: { message } }, { status });
const toError = (e) => (e ? { message: e.message, code: e.code, details: e.details, hint: e.hint } : null);

export async function POST(req) {
  if (!sameOrigin(req)) return fail(403, 'คำขอไม่ถูกต้อง');

  let user;
  try {
    user = await getUser(req);
  } catch (e) {
    return fail(500, e.message);
  }
  if (!user) return fail(401, 'หมดเวลาเข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่');

  let body;
  try {
    body = await req.json();
  } catch (e) {
    return fail(400, 'ข้อมูลไม่ถูกต้อง');
  }

  try {
    const admin = adminClient();

    // --- เรียกฟังก์ชัน (ขาย / ปรับสต็อก / แก้ไขบิล) ---
    if (typeof body.rpc === 'string') {
      const roles = RPC_ROLES[body.rpc];
      if (!roles) return fail(403, 'ไม่อนุญาตให้เรียกคำสั่งนี้');
      if (!roles.includes(user.role)) return fail(403, 'บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้');
      let name = body.rpc;
      let args = body.args && typeof body.args === 'object' ? body.args : {};
      if (name === 'checkout_pos_order') {
        // ขายของ: ติดชื่อผู้ขายจากบัญชีที่ล็อกอินอยู่ (เซิร์ฟเวอร์กำหนดเอง ไม่เชื่อค่าจากหน้าเว็บ)
        if (typeof args.p_order_no !== 'string' || args.p_order_no.length > 60 || !Array.isArray(args.p_items)) {
          return fail(400, 'ข้อมูลการขายไม่ถูกต้อง');
        }
        name = 'pos_checkout_by';
        args = { p_order_no: args.p_order_no, p_items: args.p_items, p_user_id: user.id, p_username: user.username };
      }
      const { data, error } = await admin.rpc(name, args);
      return NextResponse.json({ data, error: toError(error) });
    }

    // --- อ่าน/แก้ไขตาราง ---
    const { table, ops } = body;
    if (typeof table !== 'string' || !Array.isArray(ops) || ops.length > 20) return fail(400, 'คำขอไม่ถูกต้อง');

    const isWrite = ops.some((o) => WRITE_METHODS.has(o?.m));
    if (isWrite) {
      if (user.role !== 'admin') return fail(403, 'บัญชีนี้ไม่มีสิทธิ์แก้ไขข้อมูล');
      if (!WRITE_TABLES.has(table)) return fail(403, 'ไม่อนุญาตให้แก้ไขตารางนี้');
    } else if (!READ_TABLES.has(table)) {
      return fail(403, 'ไม่อนุญาตให้อ่านข้อมูลนี้');
    }
    for (const o of ops) {
      const allowed = o && typeof o.m === 'string' && Array.isArray(o.a) &&
        (READ_METHODS.has(o.m) || (isWrite && WRITE_METHODS.has(o.m)));
      if (!allowed) return fail(400, 'คำสั่งไม่ถูกต้อง');
    }

    let q = admin.from(table);
    for (const o of ops) q = q[o.m](...o.a);
    const { data, error } = await q;
    return NextResponse.json({ data, error: toError(error) });
  } catch (e) {
    return fail(500, 'เกิดข้อผิดพลาดที่เซิร์ฟเวอร์: ' + (e.message || e));
  }
}
