/**
 * Shared challenge screen for Sign in and Connect.
 *
 * Owns challenge creation, polling, the QR code, and the browser-extension
 * bridge. The public screens pass `variant` and only differ in branding.
 * This component is internal. Apps import `SignInWithYourSelf` or `ConnectYourSelf`.
 */
import React, { useState, useEffect, useCallback, useRef } from "react";
import styled from "styled-components";
import QRCode from "../signin/QrCode";
import { CysButton, SiwysButton } from "../button/SignInButton";
import {
  EXTENSION_ERROR_CODE,
  MOBILE_APP_STORE_URLS,
  assignActiveWindow,
  detectExtension,
  extensionPartnerPayload,
  extensionSignInResult,
  openInstalledMobileApp,
  requestExtensionSignIn,
  resolveDesktopExtensionStoreUrl,
  resolveDevicePlatform,
  resolveMobileAppStoreUrl,
  type ExtensionBridgeConfig,
  type ExtensionErrorCode,
  type ExtensionPartner,
  type ExtensionSignInResult,
} from "../../utils/extensionBridge";

import {
  AppleAppStore,
  GooglePlayStore,
  CircleLogoWhite,
  CircleLogoBlack,
  SelfTextLogoWhite,
  SelfTextLogoBlack,
  AppIconDark,
  AppIconLight,
} from "../../icons";

type ThemeProp = "light" | "dark";

interface ChallengeFlowPropsBase {
  /** "signin" shows Sign in branding. "connect" shows Connect branding. */
  variant?: "signin" | "connect";
  /** Base used to build the app link for a challenge, including newly created challenges. */
  challengeBaseUrl?: string;
  /** Runs instead of the built-in extension or mobile open. */
  onPress?: () => void;
  pollForAuthUrl?: string;
  successComponent?: React.ReactNode;
  theme?: ThemeProp;
  showLogo?: boolean;
  showInstructions?: boolean;
  extensionConfig?: ExtensionBridgeConfig | false;
  partner?: ExtensionPartner;
  requestedCredentials?: RequestedCredential[];
  onAuthenticated?: (session: SignInSession) => void;
  onExtensionResult?: (result: ExtensionSignInResult) => void;
}

export interface RequestedCredential {
  schema: string;
  /** Protocol name for the attesters allowed to have issued the credential. */
  issuers?: string[];
  /** Same list as `issuers`. Prefer this name in app code. */
  attesters?: string[];
  /** Same list as `attesters`. */
  acceptedAttesters?: string[];
}

export interface SignInSession {
  did?: string;
}

type ChallengeFlowProps =
  | (ChallengeFlowPropsBase & {
      challengeDID: string;
      createChallengeUrl?: string;
    })
  | (ChallengeFlowPropsBase & {
      challengeDID?: string;
      createChallengeUrl: string;
    });

type ExtensionFlowState =
  | "idle"
  | "checking"
  | "ready"
  | "pending"
  | "approved"
  | "unavailable"
  | "rejected"
  | "error";

const Wrapper = styled.div`
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 20%;
  padding-bottom: 40px;
  z-index: 10;
  margin-right: 16px;
  margin-left: 16px;
  @media (min-width: 1024px) {
    flex-direction: row;
    gap: 196px;
    padding-bottom: 0px;
    margin-right: 0px;
    margin-left: 0px;
  }
`;

const SignInContainer = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding-bottom: 40px;

  @media (min-width: 1024px) {
    padding-bottom: 0;
  }
`;

const TitleContainer = styled.div`
  display: flex;
  flex-direction: row;
  gap: 8px;
  margin-bottom: 70px;
  align-items: center;
  margin-top: 24px;
`;

const QRContainer = styled.div<{ $theme: ThemeProp; $highlight: boolean }>`
  margin-bottom: 70px;
  ${(props) => (props.$theme === "dark" ? "border: 10px black solid" : "")};
  ${(props) => (props.$theme === "dark" ? "border-radius: 26px" : "")};
  ${(props) => (props.$theme === "dark" ? "line-height: 0" : "")};
  ${(props) =>
    props.$highlight
      ? props.$theme === "dark"
        ? "outline: 2px solid #0f0f10; outline-offset: 10px;"
        : "box-shadow: 0 0 0 4px rgba(255, 255, 255, 0.35); border-radius: 20px;"
      : ""};
