export const DEFAULT_ATTEST_TO_BASE_URL = "https://www.selfid.link";

export interface AttestToUrlOptions {
  templateDID: string;
  recipientDID: string;
  baseUrl?: string;
}

const DID_PREFIX = "did:";

function isDid(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(DID_PREFIX);
}

/**
 * Builds a Scan-to-Attest universal link handled by the SELF mobile app
 * (`/attestTo?template=<templateDID>&to=<recipientDID>`).
 *
 * @throws Error when either DID is missing or does not start with `did:`,
 * because the mobile route matcher rejects such links.
 */
export function createAttestToUrl(options: AttestToUrlOptions): string {
  const { templateDID, recipientDID, baseUrl } = options;

  if (!isDid(templateDID) || !isDid(recipientDID)) {
    throw new Error(
      "Both templateDID and recipientDID are required and must start with 'did:'"
    );
  }

  // Strip trailing slashes so "https://dev.selfid.link/" doesn't yield "//attestTo".
  const origin = (baseUrl || DEFAULT_ATTEST_TO_BASE_URL).replace(/\/+$/, "");

  return `${origin}/attestTo?template=${encodeURIComponent(
    templateDID
  )}&to=${encodeURIComponent(recipientDID)}`;
}
