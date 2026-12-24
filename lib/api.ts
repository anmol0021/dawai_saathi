import "server-only";
import { z } from "zod";
import { HttpError } from "./auth";

export async function jsonBody<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError(400, "invalid_json");
  }
  const r = schema.safeParse(raw);
  if (!r.success) throw new HttpError(400, `invalid_body: ${r.error.issues.map((i) => i.path.join(".") + " " + i.message).join("; ")}`);
  return r.data;
}

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

export async function imageFiles(form: FormData, names: string[]): Promise<{ name: string; bytes: Buffer; type: string }[]> {
  const out: { name: string; bytes: Buffer; type: string }[] = [];
  for (const n of names) {
    const f = form.get(n);
    if (!f || typeof f === "string") continue;
    if (f.size > MAX_IMAGE_BYTES) throw new HttpError(413, "image_too_large");
    if (!/^image\//.test(f.type)) throw new HttpError(415, "not_an_image");
    out.push({ name: n, bytes: Buffer.from(await f.arrayBuffer()), type: f.type });
  }
  return out;
}

export const rid = () => crypto.randomUUID().slice(0, 8);
