import Image from "next/image";
import {
  fields,
  mediaUrl,
  publicContact,
  translate,
  type Data,
} from "@/lib/rehoming";
export function Details({
  a,
  en,
  media,
  review = false,
}: {
  a: Data;
  en: boolean;
  media: { id: string; mime: string }[];
  review?: boolean;
}) {
  const visible: Data = review
    ? a
    : {
        ...publicContact(a),
        health: a.health,
        care: a.care,
        terms: a.terms,
        personality: a.personality,
        fixed: a.fixed,
      };
  return (
    <section className="listingDetails">
      <h2>{review ? a.name : en ? "Visits and adoption" : "參觀與送養資訊"}</h2>
      <dl>
        {fields.map((f) => {
          const v = visible[f.key];
          return v ? (
            <div key={f.key}>
              <dt>{translate(f.label, en)}</dt>
              <dd>{f.choices?.[v] ? translate(f.choices[v], en) : v}</dd>
            </div>
          ) : null;
        })}
      </dl>
      {media.map((m, i) =>
        m.mime === "video/mp4" ? (
          <video
            key={m.id}
            controls
            preload="metadata"
            src={mediaUrl(m.id)}
            aria-label={en ? "Pet video" : "毛孩影片"}
          />
        ) : review || i > 0 ? (
          <Image
            key={m.id}
            unoptimized
            src={mediaUrl(m.id)}
            width={420}
            height={320}
            alt={a.name + " " + (i + 1)}
          />
        ) : null,
      )}
    </section>
  );
}
