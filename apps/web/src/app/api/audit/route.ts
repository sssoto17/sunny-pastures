import { getApi } from "@/server/api";

// A thin adapter (#329, decisions 1 and 5; Humble Object), as GET /api/farm's: server/api checks
// for the admin role and builds the whole response (#877). Node, for postgres.js's TCP connection.
export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
	return await getApi().getAudit(request);
}
