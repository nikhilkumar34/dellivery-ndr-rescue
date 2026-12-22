import { handle } from '../../../../../../lib/http'
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(req, 'eval', (await ctx.params).id)
}