`;

// A native <button> (not a clickable <div>) so the QR is keyboard-focusable
// and announced to assistive tech.
const QRButton = styled.button`
  display: block;
  padding: 0;
  border: none;
  background: none;
  line-height: 0;
  border-radius: 16px;
  cursor: pointer;

  &:disabled {
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 2px solid #d8ee4f;
    outline-offset: 4px;
  }
`;

const ExtensionUnavailableNotice = styled.p<{ $theme: ThemeProp }>`
  margin: -54px 0 20px;
  max-width: 240px;
  text-align: center;
  font-family: "Inter", sans-serif;
  font-size: 13px;
  line-height: 1.4;
  color: ${(props) => (props.$theme === "dark" ? "#0F0F10" : "#ffffff")};
`;

const Title = styled.h4<{ $theme: ThemeProp }>`
  font-family: "Inter", sans-serif;
  margin-top: 0px;
  margin-bottom: 0px;
  font-weight: 400;
  font-size: 20px;
  line-height: 95%;
  color: ${(props) => (props.$theme === "dark" ? "#0F0F10" : "#ffffff")};
  @media (min-width: 1024px) {
    font-size: 28px;
  }
`;

const InstructionsContainer = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 24px;
`;

const InstructionsTitle = styled.h4<{ $theme: ThemeProp }>`
  font-family: "Inter", sans-serif;
  margin-top: 0px;
  margin-bottom: 0px;
  font-weight: 600;
  font-size: 16px;
  line-height: 140%;
  letter-spacing: 0.025em;
  color: ${(props) => (props.$theme === "dark" ? "#0F0F10" : "#ffffff")};
`;

const InstructionsSubtitle = styled.p<{ $theme: ThemeProp }>`
  font-family: "Inter", sans-serif;
  margin-top: 0px;
  margin-bottom: 0px;
  font-weight: 500;
  font-size: 14px;
  letter-spacing: 0.025em;
  margin-bottom: 8px;
  color: ${(props) => (props.$theme === "dark" ? "#0F0F10" : "#ffffff")};
`;

const InstructionsDescription = styled.ul<{ $theme: ThemeProp }>`
  font-family: "Inter", sans-serif;
  list-style-type: decimal;
  padding-left: 20px;
  margin-top: 0px;
  margin-bottom: 0px;
  font-weight: 400;
  font-size: 14px;
  letter-spacing: 0.025em;
  color: ${(props) => (props.$theme === "dark" ? "#292D36" : "#c4ccd4")};
`;

const InstructionsDescriptionItem = styled.li`
  margin-bottom: 8px;
`;

const DownloadTitleContainer = styled.div`
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  margin-bottom: 8px;
`;

const ParentDownloadContainer = styled.div`
  display: flex;
  flex-direction: column;
  width: 100%;
  @media (min-width: 1024px) {
    width: auto;
  }
`;

const DownloadContainer = styled.div`
  display: flex;
  flex-direction: column;
  background: #121114;
  border: 1px solid #3d414c;
  border-radius: 8px;
  padding: 20px;
  gap: 20px;
  width: 100%;
  box-sizing: border-box;
  @media (min-width: 1024px) {
      padding-left: 53px;
      padding-right: 53px;
      max-width: 446px;
    }
  }
`;

const DownloadContainerFlex = styled.div`
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  width: 100%;
  gap: 8px;
  @media (min-width: 1024px) {
    gap: 16px;
    align-items: center;
  }
`;

const DownloadAppTitle = styled.p`
  font-family: "Inter", sans-serif;
  font-weight: 500;
  margin-top: 0px;
  margin-bottom: 0px;
  font-size: 15px;
  line-height: 126%;
  letter-spacing: 0.025em;
  max-width: 128px;
  color: #ffffff;
`;

