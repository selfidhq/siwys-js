import React from "react";

import QRCode from "../signin/QrCode";
import { createAttestToUrl } from "../../utils/attestToUrl";

export interface AttestToQRCodeProps {
  templateDID: string;
  recipientDID: string;
  baseUrl?: string;
  size?: number;
  level?: "L" | "M" | "Q" | "H";
  className?: string;
}

const DEFAULT_SIZE = 212;

const AttestToQRCode: React.FC<AttestToQRCodeProps> = ({
  templateDID,
  recipientDID,
  baseUrl,
  size = DEFAULT_SIZE,
  level = "M",
  className,
}) => {
  let url: string;
  try {
    url = createAttestToUrl({ templateDID, recipientDID, baseUrl });
  } catch (error) {
    // Throwing here would crash the partner's React tree, so we render nothing
    // and warn instead. Always warn (not dev-only) because the package doesn't
    // rely on process.env.NODE_ENV, which breaks consumers without a bundler.
    // DIDs are intentionally not logged.
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`[AttestToQRCode] Not rendering QR code: ${message}`);
    return null;
  }

  return <QRCode value={url} size={size} level={level} className={className} />;
};

export default AttestToQRCode;
