/**
 * Sign in with your SELF.
 *
 * Use this when the person only needs to prove who they are. The screen shows
 * the Sign in button and the sign-in guide, then calls `onAuthenticated` with
 * `{ did }` when the challenge matches.
 *
 * Asking for a credential belongs on `ConnectYourSelf`. `isCYS` still renders
 * the Connect screen so older apps keep working, and it logs a warning that
 * points at `ConnectYourSelf`.
 */
import React, { useEffect } from "react";
import ChallengeFlowBase from "../common/ChallengeFlowBase";
import type {
  ExtensionBridgeConfig,
  ExtensionPartner,
  ExtensionSignInResult,
} from "../../utils/extensionBridge";
import type {
  RequestedCredential,
  SignInSession,
} from "../common/ChallengeFlowBase";

export { challengeCreateInit } from "../common/ChallengeFlowBase";
export type { RequestedCredential, SignInSession } from "../common/ChallengeFlowBase";

type ThemeProp = "light" | "dark";

interface SignInPropsBase {
  /** Base used to build the app link for a challenge, including newly created challenges. */
  challengeBaseUrl?: string;
  /**
   * @deprecated Use `<ConnectYourSelf />` for Connect your SELF.
   * `true` still shows Connect branding so existing screens keep working,
   * and the component logs a migration warning that points at `ConnectYourSelf`.
   */
  isCYS?: boolean;
  /**
   * Runs instead of the built-in button behavior.
   * When set, the component does not open the extension or the mobile app.
   */
  onSiwysPress?: () => void;
  /** Polled with `?challenge=` until the sign-in matches. */
  pollForAuthUrl?: string;
  /** Replaces the screen after a successful sign-in. */
  successComponent?: React.ReactNode;
  /** "light" uses light text. "dark" uses dark text, for a light page. */
  theme?: ThemeProp;
  /** Draws the SELF logo and the title above the QR code. */
  showLogo?: boolean;
  /** Draws the sign-in guide and the app-store badges. */
  showInstructions?: boolean;
  /**
   * Desktop extension detection. `false` skips the extension and opens the
   * challenge link. `detectionTimeoutMs` is how long to wait for the extension.
   */
  extensionConfig?: ExtensionBridgeConfig | false;
  /** Name and image the extension shows for this app. */
  partner?: ExtensionPartner;
  /** Schemas to include when this component creates the challenge. */
  requestedCredentials?: RequestedCredential[];
  /** Called with the person's DID when the poll reports a match. */
  onAuthenticated?: (session: SignInSession) => void;
  /** Called with each extension status, including rejection and errors. */
  onExtensionResult?: (result: ExtensionSignInResult) => void;
}

type SignInProps =
  | (SignInPropsBase & {
      /** Challenge the app already created. */
      challengeDID: string;
      /** Partner URL that returns `{ challenge, challengeUrl }`. Optional when `challengeDID` is set. */
      createChallengeUrl?: string;
    })
  | (SignInPropsBase & {
      challengeDID?: string;
      /** Partner URL that returns `{ challenge, challengeUrl }`. Required when no `challengeDID` is passed. */
      createChallengeUrl: string;
    });

const SignInWithYourSelf: React.FC<SignInProps> = ({
  isCYS = false,
  onSiwysPress,
  ...flowProps
}) => {
  useEffect(() => {
    if (!isCYS) {
      return;
    }
    console.warn(
      "SignInWithYourSelf: isCYS is deprecated. Render <ConnectYourSelf /> for Connect your SELF."
    );
  }, [isCYS]);

  return (
    <ChallengeFlowBase
      {...flowProps}
      variant={isCYS ? "connect" : "signin"}
      onPress={onSiwysPress}
    />
  );
};

export default SignInWithYourSelf;
