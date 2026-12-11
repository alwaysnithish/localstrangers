import { neon } from '@neondatabase/serverless';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!process.env.DATABASE_URL) return Response.json([]);
  try {
    const sql = neon(process.env.DATABASE_URL);
    return Response.json(await sql`select country, state from region_stats`);
  } catch {
    return Response.json([]);
  }
}
