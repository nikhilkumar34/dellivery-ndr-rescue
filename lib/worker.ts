import { recover, processDue } from './chat'
import { poll, outreach } from './poll'

export function runWorker() {
  async function cycle(task: () => Promise<unknown>, label: string) {
    try {
      await task()
    } catch {
      console.error(label + ' delayed')
    }
    setTimeout(() => void cycle(task, label), 15000)
  }
  void cycle(recover, 'Recovery')
  void cycle(processDue, 'Timers')
  if (process.env.POLL_DEMO === 'true') {
    void cycle(poll, 'Polling')
    void cycle(outreach, 'Outreach')
  }
}
