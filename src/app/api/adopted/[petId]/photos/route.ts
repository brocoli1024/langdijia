import { currentUser } from "@/server/session";
import { allow } from "@/server/rate";
import { AlbumError, ownerAlbum, uploadPhotos } from "@/server/photos";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ petId: string }> },
) {
  const user = await currentUser();
  const { petId } = await params;
  if (!user || !(await ownerAlbum(user.id, petId)))
    return Response.json({ error: "access" }, { status: 404 });
  if (!allow("album-upload:" + user.id, 10, 600_000))
    return Response.json({ error: "rate" }, { status: 429 });
  const bodyLimit = 41 * 1024 * 1024;
  if (
    !request.body ||
    Number(request.headers.get("content-length")) > bodyLimit
  )
    return Response.json({ error: "invalid" }, { status: 413 });
  const mime = request.headers.get("content-type") || "";
  if (!mime.startsWith("multipart/form-data;"))
    return Response.json({ error: "invalid" }, { status: 415 });
  let bytes = 0;
  const bounded = request.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        bytes += chunk.length;
        if (bytes > bodyLimit) throw new AlbumError("invalid", 413);
        controller.enqueue(chunk);
      },
    }),
  );
  try {
    const form = await new Response(bounded, {
      headers: { "content-type": mime },
    }).formData();
    await uploadPhotos(user.id, petId, form);
    return Response.json({ ok: true }, { status: 201 });
  } catch (error) {
    const status = error instanceof AlbumError ? error.status : 400;
    return Response.json(
      { error: error instanceof AlbumError ? error.code : "invalid" },
      { status },
    );
  }
}
