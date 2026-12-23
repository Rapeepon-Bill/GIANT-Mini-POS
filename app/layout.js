import Link from 'next/link';
import './globals.css';

export const metadata = {
  title: 'ไจแอ้น ปตท.เขาตานก',
  description: 'ระบบขายหน้าร้าน ไจแอ้น ปตท.เขาตานก',
  icons: {
    icon: '/apple-icon.png',
    apple: '/apple-icon.png',
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="th">
      <body>
        <header className="navbar">
          <div className="navbar-inner">
            <span className="brand">ไจแอ้น ปตท.เขาตานก</span>
            <nav className="nav-links">
              <Link href="/">สินค้า</Link>
              <Link href="/sell">ขายของ</Link>
              <Link href="/stock">สต็อก</Link>
              <Link href="/history">ประวัติการขาย</Link>
            </nav>
          </div>
        </header>
        <main className="container">{children}</main>
      </body>
    </html>
  );
}
