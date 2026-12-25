import Chat from './chat'

export const dynamic = 'force-dynamic'
export default function Home() {
  return <Chat initialNow={Date.now()} />
}
