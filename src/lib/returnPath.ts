export function returnPath(value: unknown) {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//")
  )
    return "";
  try {
    const url = new URL(value, "https://local.invalid");
    if (
      url.origin !== "https://local.invalid" ||
      !/^\/(play|adopt|rehome|me|shelter|admin|match|volunteer|guides|donate|sponsorship|aftercare)(\/|$)/.test(
        url.pathname,
      )
    )
      return "";
    url.searchParams.delete("_rsc");
    return url.pathname + url.search + url.hash;
  } catch {
    return "";
  }
}
