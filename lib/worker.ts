import { recover } from './chat'

export function runWorker() {
  async function cycle() {
    try {
      await recover()
    } catch {
      console.error('Recovery delayed')
    }
    setTimeout(cycle, 15000)
  }
  void cycle()
}
