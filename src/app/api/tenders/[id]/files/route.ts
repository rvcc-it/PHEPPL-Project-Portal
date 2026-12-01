import { revalidatePath } from "next/cache";
import { handle, json, assertSameOrigin } from "@/server/api";
import { requireUser } from "@/server/auth";
import { addFile } from "@/server/services/departments";
import { ValidationError } from "@/lib/errors";

// POST multipart/form-data: file, department (design|production)  -> attach a file to a marketing / tender record (design or production department)
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await ctx.params;
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) throw new ValidationError("Choose a file to upload.");
    const dept = form?.get("department") === "production" ? "production" : "design";
    const res = await addFile(user, id, dept, { name: file.name, data: Buffer.from(await file.arrayBuffer()) });
    revalidatePath("/design");
    revalidatePath("/production");
    return json({ ok: true, id: res.id }, 201);
  });
}
