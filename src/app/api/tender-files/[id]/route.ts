import { handle, contentDisposition } from "@/server/api";
import { requireUser } from "@/server/auth";
import { getFileForDownload } from "@/server/services/departments";
import { getStorage } from "@/server/storage";

// Authenticated, permission-checked file access. Storage is private: there is no public URL for these files.
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireUser();
    const { id } = await ctx.params;
    const f = await getFileForDownload(user, id); // RLS: 404 unless the user can see the record
    const data = await getStorage().get(f.key);
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": f.contentType,
        "Content-Length": String(data.length),
        "Content-Disposition": contentDisposition(f.inline ? "inline" : "attachment", f.fileName),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}
