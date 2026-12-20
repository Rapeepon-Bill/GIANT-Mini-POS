'use client';

import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';

// แปลงเวลาเป็นรูปแบบไทย เช่น 20/12/2569 14:35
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

export default function HistoryPage() {
  const [sales, setSales] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // ดึงรายการขายทั้งหมด เรียงจากล่าสุดไปเก่าสุด
  useEffect(() => {
    async function loadSales() {
      const { data, error } = await supabase
        .from('sales')
        .select('*')
        .order('sold_at', { ascending: false });
      if (error) {
        setError('โหลดประวัติการขายไม่สำเร็จ: ' + error.message);
      } else {
        setSales(data || []);
      }
      setLoading(false);
    }
    loadSales();
  }, []);

  // ยอดขายรวมทั้งหมด (sum ของ total_price)
  const grandTotal = sales.reduce((sum, s) => sum + Number(s.total_price || 0), 0);

  return (
    <div>
      <h1>ประวัติการขาย</h1>

      {error && <div className="message error">{error}</div>}

      {/* ยอดขายรวมด้านบนตาราง */}
      <div className="card">
        <span className="muted">ยอดขายรวมทั้งหมด ({sales.length} รายการ)</span>
        <p style={{ fontSize: '1.6rem', fontWeight: 700 }}>
          {grandTotal.toLocaleString('th-TH')} บาท
        </p>
      </div>

      {loading ? (
        <p className="muted">กำลังโหลด...</p>
      ) : sales.length === 0 ? (
        <p className="muted">ยังไม่มีรายการขาย</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>วันเวลาที่ขาย</th>
              <th>ชื่อสินค้า</th>
              <th className="text-right">จำนวน</th>
              <th className="text-right">ยอดรวม (บาท)</th>
            </tr>
          </thead>
          <tbody>
            {sales.map((s) => (
              <tr key={s.id}>
                <td>{formatDateTime(s.sold_at)}</td>
                <td>{s.product_name}</td>
                <td className="text-right">{s.quantity}</td>
                <td className="text-right">{Number(s.total_price).toLocaleString('th-TH')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
