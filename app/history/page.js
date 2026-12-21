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

export default function HistoryPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [exporting, setExporting] = useState(false);

  // ช่วงวันที่เริ่มต้นสำหรับ Export = วันที่ 1 ของเดือนนี้ ถึง วันนี้
  useEffect(() => {
    const now = new Date();
    setFromDate(dateStr(new Date(now.getFullYear(), now.getMonth(), 1)));
    setToDate(dateStr(now));
  }, []);

  useEffect(() => {
    async function load() {
      // view pos_order_history: 1 แถวต่อ 1 รายการในบิล เรียงบิลล่าสุดก่อน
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
    load();
  }, []);

  const grandTotal = orders.reduce((sum, o) => sum + o.total, 0);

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

  return (
    <div>
      <h1>ประวัติการขาย</h1>

      {error && <div className="message error">{error}</div>}

      <div className="card">
        <span className="muted">ยอดขายรวมทั้งหมด ({orders.length} บิล)</span>
        <p style={{ fontSize: '1.6rem', fontWeight: 700 }}>
          {grandTotal.toLocaleString('th-TH')} บาท
        </p>
      </div>

      {/* Export เป็น Excel */}
      <div className="card">
        <div className="form-row" style={{ alignItems: 'flex-end' }}>
          <div>
            <label>Export ตั้งแต่วันที่</label>
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>
          <div>
            <label>ถึงวันที่</label>
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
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
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td>{formatDateTime(o.created_at)}</td>
                <td>{o.order_no}</td>
                <td>
                  {o.lines.map((l) => (
                    <div key={l.item_id}>
                      {l.item_name} ({l.size_label}) x{l.qty}
                    </div>
                  ))}
                </td>
                <td className="text-right">{o.total.toLocaleString('th-TH')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
