import { createContext, useContext, type ReactNode } from "react";

/** Resolves the favicon image URL for one source.
 *
 *  `domain` is the source hostname, `url` the full source URL. A resolver may
 *  return an empty string or `null` to skip the lookup and fall back to the
 *  built-in globe icon. */
export type FaviconResolver = (domain: string, url: string) => string | null | undefined;

const FaviconResolverContext = createContext<FaviconResolver | undefined>(undefined);

/** Replaces how source and citation favicons are fetched, e.g. with a first-party
 *  icon proxy, or disables the external lookup entirely:
 *  `<SourceFaviconProvider resolver={() => null}>`. Any favicon a resolver does not
 *  resolve falls back to the globe icon. The default resolver uses Google's
 *  favicon service and sends the source hostname to google.com.
 *
 *  @category Components */
export function SourceFaviconProvider({
  resolver,
  children,
}: {
  resolver: FaviconResolver | null;
  children: ReactNode;
}) {
  const value = resolver === null ? () => null : resolver || undefined;
  return (
    <FaviconResolverContext.Provider value={value}>{children}</FaviconResolverContext.Provider>
  );
}

/** The favicon resolver from the nearest {@link SourceFaviconProvider}, if any. */
export function useFaviconResolver(): FaviconResolver | undefined {
  return useContext(FaviconResolverContext);
}
