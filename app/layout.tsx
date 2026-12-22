import './globals.css'
export const metadata = {
  title: 'Delivery chat · Dellivery',
  description: 'Choose and confirm another delivery time.',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
