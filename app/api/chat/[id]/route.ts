import { handle } from '../../../../lib/http'
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(req, 'demo', (await ctx.params).id)
}
