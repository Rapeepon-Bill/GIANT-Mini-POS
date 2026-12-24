'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';

function formatDateTime(value) {
  if (!value) return '-';
  return new Date(value).toLocaleString('th-TH', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// ===== ส่วนสร้างไฟล์ Excel (ตรงกับรูปแบบชีทใน GIANT_Dashboard) =====
const pad = (n) => String(n).padStart(2, '0');
const dateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeStr = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const round6 = (v) => Math.round(Number(v) * 1e6) / 1e6;

// วันที่แบบเลขซีเรียลของ Excel (เป็นวันที่จริง ไม่ใช่ข้อความ) แสดงเป็น dd/mm/yyyy
function dateCell(d) {
  const serial = Math.floor(
    (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 86400000
  );
  return { t: 'n', v: serial, z: 'dd/mm/yyyy' };
}

// ชื่อวัตถุดิบใน POS -> ชื่อรายการในชีท สต็อก / รับเข้าสต็อก ของไฟล์ GIANT_Dashboard
const STOCK_NAME_MAP = {
  'แหลม': 'ลูกชิ้นปลาระเบิด (แหลม)',
  'กุ้ง': 'ลูกชิ้นกุ้งระเบิด (กุ้ง)',
  'คอก': 'ไส้กรอกคอกเทล (คอก)',
  'หมึก': 'ลูกชิ้นปลาหมึกระเบิด (หมึก)',
  'ปลานิ่ม': 'ลูกชิ้นปลาเยาวราช (ปลานิ่ม)',
  'รมควัน': 'ไส้กรอกรมควัน (รมควัน)',
  'ไก่ยอพริก': 'ไก่ยอพริก',
  'ไก่ยอแฮม': 'ไก่ยอแฮม',
  'ปลาเส้น': 'ปลาเส้น',
  'กุ้งเส้น': 'กุ้งเส้น',
  'จ๊อปู': 'ฮ่อยจ๊อปู',
  'ปลาแผ่นกรอบ': 'ปลาแผ่นกรอบ',
  'คางกุ้งกรอบ': 'คางกุ้งกรอบ',
  'ข้าวเกรียบ': 'ข้าวเกรียบ',
};
const excelStockName = (n) => STOCK_NAME_MAP[n] || n;

// ชีทที่มีหัวตารางอยู่แถว 5 และข้อมูลเริ่มแถว 6 (ตำแหน่งเดียวกับไฟล์ GIANT_Dashboard)
function noteSheet(XLSX, notes, headers, rows, widths) {
  const aoa = [];
  for (let i = 0; i < 4; i++) aoa.push([notes[i] || null]);
  aoa.push(headers);
  for (const r of rows) aoa.push(r);
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = widths.map((w) => ({ wch: w }));
  return ws;
}

// ชีทธรรมดา หัวตารางอยู่แถวแรก
function plainSheet(XLSX, headers, rows, widths) {
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  ws['!cols'] = widths.map((w) => ({ wch: w }));
  return ws;
}

function buildExportWorkbook(XLSX, { lines, moves, stock, fromDate, toDate }) {
  // --- ชีท POS_ยอดขาย: 1 แถวต่อ 1 รายการในบิล (คอลัมน์ A-F) ---
  const items = lines.filter((r) => r.item_id);
  const saleRows = items.map((r) => [
    dateCell(new Date(r.created_at)),
    r.order_no,
    r.size_label,
    r.item_name,
    Number(r.qty),
    Number(r.unit_price),
  ]);

  // --- ชีท รับเข้าสต็อก: เฉพาะรายการที่กด "+ รับเข้า" ในหน้าสต็อก ---
  // (ไม่รวมการตั้งสต็อกเริ่มต้น และการตัดสต็อกจากการขาย เพราะ Excel คำนวณเองอยู่แล้ว)
  const receipts = moves.filter(
    (m) => m.movement_type === 'ADJUST' && Number(m.qty_delta) > 0 && (m.note || '').startsWith('รับเข้า')
  );
  const receiptRows = receipts.map((m) => [
    dateCell(new Date(m.created_at)),
    excelStockName(m.item_name),
    round6(m.qty_delta),
    null, // ราคารวม (บาท) ให้กรอกเองใน Excel
    (m.note || '').replace(/^รับเข้า\s*-?\s*/, '') || null,
  ]);

  // --- ชีทตรวจสอบ: การตัดออก / ตั้งยอด / ตั้งสต็อกเริ่มต้น (Excel ไม่ได้นำไปคำนวณ) ---
  const adjustRows = moves
    .filter((m) => m.movement_type !== 'SALE_OUT' && !receipts.includes(m))
    .map((m) => {
      const d = new Date(m.created_at);
      return [dateCell(d), timeStr(d), excelStockName(m.item_name), round6(m.qty_delta), m.unit, m.note || ''];
    });

  // --- สต็อกใน POS ตอนนี้ (ไว้เทียบกับคอลัมน์ "คงเหลือ" ในชีท สต็อก ของ Excel) ---
  const stockRows = stock.map((s) => [excelStockName(s.name), s.unit, round6(s.stock_qty)]);

  // --- ตรวจยอด ---
  const orderTotals = new Map();
  for (const r of lines) {
    if (!r.item_id) continue; // บิลที่ยกเลิกแล้ว (ไม่มีรายการ) ไม่นับ
    if (!orderTotals.has(r.order_id)) orderTotals.set(r.order_id, Number(r.total_amount || 0));
  }
  const totalSales = [...orderTotals.values()].reduce((a, b) => a + b, 0);
  const checkRows = [
    ['ช่วงวันที่ Export', `${fromDate || 'ทั้งหมด'} ถึง ${toDate || 'ทั้งหมด'}`],
    ['จำนวนบิล', orderTotals.size],
    ['จำนวนแถวใน POS_ยอดขาย', saleRows.length],
    ['ยอดขายรวม (บาท)', totalSales],
    ['จำนวนแถวใน รับเข้าสต็อก', receiptRows.length],
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    noteSheet(
      XLSX,
      [
        'ข้อมูลสำหรับชีท POS_ยอดขาย ของไฟล์ GIANT_Dashboard',
        `วิธีใช้: ลากคลุมแถว 6 เป็นต้นไป คอลัมน์ A-F แล้วคัดลอก ไปวางที่เซลล์ A6 ของชีท POS_ยอดขาย (ถ้ามีข้อมูลเดิมอยู่แล้ว ให้วางต่อท้ายแถวสุดท้าย)`,
        'ระวัง: อย่า Export ช่วงวันที่ซ้ำกับที่เคยวางไปแล้ว ไม่งั้นยอดจะซ้ำ',
        null,
      ],
      ['วันที่', 'เลขบิล', 'ไซส์', 'เมนู', 'จำนวน', 'ราคา/ถ้วย'],
      saleRows,
      [12, 22, 10, 26, 10, 12]
    ),
    'POS_ยอดขาย'
  );
  XLSX.utils.book_append_sheet(
    wb,
    noteSheet(
      XLSX,
      [
        'ข้อมูลสำหรับชีท รับเข้าสต็อก ของไฟล์ GIANT_Dashboard',
        'วิธีใช้: คัดลอกแถว 6 เป็นต้นไป คอลัมน์ A-E ไปวางที่ชีท รับเข้าสต็อก (ต่อท้ายแถวสุดท้าย) แล้วกรอก "ราคารวม (บาท)" เองให้ตรงกับใบเสร็จ',
        'ระบบ POS ยังไม่เก็บราคาซื้อ จึงเว้นคอลัมน์ราคารวมไว้ให้กรอก',
        null,
      ],
      ['วันที่', 'รายการ', 'จำนวน', 'ราคารวม (บาท)', 'ผู้ขาย / หมายเหตุ'],
      receiptRows,
      [12, 32, 12, 16, 36]
    ),
    'รับเข้าสต็อก'
  );
  XLSX.utils.book_append_sheet(
    wb,
    plainSheet(
      XLSX,
      ['วันที่', 'เวลา', 'รายการ', 'เปลี่ยนแปลง', 'หน่วย', 'หมายเหตุ'],
      adjustRows,
      [12, 8, 32, 14, 8, 44]
    ),
    'ปรับสต็อก_ตรวจสอบ'
  );
  XLSX.utils.book_append_sheet(
    wb,
    plainSheet(XLSX, ['รายการ', 'หน่วย', 'คงเหลือใน POS ตอนนี้'], stockRows, [32, 8, 20]),
    'สต็อก POS ตอนนี้'
  );
  XLSX.utils.book_append_sheet(wb, plainSheet(XLSX, ['รายการ', 'ค่า'], checkRows, [34, 30]), 'ตรวจยอด');
  return wb;
}
// ===== จบส่วนสร้างไฟล์ Excel =====

// ดึงข้อมูลจาก view ทีละ 1,000 แถวจนครบ (Supabase จำกัดครั้งละ 1,000)
async function fetchAll(table, orderCols, fromIso, toIso) {
  const rows = [];
  const size = 1000;
  for (let start = 0; ; start += size) {
    let q = supabase.from(table).select('*');
    if (fromIso) q = q.gte('created_at', fromIso);
    if (toIso) q = q.lte('created_at', toIso);
    for (const col of orderCols) q = q.order(col, { ascending: true });
    const { data, error } = await q.range(start, start + size - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < size) break;
  }
  return rows;
}

// ---- ป๊อปอัปแก้ไขบิล ----
const SIZE_ORDER = ['S', 'M', 'L', 'XL', 'SS', 'ซอง', 'แยกชิ้น'];
const fmt = (n) => Number(n).toLocaleString('th-TH');

const tap = {
  touchAction: 'manipulation',
  userSelect: 'none',
  WebkitUserSelect: 'none',
  fontFamily: 'inherit',
};

const overlay = {
  position: 'fixed',
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  background: 'rgba(0, 0, 0, 0.5)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 12,
  zIndex: 1000,
};

const modalBox = {
  background: '#fff',
  borderRadius: 16,
  padding: 18,
  width: '100%',
  maxWidth: 560,
  maxHeight: '94vh',
  overflowY: 'auto',
  boxShadow: '0 10px 30px rgba(0, 0, 0, 0.3)',
};

const lineRow = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  padding: '8px 0',
  borderBottom: '1px solid #eee',
};

const smallBtn = {
  ...tap,
  minWidth: 44,
  minHeight: 44,
  fontSize: '1.3rem',
  background: '#e5e7eb',
  color: '#222',
  border: 'none',
  borderRadius: 8,
  padding: 0,
};
// ---- เลือกวันที่แบบ วัน / เดือน / ปี (แสดงเรียงนี้เสมอ ไม่ขึ้นกับภาษาของเครื่อง) ----
const MONTHS_TH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const selectStyle = { flex: 1, minWidth: 0, minHeight: 44, fontFamily: 'inherit' };
const daysInMonth = (y, m) => new Date(y, m, 0).getDate();

// value / onChange ใช้รูปแบบ YYYY-MM-DD (ค.ศ.) เหมือนเดิม จึงไม่กระทบส่วน Export
function DateSelect({ value, onChange }) {
  const [y, m, d] = value ? value.slice(0, 10).split('-').map(Number) : [];
  const thisYear = new Date().getFullYear();
  const years = [];
  for (let yy = thisYear - 3; yy <= thisYear + 1; yy++) years.push(yy);
  if (y && !years.includes(y)) years.push(y);
  years.sort((a, b) => a - b);
  const dayCount = y && m ? daysInMonth(y, m) : 31;

  function change(next) {
    const today = new Date();
    const ny = next.y ?? y ?? today.getFullYear();
    const nm = next.m ?? m ?? today.getMonth() + 1;
    const nd = Math.min(next.d ?? d ?? today.getDate(), daysInMonth(ny, nm)); // วันที่เกินเดือนนั้นให้ปรับลง
    onChange(`${ny}-${pad(nm)}-${pad(nd)}`);
  }

  return (
    <div style={{ display: 'flex', gap: 6 }}>
      <select value={d || ''} onChange={(e) => change({ d: Number(e.target.value) })} style={selectStyle}>
        <option value="" disabled>
          วัน
        </option>
        {Array.from({ length: dayCount }, (_, i) => i + 1).map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
      <select value={m || ''} onChange={(e) => change({ m: Number(e.target.value) })} style={{ ...selectStyle, flex: 1.3 }}>
        <option value="" disabled>
          เดือน
        </option>
        {MONTHS_TH.map((name, i) => (
          <option key={name} value={i + 1}>
            {name}
          </option>
        ))}
      </select>
      <select value={y || ''} onChange={(e) => change({ y: Number(e.target.value) })} style={{ ...selectStyle, flex: 1.2 }}>
        <option value="" disabled>
          ปี
        </option>
        {years.map((yy) => (
          <option key={yy} value={yy}>
            {yy}
          </option>
        ))}
      </select>
    </div>
  );
}

// วันที่ + เวลา (24 ชั่วโมง) value / onChange รูปแบบ YYYY-MM-DDTHH:mm
function DateTimeSelect({ value, onChange }) {
  const [datePart, timePart] = (value || '').split('T');
  const [hh, mm] = (timePart || '').split(':');
  return (
    <div>
      <DateSelect value={datePart} onChange={(dv) => onChange(`${dv}T${timePart || '00:00'}`)} />
      <div style={{ display: 'flex', gap: 6, marginTop: 6, alignItems: 'center' }}>
        <select
          value={hh || ''}
          onChange={(e) => onChange(`${datePart}T${e.target.value}:${mm || '00'}`)}
          style={selectStyle}
        >
          {Array.from({ length: 24 }, (_, i) => pad(i)).map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>
        <span>:</span>
        <select
          value={mm || ''}
          onChange={(e) => onChange(`${datePart}T${hh || '00'}:${e.target.value}`)}
          style={selectStyle}
        >
          {Array.from({ length: 60 }, (_, i) => pad(i)).map((mi) => (
            <option key={mi} value={mi}>
              {mi}
            </option>
          ))}
        </select>
        <span className="muted">น.</span>
      </div>
    </div>
  );
}
export default function HistoryPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [exporting, setExporting] = useState(false);

  // ---- แก้ไขบิล ----
  const [editing, setEditing] = useState(null); // บิลที่กำลังแก้ไข
  const [editLines, setEditLines] = useState([]); // [{ menu_item_id, name, size, unit_price, qty }]
  const [editDate, setEditDate] = useState(''); // YYYY-MM-DDTHH:mm
  const [editDateOrig, setEditDateOrig] = useState('');
  const [menuList, setMenuList] = useState([]);
  const [addId, setAddId] = useState('');
  const [editError, setEditError] = useState(null);
  const [editSaving, setEditSaving] = useState(false);

  // ช่วงวันที่เริ่มต้นสำหรับ Export = วันที่ 1 ของเดือนนี้ ถึง วันนี้
  useEffect(() => {
    const now = new Date();
    setFromDate(dateStr(new Date(now.getFullYear(), now.getMonth(), 1)));
    setToDate(dateStr(now));
  }, []);

  // view pos_order_history: 1 แถวต่อ 1 รายการในบิล เรียงบิลล่าสุดก่อน
  async function loadOrders() {
    const { data, error } = await supabase
      .from('pos_order_history')
      .select('*')
      .order('created_at', { ascending: false })
      .order('item_id', { ascending: true });
    if (error) {
      setError('โหลดประวัติการขายไม่สำเร็จ: ' + error.message);
      setLoading(false);
      return;
    }
    const map = new Map();
    for (const r of data || []) {
      if (!map.has(r.order_id)) {
        map.set(r.order_id, {
          id: r.order_id,
          order_no: r.order_no,
          total: Number(r.total_amount || 0),
          created_at: r.created_at,
          lines: [],
        });
      }
      if (r.item_id) map.get(r.order_id).lines.push(r);
    }
    setOrders([...map.values()]);
    setLoading(false);
  }

  useEffect(() => {
    loadOrders();
  }, []);

  // ล็อกการเลื่อนหน้าจอด้านหลัง ขณะที่ป๊อปอัปเปิดอยู่
  useEffect(() => {
    if (!editing) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [editing]);

  // ยอดขายรวม นับเฉพาะบิลที่ยังมีรายการ
  const activeOrders = orders.filter((o) => o.lines.length > 0);
  const grandTotal = activeOrders.reduce((sum, o) => sum + o.total, 0);

  // ---- เปิด/ปิดป๊อปอัปแก้ไขบิล ----
  async function openEdit(o) {
    setError(null);
    if (o.lines.some((l) => l.menu_item_id == null)) {
      setError('ต้องรัน SQL อัปเดต view pos_order_history ใน Supabase ก่อน (ตามขั้นตอนแก้ไขบิล) จึงจะแก้ไขบิลได้');
      return;
    }
    setNotice(null);
    setEditing(o);
    setEditLines(
      o.lines.map((l) => ({
        menu_item_id: l.menu_item_id,
        name: l.item_name,
        size: l.size_label,
        unit_price: Number(l.unit_price),
        qty: String(l.qty),
      }))
    );
    const d = new Date(o.created_at);
    const v = `${dateStr(d)}T${timeStr(d)}`;
    setEditDate(v);
    setEditDateOrig(v);
    setAddId('');
    setEditError(null);

    // โหลดรายการเมนูไว้ให้เลือกเพิ่ม (โหลดครั้งแรกครั้งเดียว)
    if (menuList.length === 0) {
      const { data } = await supabase
        .from('pos_menu')
        .select('id, sku_code, name, size_label, sale_category, price')
        .eq('is_active', true);
      setMenuList(
        (data || []).sort((a, b) => (a.sku_code || '').localeCompare(b.sku_code || '', undefined, { numeric: true }))
      );
    }
  }

  function closeEdit() {
    if (editSaving) return;
    setEditing(null);
  }

  // ---- แก้ไขรายการในบิล ----
  const qtyOf = (l) => parseInt(l.qty || '0', 10) || 0;

  function setLineQty(i, value) {
    const digits = value.replace(/\D/g, '').slice(0, 3);
    setEditLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, qty: digits } : l)));
  }
  function stepLine(i, delta) {
    setEditLines((prev) =>
      prev.map((l, idx) => (idx === i ? { ...l, qty: String(Math.max(0, qtyOf(l) + delta)) } : l))
    );
  }
  function removeLine(i) {
    setEditLines((prev) => prev.filter((_, idx) => idx !== i));
  }
  function addLine() {
    const m = menuList.find((x) => String(x.id) === addId);
    if (!m) return;
    // ถ้าเมนูนี้เคยอยู่ในบิลเดิม ระบบจะคงราคาเดิมของบิลไว้ จึงแสดงราคาเดิม
    const orig = editing.lines.find((l) => l.menu_item_id === m.id);
    setEditLines((prev) => {
      const at = prev.findIndex((l) => l.menu_item_id === m.id);
      if (at >= 0) {
        return prev.map((l, idx) => (idx === at ? { ...l, qty: String(qtyOf(l) + 1) } : l));
      }
      return [
        ...prev,
        {
          menu_item_id: m.id,
          name: m.name,
          size: m.size_label,
          unit_price: orig ? Number(orig.unit_price) : Number(m.price),
          qty: '1',
        },
      ];
    });
    setAddId('');
  }

  const editTotal = editLines.reduce((sum, l) => sum + l.unit_price * qtyOf(l), 0);

  // บันทึก: เรียกฟังก์ชัน edit_pos_order ในฐานข้อมูล
  // ฟังก์ชันนี้ปรับสต็อกตามผลต่างให้เอง ถ้าสต็อกไม่พอสำหรับการแก้ไขจะ error และไม่เปลี่ยนอะไรเลย
  async function saveEdit(cancelBill = false) {
    const items = cancelBill
      ? []
      : editLines.map((l) => ({ menu_item_id: l.menu_item_id, qty: qtyOf(l) })).filter((i) => i.qty > 0);
    const voiding = items.length === 0;
    if (voiding) {
      const text = cancelBill
        ? `ยกเลิกบิล ${editing.order_no} และคืนสต็อกทั้งหมด ใช่หรือไม่?`
        : 'บิลนี้ไม่มีรายการเหลือแล้ว จะถือว่ายกเลิกบิลและคืนสต็อกทั้งหมด ใช่หรือไม่?';
      if (!window.confirm(text)) return;
    }
    setEditSaving(true);
    setEditError(null);
    const createdIso = editDate && editDate !== editDateOrig ? new Date(editDate).toISOString() : null;
    const { error } = await supabase.rpc('edit_pos_order', {
      p_order_id: editing.id,
      p_items: items,
      p_created_at: createdIso,
    });
    setEditSaving(false);
    if (error) {
      setEditError('แก้ไขไม่สำเร็จ: ' + error.message);
      return;
    }
    setNotice(`${voiding ? 'ยกเลิก' : 'แก้ไข'}บิล ${editing.order_no} เรียบร้อย`);
    setEditing(null);
    await loadOrders();
  }

  // Export เป็นไฟล์ Excel สำหรับวางลงไฟล์ GIANT_Dashboard (บัญชี ต้นทุน สต็อก)
  async function handleExport() {
    setExporting(true);
    setError(null);
    try {
      const mod = await import('xlsx');
      const XLSX = mod.default || mod;

      const fromIso = fromDate ? new Date(`${fromDate}T00:00:00`).toISOString() : null;
      const toIso = toDate ? new Date(`${toDate}T23:59:59.999`).toISOString() : null;

      const [lines, moves, stockRes] = await Promise.all([
        fetchAll('pos_order_history', ['created_at', 'item_id'], fromIso, toIso),
        fetchAll('pos_stock_log', ['created_at', 'id'], fromIso, toIso),
        supabase.from('pos_stock').select('*').order('id', { ascending: true }),
      ]);
      if (stockRes.error) throw stockRes.error;

      const wb = buildExportWorkbook(XLSX, {
        lines,
        moves,
        stock: stockRes.data || [],
        fromDate,
        toDate,
      });
      XLSX.writeFile(wb, `GIANT_POS_export_${fromDate || 'all'}_${toDate || 'all'}.xlsx`);
    } catch (e) {
      setError('Export ไม่สำเร็จ: ' + (e.message || e));
    }
    setExporting(false);
  }

  // กลุ่มเมนูตาม Size สำหรับ dropdown เพิ่มรายการ
  const menuSizes = [...new Set(menuList.map((m) => m.size_label))].sort((a, b) => {
    const ia = SIZE_ORDER.indexOf(a);
    const ib = SIZE_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  return (
    <div>
      <h1>ประวัติการขาย</h1>

      {error && <div className="message error">{error}</div>}
      {notice && <div className="message success">{notice}</div>}

      <div className="card">
        <span className="muted">ยอดขายรวมทั้งหมด ({activeOrders.length} บิล)</span>
        <p style={{ fontSize: '1.6rem', fontWeight: 700 }}>
          {grandTotal.toLocaleString('th-TH')} บาท
        </p>
      </div>

      {/* Export เป็น Excel */}
      <div className="card">
        <div className="form-row" style={{ alignItems: 'flex-end' }}>
                    <div style={{ minWidth: 260 }}>
            <label>Export ตั้งแต่วันที่ (วัน / เดือน / ปี)</label>
            <DateSelect value={fromDate} onChange={setFromDate} />
          </div>
          <div style={{ minWidth: 260 }}>
            <label>ถึงวันที่</label>
            <DateSelect value={toDate} onChange={setToDate} />
          </div>
          <div>
            <button onClick={handleExport} disabled={exporting}>
              {exporting ? 'กำลังสร้างไฟล์...' : 'Export Excel'}
            </button>
          </div>
        </div>
        <p className="muted" style={{ fontSize: '0.9rem' }}>
          ไฟล์มีชีท POS_ยอดขาย และ รับเข้าสต็อก ที่จัดคอลัมน์ตรงกับไฟล์ GIANT_Dashboard
          (คัดลอกแถว 6 เป็นต้นไปไปวางที่แถว 6 ได้เลย) กับชีทตรวจสอบอีก 3 ชีท
        </p>
      </div>

      {loading ? (
        <p className="muted">กำลังโหลด...</p>
      ) : orders.length === 0 ? (
        <p className="muted">ยังไม่มีรายการขาย</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>วันเวลาที่ขาย</th>
              <th>เลขที่บิล</th>
              <th>รายการ</th>
              <th className="text-right">ยอดรวม (บาท)</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id} style={o.lines.length === 0 ? { opacity: 0.55 } : undefined}>
                <td>{formatDateTime(o.created_at)}</td>
                <td>{o.order_no}</td>
                <td>
                  {o.lines.length === 0 ? (
                    <span className="muted">(ยกเลิกแล้ว)</span>
                  ) : (
                    o.lines.map((l) => (
                      <div key={l.item_id}>
                        {l.item_name} ({l.size_label}) x{l.qty}
                      </div>
                    ))
                  )}
                </td>
                <td className="text-right">{o.total.toLocaleString('th-TH')}</td>
                <td>
                  <button
                    type="button"
                    onClick={() => openEdit(o)}
                    style={{ ...tap, minHeight: 44, padding: '0 16px' }}
                  >
                    แก้ไข
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/* ป๊อปอัปแก้ไขบิล */}
      {editing && (
        <div style={overlay} role="dialog" aria-modal="true">
          <div style={modalBox}>
            <h2 style={{ fontSize: '1.3rem' }}>แก้ไขบิล</h2>
            <p className="muted" style={{ marginBottom: 10 }}>
              {editing.order_no}
            </p>

                      <label>วันและเวลาที่ขาย</label>
            <div style={{ marginBottom: 12 }}>
              <DateTimeSelect value={editDate} onChange={setEditDate} />
            </div>

            <label>รายการในบิล</label>
            {editLines.length === 0 ? (
              <p className="muted" style={{ marginBottom: 8 }}>
                ไม่มีรายการ (ถ้ากดบันทึกจะถือว่ายกเลิกบิล)
              </p>
            ) : (
              editLines.map((l, i) => (
                <div key={l.menu_item_id} style={lineRow}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>
                      {l.name} ({l.size})
                    </div>
                    <div className="muted" style={{ fontSize: '0.85rem' }}>
                      {fmt(l.unit_price)} บาท/ถ้วย
                    </div>
                  </div>
                  <button type="button" style={smallBtn} onClick={() => stepLine(i, -1)}>
                    −
                  </button>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={l.qty}
                    onChange={(e) => setLineQty(i, e.target.value)}
                    style={{ width: 64, textAlign: 'center', fontSize: '1.2rem', minHeight: 44 }}
                  />
                  <button type="button" style={smallBtn} onClick={() => stepLine(i, 1)}>
                    +
                  </button>
                  <button
                    type="button"
                    className="btn-danger"
                    style={{ ...tap, minHeight: 44, padding: '0 12px' }}
                    onClick={() => removeLine(i)}
                  >
                    ลบ
                  </button>
                </div>
              ))
            )}

            <label style={{ marginTop: 12 }}>เพิ่มรายการ</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <select
                value={addId}
                onChange={(e) => setAddId(e.target.value)}
                style={{ flex: 1, minHeight: 44, fontFamily: 'inherit' }}
              >
                <option value="">-- เลือกเมนู --</option>
                {menuSizes.map((size) => (
                  <optgroup key={size} label={`Size ${size}`}>
                    {menuList
                      .filter((m) => m.size_label === size)
                      .map((m) => (
                        <option key={m.id} value={String(m.id)}>
                          {m.name} - {fmt(m.price)} บาท
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
              <button type="button" onClick={addLine} disabled={!addId} style={{ ...tap, minHeight: 44 }}>
                เพิ่ม
              </button>
            </div>

            <p style={{ fontSize: '1.3rem', margin: '14px 0 4px' }}>
              ยอดรวมใหม่: <strong>{fmt(editTotal)}</strong> บาท
            </p>
            <p className="muted" style={{ fontSize: '0.85rem', marginBottom: 8 }}>
              ยอดเดิม {fmt(editing.total)} บาท · สต็อกจะถูกปรับตามส่วนต่างให้อัตโนมัติ
            </p>

            {editError && (
              <div className="message error" style={{ marginBottom: 8 }}>
                {editError}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-danger"
                onClick={() => saveEdit(true)}
                disabled={editSaving}
                style={{ ...tap, minHeight: 52 }}
              >
                ยกเลิกทั้งบิล
              </button>
              <button
                type="button"
                onClick={closeEdit}
                disabled={editSaving}
                style={{ ...tap, minHeight: 52, background: '#6b7280', flex: 1 }}
              >
                ปิด
              </button>
              <button
                type="button"
                onClick={() => saveEdit(false)}
                disabled={editSaving}
                style={{ ...tap, minHeight: 52, flex: 2, fontSize: '1.1rem' }}
              >
                {editSaving ? 'กำลังบันทึก...' : 'บันทึกการแก้ไข'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
