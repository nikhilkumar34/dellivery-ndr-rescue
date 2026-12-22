import Chat from './chat'
import { day, allowed, opening } from '../lib/schedule'
export const dynamic = 'force-dynamic'
export default function Home() {
  const today = day()
  const dates = [0, 1, 2, 3].map((i) => day(i)).filter((d) => allowed(d))
  return <Chat dates={dates} today={today} opening={opening} />
}
