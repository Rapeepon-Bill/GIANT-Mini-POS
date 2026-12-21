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

const pad = (n) => String(n).padStart(2, '0');
const dateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeStr = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const round6 = (v) => Math.round(Number(v) * 1e6) / 1e6;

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

// สร้างชีตจากหัวคอลัมน์ + แถวข้อมูล พร้อมกำหนดความกว้างคอลัมน์
function sheetFrom(XLSX, headers, rows, widths) {
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows.map((r) => headers.map((h) => r[h]))]);
  ws['!cols'] = widths.map((w) => ({ wch: w }));
  return ws;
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

  // Export เป็นไฟล์ Excel หลายชีต สำหรับนำไปลงบัญชีและต้นทุน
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

      // ชีต 1: รายการขาย (1 แถวต่อ 1 รายการในบิล)
      const items = lines.filter((r) => r.item_id);
      const saleRows = items.map((r) => {
        const d = new Date(r.created_at);
        const price = Number(r.unit_price);
        return {
          'วันที่': dateStr(d),
          'เวลา': timeStr(d),
          'เลขที่บิล': r.order_no,
          'สินค้า': r.item_name,
          'Size': r.size_label,
          'จำนวน': r.qty,
          'ราคาต่อหน่วย': price,
          'รวม': price * r.qty,
        };
      });

      // ชีต 2: สรุปรายวัน (นับยอดบิลละครั้ง)
      const orderMap = new Map();
      for (const r of lines) {
        if (!orderMap.has(r.order_id)) {
          orderMap.set(r.order_id, { date: dateStr(new Date(r.created_at)), total: Number(r.total_amount || 0) });
        }
      }
      const daily = new Map();
      for (const o of orderMap.values()) {
        const cur = daily.get(o.date) || { bills: 0, total: 0 };
        cur.bills += 1;
        cur.total += o.total;
        daily.set(o.date, cur);
      }
      const dailyRows = [...daily.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([date, v]) => ({ 'วันที่': date, 'จำนวนบิล': v.bills, 'ยอดขายรวม': v.total }));

      // ชีต 3: สรุปตามเมนู
      const menuMap = new Map();
      for (const r of items) {
        const key = `${r.item_name}|${r.size_label}`;
        const cur = menuMap.get(key) || { name: r.item_name, size: r.size_label, qty: 0, amount: 0 };
        cur.qty += r.qty;
        cur.amount += Number(r.unit_price) * r.qty;
        menuMap.set(key, cur);
      }
      const menuRows = [...menuMap.values()]
        .sort((a, b) => b.amount - a.amount)
        .map((m) => ({ 'สินค้า': m.name, 'Size': m.size, 'จำนวนที่ขาย': m.qty, 'ยอดขาย': m.amount }));

      // ชีต 4-5: วัตถุดิบที่ใช้จากการขาย (ใช้คำนวณต้นทุน)
      const sales = moves.filter((m) => m.movement_type === 'SALE_OUT');
      const usageDay = new Map();
      const usageTotal = new Map();
      for (const m of sales) {
        const used = -Number(m.qty_delta);
        const key = `${dateStr(new Date(m.created_at))}|${m.item_name}`;
        const cur = usageDay.get(key) || { date: dateStr(new Date(m.created_at)), name: m.item_name, unit: m.unit, used: 0 };
        cur.used += used;
        usageDay.set(key, cur);
        const tot = usageTotal.get(m.item_name) || { name: m.item_name, unit: m.unit, used: 0 };
        tot.used += used;
        usageTotal.set(m.item_name, tot);
      }
      const usageDayRows = [...usageDay.values()]
        .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, 'th'))
        .map((u) => ({ 'วันที่': u.date, 'วัตถุดิบ': u.name, 'ปริมาณที่ใช้': round6(u.used), 'หน่วย': u.unit }));
      const usageTotalRows = [...usageTotal.values()].map((u) => ({
        'วัตถุดิบ': u.name,
        'ปริมาณที่ใช้รวม': round6(u.used),
        'หน่วย': u.unit,
      }));

      // ชีต 6: ความเคลื่อนไหวสต็อกที่ไม่ใช่การขาย (รับเข้า ตัดออก ตั้งยอด)
      const otherRows = moves
        .filter((m) => m.movement_type !== 'SALE_OUT')
        .map((m) => {
          const d = new Date(m.created_at);
          return {
            'วันที่': dateStr(d),
            'เวลา': timeStr(d),
            'วัตถุดิบ': m.item_name,
            'เปลี่ยนแปลง': round6(m.qty_delta),
            'หน่วย': m.unit,
            'หมายเหตุ': m.note || '',
          };
        });

      // ชีต 7: สต็อกคงเหลือ ณ เวลา Export
      const stockRows = (stockRes.data || []).map((s) => ({
        'วัตถุดิบ': s.name,
        'คงเหลือ': round6(s.stock_qty),
        'หน่วย': s.unit,
      }));

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        wb,
        sheetFrom(XLSX, ['วันที่', 'เวลา', 'เลขที่บิล', 'สินค้า', 'Size', 'จำนวน', 'ราคาต่อหน่วย', 'รวม'], saleRows, [12, 8, 20, 24, 8, 8, 14, 12]),
        'รายการขาย'
      );
      XLSX.utils.book_append_sheet(
        wb,
        sheetFrom(XLSX, ['วันที่', 'จำนวนบิล', 'ยอดขายรวม'], dailyRows, [12, 12, 14]),
        'สรุปรายวัน'
      );
      XLSX.utils.book_append_sheet(
        wb,
        sheetFrom(XLSX, ['สินค้า', 'Size', 'จำนวนที่ขาย', 'ยอดขาย'], menuRows, [24, 8, 14, 12]),
        'สรุปตามเมนู'
      );
      XLSX.utils.book_append_sheet(
        wb,
        sheetFrom(XLSX, ['วันที่', 'วัตถุดิบ', 'ปริมาณที่ใช้', 'หน่วย'], usageDayRows, [12, 18, 14, 8]),
        'วัตถุดิบที่ใช้รายวัน'
      );
      XLSX.utils.book_append_sheet(
        wb,
        sheetFrom(XLSX, ['วัตถุดิบ', 'ปริมาณที่ใช้รวม', 'หน่วย'], usageTotalRows, [18, 16, 8]),
        'สรุปวัตถุดิบ'
      );
      XLSX.utils.book_append_sheet(
        wb,
        sheetFrom(XLSX, ['วันที่', 'เวลา', 'วัตถุดิบ', 'เปลี่ยนแปลง', 'หน่วย', 'หมายเหตุ'], otherRows, [12, 8, 18, 14, 8, 36]),
        'ความเคลื่อนไหวสต็อก'
      );
      XLSX.utils.book_append_sheet(
        wb,
        sheetFrom(XLSX, ['วัตถุดิบ', 'คงเหลือ', 'หน่วย'], stockRows, [18, 14, 8]),
        'สต็อกคงเหลือ'
      );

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
          ไฟล์มี 7 ชีต: รายการขาย, สรุปรายวัน, สรุปตามเมนู, วัตถุดิบที่ใช้รายวัน, สรุปวัตถุดิบ,
          ความเคลื่อนไหวสต็อก, สต็อกคงเหลือ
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
