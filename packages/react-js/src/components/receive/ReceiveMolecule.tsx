import React, { useCallback, useEffect, useRef, useState } from "react";
import styled from "styled-components";

import Button from "../button/Button";
import QRCode from "../signin/QrCode";
import {
  assignActiveWindow,
  detectExtension,
  extensionPartnerPayload,
  openInstalledMobileApp,
  requestExtensionReceive,
  resolveDesktopExtensionStoreUrl,
  resolveDevicePlatform,
  resolveMobileAppStoreUrl,
  type ExtensionBridgeConfig,
  type ExtensionPartner,
} from "../../utils/extensionBridge";

type ThemeProp = "light" | "dark";
type ReceiveState = "idle" | "checking" | "unavailable" | "error";

export interface ReceiveMoleculeProps {
  /** Link the phone app opens to accept the molecule, `/attest/{did}`. */
  attestationUrl: string;
  /** "light" uses light text, for a dark card. "dark" uses dark text, for a light page. */
  theme?: ThemeProp;
  /** Name and logo shown in the extension popup. */
  partner?: ExtensionPartner;
  /**
   * Desktop extension detection. `false` skips the extension and opens the link.
   * `detectionTimeoutMs` is how long to wait for the extension.
   */
  extensionConfig?: ExtensionBridgeConfig | false;
}

const Column = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
`;

const QrButton = styled.button`
  padding: 0;
  border: none;
  background: transparent;
  line-height: 0;
  cursor: pointer;

  &:disabled {
    cursor: default;
  }
`;

const ReceiveButton = styled.div`
  margin-top: 16px;
`;

const Notice = styled.p<{ $theme: ThemeProp }>`
  margin: 12px 0 0;
  max-width: 220px;
  text-align: center;
  font-family: Inter, sans-serif;
  font-size: 14px;
  line-height: 1.4;
  color: ${(props) => (props.$theme === "dark" ? "#0F0F10" : "#ffffff")};
`;

const UNAVAILABLE_NOTICE =
  "SELF browser extension not detected. Scan this QR with the SELF app or install the extension.";
const OPEN_FAILED_NOTICE = "The SELF browser extension could not open.";

const ReceiveMolecule: React.FC<ReceiveMoleculeProps> = ({
  attestationUrl,
  theme = "light",
  partner,
  extensionConfig,
}) => {
  const [state, setState] = useState<ReceiveState>("idle");
  const [failure, setFailure] = useState("");
  const inFlight = useRef(false);
  const cancelMobile = useRef<(() => void) | undefined>(undefined);
  const stopReceive = useRef<(() => void) | undefined>(undefined);
  const showQr = !resolveDevicePlatform().isMobile;

  useEffect(() => {
    return () => {
      cancelMobile.current?.();
      stopReceive.current?.();
    };
  }, []);

  const onReceive = useCallback(() => {
    if (inFlight.current) {
      return;
    }
    inFlight.current = true;

    const finish = () => {
      inFlight.current = false;
    };

    const platform = resolveDevicePlatform();
    if (platform.isMobile) {
      const storeUrl = resolveMobileAppStoreUrl();
      if (storeUrl) {
        cancelMobile.current?.();
        cancelMobile.current = openInstalledMobileApp(
          attestationUrl,
          storeUrl,
          assignActiveWindow
        );
        finish();
        return;
      }
      assignActiveWindow(attestationUrl);
      finish();
      return;
    }

    if (extensionConfig === false) {
      window.open(attestationUrl, "_blank");
      finish();
      return;
    }

    setState("checking");
    setFailure("");
    const detectionTimeoutMs = extensionConfig?.detectionTimeoutMs;
    void detectExtension(detectionTimeoutMs).then((available) => {
      if (!available) {
        const storeUrl = resolveDesktopExtensionStoreUrl();
        if (storeUrl) {
          window.open(storeUrl, "_blank");
        }
        setState("unavailable");
        finish();
        return;
      }

      stopReceive.current?.();
      stopReceive.current = requestExtensionReceive(
        {
          attestationUrl,
          partner: extensionPartnerPayload(partner),
        },
        (message) => {
          if (message.status === "error") {
            setFailure(message.error || OPEN_FAILED_NOTICE);
            setState("error");
          } else {
            setFailure("");
            setState("idle");
          }
          finish();
        }
      );
    });
  }, [attestationUrl, extensionConfig, partner]);

  const notice =
    state === "unavailable" ? UNAVAILABLE_NOTICE : state === "error" ? failure : "";

  return (
    <Column>
      {showQr ? (
        <QrButton
          type="button"
          onClick={onReceive}
          disabled={state === "checking"}
          aria-label="Receive the molecule in the SELF app or extension"
        >
          <QRCode value={attestationUrl} size={200} level="H" />
        </QrButton>
      ) : null}
      <ReceiveButton>
        <Button
          onClick={onReceive}
          disabled={state === "checking"}
          colorTheme={theme === "dark" ? "dark" : "light"}
        >
          Receive Molecule(s)
        </Button>
      </ReceiveButton>
      {notice ? (
        <Notice $theme={theme} role="alert">
          {notice}
        </Notice>
      ) : null}
    </Column>
  );
};

export default ReceiveMolecule;