const AppIconsContainer = styled.div`
  display: flex;
  flex-direction: row;
  gap: 8px;
  @media (min-width: 1024px) {
    gap: 16px;
  }
`;

const REPLACE_CHALLENGE_CODES: ExtensionErrorCode[] = [
  EXTENSION_ERROR_CODE.expired,
  EXTENSION_ERROR_CODE.timedOut,
];

const REQUESTED_CREDENTIALS_MAX = 20;
const REQUESTED_DID_MAX = 2048;

function isDid(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("did:") && value.length <= REQUESTED_DID_MAX;
}

function readDidList(value: unknown): string[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const dids = value.filter(isDid);
  if (dids.length !== value.length) {
    return null;
  }
  return dids;
}

function sameDids(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((did) => right.includes(did));
}

function attestersFor(item: RequestedCredential): string[] | null {
  const lists: string[][] = [];
  for (const field of [item.attesters, item.acceptedAttesters, item.issuers] as unknown[]) {
    if (field === undefined) {
      continue;
    }
    const dids = readDidList(field);
    if (dids === null) {
      return null;
    }
    lists.push(dids);
  }
  if (lists.length === 0) {
    return [];
  }
  const first = lists[0];
  if (lists.some((list) => !sameDids(list, first))) {
    return null;
  }
  return first;
}

export function challengeCreateInit(
  requested: readonly RequestedCredential[] | undefined
): RequestInit | null {
  if (!requested || requested.length === 0) {
    return { method: "POST" };
  }
  if (requested.length > REQUESTED_CREDENTIALS_MAX) {
    return null;
  }

  const credentials: { schema: string; issuers?: string[] }[] = [];
  for (const item of requested) {
    if (typeof item !== "object" || item === null || !isDid(item.schema)) {
      return null;
    }
    const issuers = attestersFor(item);
    if (issuers === null) {
      return null;
    }
    credentials.push(
      issuers.length > 0 ? { schema: item.schema, issuers } : { schema: item.schema }
    );
  }

  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ credentials }),
  };
}

function requestedCredentialsKey(
  requested: readonly RequestedCredential[] | undefined
): string {
  const init = challengeCreateInit(requested);
  if (!init) {
    return "invalid";
  }
  return typeof init.body === "string" ? init.body : "";
}

function readCreatedChallenge(
  value: unknown
): { did: string; url: string } | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const did = record.challenge ?? record.challengeDid;
  if (typeof did !== "string" || did.length === 0) {
    return null;
  }
  if (typeof record.challengeUrl !== "string" || record.challengeUrl.length === 0) {
    return null;
  }
  return { did, url: record.challengeUrl };
}

function buildChallengeAppUrl(baseUrl: string, did: string): string {
  const challengeUrl = new URL(`${baseUrl.replace(/\/+$/, "")}/challenge`);
  challengeUrl.searchParams.set("challenge", did);
  return challengeUrl.toString();
}

function asksForMolecules(
  requested: readonly RequestedCredential[] | undefined
): boolean {
  const init = challengeCreateInit(requested);
  return init !== null && typeof init.body === "string";
}

function readSignInSession(
  value: unknown,
  options?: { requireMolecules?: boolean }
): SignInSession | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const moleculesCameBack =
    Array.isArray(record.credentials) && record.credentials.length > 0;
  const signedIn = options?.requireMolecules
    ? record.match === true && moleculesCameBack
    : record.match === true || record.challengeResponseSuccess === true;
  if (!signedIn) {
    return null;
  }
  const did = [record.userSessionDid, record.responder, record.userDid].find(
    (item) => typeof item === "string" && item.length > 0
  );
  return { did: typeof did === "string" ? did : undefined };
}

const ChallengeMessage = styled.p<{ $theme: ThemeProp }>`
  margin: 0;
  color: ${(props) => (props.$theme === "dark" ? "#0F0F10" : "#ffffff")};
  font-family: "Inter", sans-serif;
  font-size: 14px;
  text-align: center;
`;

