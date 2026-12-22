import { handle } from '../../../../lib/http'
export function POST(req: Request) {
  return handle(req, 'eval')
}
