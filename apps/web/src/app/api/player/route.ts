import { getApi } from "@/server/api";

// A thin adapter (#329, decisions 1 and 5; Humble Object), as GET /api/farm's: the request goes to
// server/api, which checks it, writes the name and builds the whole response (#872). Node, for
// postgres.js's TCP connection.
export const runtime = "nodejs";

export async function PUT(request: Request): Promise<Response> {
	return await getApi().putPlayer(request);
}