const ChallengeSpinner = styled.div<{ $theme: ThemeProp }>`
  width: 28px;
  height: 28px;
  margin: 24px 0 70px;
  border: 3px solid
    ${(props) => (props.$theme === "dark" ? "#0F0F10" : "#ffffff")};
  border-top-color: transparent;
  border-radius: 50%;
  animation: siwys-challenge-spin 0.8s linear infinite;

  @keyframes siwys-challenge-spin {
    to {
      transform: rotate(360deg);
    }
  }
`;

const ChallengeFlowBase: React.FC<ChallengeFlowProps> = ({
  challengeDID,
  onPress,
  variant = "signin",
  createChallengeUrl = undefined,
  pollForAuthUrl = undefined,
  successComponent,
  theme = "light",
  challengeBaseUrl = "",
  showLogo = true,
  showInstructions = true,
  extensionConfig,
  partner,
  requestedCredentials,
  onAuthenticated,
  onExtensionResult,
}) => {
  const [challengeUrl, setChallengeUrl] = useState<string>(
    challengeBaseUrl
      ? buildChallengeAppUrl(challengeBaseUrl, challengeDID || "")
      : `https://www.selfid.link/challenge?challenge=${challengeDID || ""}`
  );
  const [challengeDid, setChallengeDid] = useState<string>(challengeDID || "");
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [challengeError, setChallengeError] = useState<string>("");
  const [extensionFlowState, setExtensionFlowState] =
    useState<ExtensionFlowState>("idle");
  const [extensionError, setExtensionError] = useState<string>("");
  const [isReplacingChallenge, setIsReplacingChallenge] = useState(false);
  const removeStatusListener = useRef<() => void>();
  const cancelMobileOpen = useRef<() => void>();
  const isMounted = useRef(true);
  const replacingRef = useRef(false);
  const challengeRequestRef = useRef(0);
  const createChallengeUrlRef = useRef(createChallengeUrl);
  const requestedCredentialsRef = useRef(requestedCredentials);
  const challengeDidPropRef = useRef(challengeDID);
  const onAuthenticatedRef = useRef(onAuthenticated);
  const onExtensionResultRef = useRef(onExtensionResult);
  createChallengeUrlRef.current = createChallengeUrl;
  requestedCredentialsRef.current = requestedCredentials;
  challengeDidPropRef.current = challengeDID;
  onAuthenticatedRef.current = onAuthenticated;
  onExtensionResultRef.current = onExtensionResult;
  const credentialsKey = requestedCredentialsKey(requestedCredentials);
  const isConnect = variant === "connect";

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      removeStatusListener.current?.();
      cancelMobileOpen.current?.();
    };
  }, []);

  const replaceChallenge = useCallback(() => {
    const url = createChallengeUrlRef.current;
    if (!url || replacingRef.current) {
      return;
    }

    const init = challengeCreateInit(requestedCredentialsRef.current);
    if (!init) {
      challengeRequestRef.current += 1;
      setChallengeDid("");
      setChallengeError("Could not create a new challenge.");
      return;
    }

    replacingRef.current = true;
    setIsReplacingChallenge(true);
    const requestId = ++challengeRequestRef.current;
    fetch(url, init)
      .then((resp) => {
        if (resp.status < 200 || resp.status >= 300) {
          throw new Error("Challenge creation failed");
        }
        return resp.json();
      })
      .then((json) => {
        if (requestId !== challengeRequestRef.current || !isMounted.current) {
          return;
        }
        const created = readCreatedChallenge(json);
        if (!created) {
          throw new Error("Invalid challenge response");
        }
        setChallengeDid(created.did);
        setChallengeUrl(
          challengeBaseUrl
            ? buildChallengeAppUrl(challengeBaseUrl, created.did)
            : created.url
        );
      })
      .catch(() => {
        if (requestId !== challengeRequestRef.current || !isMounted.current) {
          return;
        }
        setChallengeDid("");
        setChallengeError("Could not create a new challenge.");
      })
      .finally(() => {
        if (requestId !== challengeRequestRef.current) {
          return;
        }
        replacingRef.current = false;
        if (!isMounted.current) {
          return;
        }
        setIsReplacingChallenge(false);
      });
  }, [challengeBaseUrl]);

  useEffect(() => {
    if (!createChallengeUrl) return;

    const requestId = ++challengeRequestRef.current;
    let isActive = true;
    const init = challengeCreateInit(requestedCredentialsRef.current);
    if (!init) {
      setChallengeDid("");
      setChallengeError("Unable to create a challenge.");
      return () => {
        isActive = false;
      };
    }

    setChallengeError("");
    // The partner server creates the challenge. Credentials are the schemas it asked for.
    fetch(createChallengeUrl, init)
      .then((resp) => {
        if (resp.status < 200 || resp.status >= 300) {
          throw new Error("Challenge creation failed");
        }
        return resp.json();
      })
      .then((json) => {
        if (!isActive || requestId !== challengeRequestRef.current) {
          return;
        }
        const created = readCreatedChallenge(json);
        if (!created) {
          throw new Error("Invalid challenge response");
        }
        setChallengeDid(created.did);
        setChallengeUrl(
          challengeBaseUrl
            ? buildChallengeAppUrl(challengeBaseUrl, created.did)
            : created.url
        );
      })
      .catch(() => {
        if (
          isActive &&
          requestId === challengeRequestRef.current &&
          !challengeDidPropRef.current
        ) {
          setChallengeError("Unable to create a challenge.");
        }
      });

    return () => {
      isActive = false;
    };
  }, [challengeBaseUrl, createChallengeUrl, credentialsKey]);

  useEffect(() => {
    if (!pollForAuthUrl || !challengeDid || isAuthenticated) return;

    let isActive = true;
    let completed = false;
    const interval = setInterval(() => {
      fetch(pollForAuthUrl + `?challenge=${challengeDid}`)
        .then((resp) => {
          if (resp.status === 200) {
            return resp.json();
          }
          return { match: false };
        })
        .then((json) => {
          if (!isActive || completed) {
            return;
          }
          const session = readSignInSession(json, {
            requireMolecules: asksForMolecules(requestedCredentialsRef.current),
          });
          if (!session) {
            return;
          }
          completed = true;
          clearInterval(interval);
          setIsAuthenticated(true);
          onAuthenticatedRef.current?.(session);
        })
        .catch(() => {});
    }, 5000);

    return () => {
      isActive = false;
      clearInterval(interval);
    };
  }, [challengeDid, isAuthenticated, pollForAuthUrl]);

  const redirectToPlayStore = () => {
    window.open(MOBILE_APP_STORE_URLS.android, "_blank");
  };

  const redirectToAppStore = () => {
    window.open(MOBILE_APP_STORE_URLS.ios, "_blank");
  };

  const startExtensionSignIn = useCallback(async () => {
    if (replacingRef.current) {
      return;
    }
    removeStatusListener.current?.();
    removeStatusListener.current = undefined;
    setExtensionFlowState("checking");
    setExtensionError("");

    const detectionTimeoutMs =
      extensionConfig === false
        ? undefined
        : extensionConfig?.detectionTimeoutMs;
    const extensionAvailable = await detectExtension(detectionTimeoutMs);
    if (!isMounted.current) return;

    if (!extensionAvailable) {
      onExtensionResultRef.current?.(
        extensionSignInResult({
          challengeDID: challengeDid,
          status: "unavailable",
        })
      );
      const extensionStoreUrl = resolveDesktopExtensionStoreUrl();
      if (extensionStoreUrl) {
        window.open(extensionStoreUrl, "_blank");
      }
      setExtensionFlowState("unavailable");
      return;
    }

    setExtensionFlowState("pending");
    onExtensionResultRef.current?.(
      extensionSignInResult({
        challengeDID: challengeDid,
        status: "pending",
      })
    );
    const partnerPayload = extensionPartnerPayload(partner);
    removeStatusListener.current = requestExtensionSignIn(
      {
        challengeDID: challengeDid,
        challengeUrl,
        ...(partnerPayload ? { partner: partnerPayload } : {}),
      },
      ({ status, error, code }) => {
        setExtensionFlowState(status);
        setExtensionError(error || "");
        const result = extensionSignInResult({
          challengeDID: challengeDid,
          status,
          error,
          code,
        });
        onExtensionResultRef.current?.(result);
        if (
          result.status === "rejected" ||
          (result.code !== undefined &&
            REPLACE_CHALLENGE_CODES.includes(result.code))
        ) {
          replaceChallenge();
        }
      }
    );
  }, [challengeDID, challengeDid, challengeUrl, extensionConfig, partner, replaceChallenge]);

  const defaultSiwysClick = useCallback(() => {
    if (onPress) {
      onPress();
      return;
    }

    const platform = resolveDevicePlatform();

    if (platform.isMobile) {
      const mobileStoreUrl = resolveMobileAppStoreUrl();
      if (mobileStoreUrl) {
        cancelMobileOpen.current?.();
        cancelMobileOpen.current = openInstalledMobileApp(
          challengeUrl,
          mobileStoreUrl,
          assignActiveWindow
        );
        return;
      }

      assignActiveWindow(challengeUrl);
      return;
    }

    if (platform.isDesktop && extensionConfig !== false) {
      startExtensionSignIn();
      return;
    }

    window.open(challengeUrl, "_blank");
  }, [challengeUrl, extensionConfig, onPress, startExtensionSignIn]);

  const extensionNotice = (() => {
    if (extensionFlowState === "checking") {
      return "Looking for the SELF browser extension...";
    }
    if (extensionFlowState === "ready") {
      return "Opening the SELF browser extension...";
    }
    if (extensionFlowState === "pending") {
      return "Approve the request in the SELF browser extension.";
    }
    if (extensionFlowState === "approved") {
      return "Approval received. Completing sign-in...";
    }
    if (extensionFlowState === "rejected") {
      return "The request was rejected in the SELF browser extension.";
    }
    if (extensionFlowState === "error") {
      return (
        extensionError ||
        "The SELF browser extension could not complete the request."
      );
    }
    if (extensionFlowState === "unavailable") {
      return "Install the SELF browser extension to continue on this device.";
    }
    return "";
  })();

  useEffect(() => {
    if (extensionNotice) {
      console.info("[SELF browser extension]", extensionNotice);
    }
  }, [extensionNotice]);

  const isExtensionRequestActive = extensionFlowState === "checking";

  const isCreatingChallenge = Boolean(
    createChallengeUrl && !challengeDid && !challengeError
  );
  const shouldRenderQrCode = !resolveDevicePlatform().isMobile;
  const shouldHighlightQrFallback =
    shouldRenderQrCode && extensionFlowState === "unavailable";

  if (isAuthenticated) {
    return <Wrapper>{successComponent}</Wrapper>;
  }

  return (
    <Wrapper>
      <SignInContainer>
        {showLogo && (
          <>
            {theme === "dark" ? (
              <CircleLogoBlack width="48" height="48" />
            ) : (
              <CircleLogoWhite width="48" height="48" />
            )}
            <TitleContainer>
              <Title $theme={theme} data-testid="sign-in-title">
                {isConnect ? "Connect your" : "Sign in with your"}
              </Title>
              {theme === "dark" ? (
                <SelfTextLogoBlack width="102" height="22" />
              ) : (
                <SelfTextLogoWhite width="102" height="22" />
              )}
            </TitleContainer>
          </>
        )}
        {isCreatingChallenge && (
          <ChallengeSpinner
            $theme={theme}
            role="status"
            aria-label="Creating sign-in challenge"
          />
        )}
        {challengeError && (
          <ChallengeMessage $theme={theme} role="alert">
            {challengeError}
          </ChallengeMessage>
        )}
        {!isCreatingChallenge && !challengeError && (
          <>
            {shouldRenderQrCode && (
              <QRContainer
                $theme={theme}
                $highlight={shouldHighlightQrFallback}
                data-testid="qr-container"
              >
                {/* Clicking the QR follows the same flow as the CTA button. */}
                <QRButton
                  type="button"
                  onClick={defaultSiwysClick}
                  disabled={isExtensionRequestActive || isReplacingChallenge}
                  aria-label="Open the challenge in the SELF app or extension"
                >
                  <QRCode challengeUrl={challengeUrl} size={200} level="H" />
                </QRButton>
              </QRContainer>
            )}
            {shouldHighlightQrFallback && (
              <ExtensionUnavailableNotice $theme={theme} role="status">
                SELF browser extension not detected. Scan this QR with the SELF app
                or install the extension.
              </ExtensionUnavailableNotice>
            )}
            {isConnect ? (
              <CysButton
                key={extensionFlowState}
                colorTheme={theme}
                onClick={defaultSiwysClick}
                disabled={isExtensionRequestActive || isReplacingChallenge}
                glow
              />
            ) : (
              <SiwysButton
                key={extensionFlowState}
                colorTheme={theme}
                onClick={defaultSiwysClick}
                disabled={isExtensionRequestActive || isReplacingChallenge}
                glow
              />
            )}
          </>
        )}
      </SignInContainer>

      {showInstructions && (
        <InstructionsContainer>
          <InstructionsTitle $theme={theme}>
            {isConnect
              ? "Connect your SELF™ Guide:"
              : "Sign in with your SELF™ Guide:"}
          </InstructionsTitle>
          <div>
            <InstructionsSubtitle $theme={theme}>
              {isConnect
                ? "If you have the SELF® mobile app:"
                : "If you are signing in on a device that has the SELF® app installed:"}
            </InstructionsSubtitle>
            <InstructionsDescription $theme={theme}>
              <InstructionsDescriptionItem>
                {isConnect
                  ? "Use scanning feature in the SELF® app to scan the QR code."
                  : 'Tap the "Sign in with your SELF™" button.'}
              </InstructionsDescriptionItem>
              <InstructionsDescriptionItem>
                Approve the connection request within the SELF® app.
              </InstructionsDescriptionItem>
            </InstructionsDescription>
          </div>
          <div>
            <InstructionsSubtitle $theme={theme}>
              {isConnect
                ? "If you do not have the SELF® mobile app:"
                : "If you are not signing in on a device that has the SELF® app installed:"}
            </InstructionsSubtitle>
            <InstructionsDescription $theme={theme}>
              <InstructionsDescriptionItem>
                {isConnect
                  ? "Download and open the SELF® ID app from the App Store."
                  : "Open the SELF® app on the device with the app installed."}
              </InstructionsDescriptionItem>
              <InstructionsDescriptionItem>
                Use the scanning feature in the SELF® app to scan the QR code.
              </InstructionsDescriptionItem>
              <InstructionsDescriptionItem>
                Approve the connection request within the SELF® app.
              </InstructionsDescriptionItem>
            </InstructionsDescription>
          </div>
          <ParentDownloadContainer>
            <DownloadTitleContainer>
              <InstructionsTitle $theme={theme}>
                {"Don’t have the"}
              </InstructionsTitle>
              {theme === "dark" ? (
                <SelfTextLogoBlack width="58" height="12" />
              ) : (
                <SelfTextLogoWhite width="58" height="12" />
              )}
              <InstructionsTitle $theme={theme}>{" app?"}</InstructionsTitle>
            </DownloadTitleContainer>
            <DownloadContainer>
              <DownloadContainerFlex>
                <DownloadAppTitle>Available to download now:</DownloadAppTitle>
                <AppIconsContainer>
                  <AppIconDark width="56" height="56" />
                  <AppIconLight width="56" height="56" />
                </AppIconsContainer>
              </DownloadContainerFlex>
              <DownloadContainerFlex>
                <AppleAppStore
                  width="8rem"
                  height="2.5rem"
                  onClick={redirectToAppStore}
                  style={{ cursor: "pointer" }}
                />
                <GooglePlayStore
                  width="8rem"
                  height="2.5rem"
                  onClick={redirectToPlayStore}
                  style={{ cursor: "pointer" }}
                />
              </DownloadContainerFlex>
            </DownloadContainer>
          </ParentDownloadContainer>
        </InstructionsContainer>
      )}
    </Wrapper>
  );
};

export default ChallengeFlowBase;
