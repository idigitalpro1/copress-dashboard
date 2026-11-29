export const metadata = {
  title: 'SATCOM',
  description: 'CoNews publishing operations',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
