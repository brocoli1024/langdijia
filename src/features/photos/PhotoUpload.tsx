"use client";

import { useState, useRef, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export function PhotoUpload({
  petId,
  today,
  month,
  followup,
  english,
  isRehome = false,
}: {
  petId: string;
  today: string;
  month?: string;
  followup?: string;
  english: boolean;
  isRehome?: boolean;
}) {
  const t = (zh: string, en: string) => (english ? en : zh);
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const limit = followup ? 1 : 5;
  function select(fileList: FileList | null) {
    const items = Array.from(fileList ?? []);

    setMessage("");
    if (
      items.length > limit ||
      items.some(
        (f) =>
          f.size > 8 * 1024 * 1024 ||
          !["image/jpeg", "image/png", "image/webp"].includes(f.type),
      )
    ) {
      setFiles([]);
      setMessage(
        t(
          "請重新選擇符合張數、格式與大小限制的照片。",
          "Choose photos within the file count, type and size limits.",
        ),
      );
    } else setFiles(items);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !files.length || files.length > limit) return;
    const body = new FormData(event.currentTarget);
    body.delete("photo");
    for (const file of files) body.append("photo", file);
    setBusy(true);
    try {
      const response = await fetch(
        "/api/adopted/" + encodeURIComponent(petId) + "/photos",
        { method: "POST", body },
      );
      if (!response.ok) {
        const { error } = await response.json();
        const msg =
          error === "quota"
            ? t(
                "本月已達 20 張上限。",
                "Your monthly limit of 20 photos has been reached.",
              )
            : error === "rate"
              ? t(
                  "上傳次數較多，請稍後再試。",
                  "Please wait before uploading again.",
                )
              : error === "report"
                ? t(
                    "這份回報已經有照片，或是回報無法使用。",
                    "This check-in already has a photo or is unavailable.",
                  )
                : t(
                    "上傳失敗，請確認檔案格式、大小、拍攝日期後重試。",
                    "Check the image format, size and date, then try again.",
                  );
        setMessage(msg);
        return;
      }
      const count = files.length;
      form.current?.reset();
      setFiles([]);
      router.refresh();
      setMessage(
        t("已加入 " + count + " 張照片。", count + " photo(s) added."),
      );
    } catch {
      setMessage(
        t("連線失敗，請再試一次。", "Connection failed. Please try again."),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form ref={form} className="album-upload" onSubmit={submit}>
      {month && <input type="hidden" name="month" value={month} />}
      {followup && <input type="hidden" name="followup" value={followup} />}
      <p>
        {t(
          "請避開他人面孔、門牌和住址，說明文字也請省略個資。",
          "Keep other people’s faces, house numbers, addresses and personal details out of the photo and caption.",
        )}
      </p>
      <p id="album-limits">
        {t(
          "一次最多 " +
            limit +
            " 張，每張不超過 8 MB。可選 JPEG、PNG 或 WebP，每月上限 20 張。",
          "Choose up to " +
            limit +
            " JPEG, PNG or WebP photos, up to 8 MB per image and 20 photos per month.",
        )}
      </p>
      <label>
        {t("從相簿選照片", "Choose from your library")}
        <input
          type="file"
          name="photo"
          ref={library}
          accept="image/jpeg,image/png,image/webp"
          multiple={limit > 1}
          disabled={busy}
          aria-describedby="album-limits"
          onChange={(e) => {
            if (camera.current) camera.current.value = "";
            select(e.currentTarget.files);
          }}
        />
      </label>
      <label className="album-camera">
        {t("用手機拍照", "Take a photo")}
        <input
          ref={camera}
          type="file"
          capture="environment"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={(e) => {
            if (library.current) library.current.value = "";
            select(e.currentTarget.files);
          }}
        />
      </label>
      {files.length <= limit &&
        files.map((file, i) => (
          <fieldset key={i + "-" + file.name + file.size + file.lastModified}>
            <legend>
              {i + 1}. {file.name}
            </legend>
            <label>
              {t("拍攝日期", "Photo date")}
              <input
                type="date"
                name={"takenAt" + i}
                required
                max={today}
                defaultValue={today}
              />
            </label>
            <label>
              {t("一句話（選填）", "Caption (optional)")}
              <input name={"caption" + i} maxLength={500} />
            </label>
            <label>
              {t("這張照片分享給", "Share this photo with")}
              <select
                name={"visibility" + i}
                defaultValue={isRehome ? "PRIVATE" : "SHELTER"}
              >
                {isRehome ? (
                  <>
                    <option value="PRIVATE">{t("只有自己", "Only me")}</option>
                    <option value="REHOMER">
                      {t("自己與送養人", "Me and the rehoming member")}
                    </option>
                  </>
                ) : (
                  <>
                    <option value="SHELTER">
                      {t("自己與原收容所", "Me and the original shelter")}
                    </option>
                    <option value="PRIVATE">{t("只有自己", "Only me")}</option>
                    <option value="PUBLIC_PENDING">
                      {t(
                        "同意在故事牆公開，送交審核",
                        "Consent to publication and request review",
                      )}
                    </option>
                  </>
                )}
              </select>
            </label>
          </fieldset>
        ))}
      <button disabled={busy || !files.length || files.length > limit}>
        {busy ? t("上傳中…", "Uploading…") : t("上傳照片", "Upload photos")}
      </button>
      <p role="status">{message}</p>
    </form>
  );
}
