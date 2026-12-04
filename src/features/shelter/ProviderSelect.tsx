import { swipeText } from "@/features/swipe/messages";
import { providerTypes } from "@/lib/provider";

export function ProviderSelect({
  english,
  value = "UNKNOWN",
}: {
  english: boolean;
  value?: string;
}) {
  const t = swipeText(english);
  return (
    <label>
      {t.providerType}
      <select name="providerType" defaultValue={value}>
        {providerTypes.map((k) => (
          <option key={k} value={k}>
            {t.providers[k]}
          </option>
        ))}
      </select>
    </label>
  );
}
