/**
 * Connect your SELF.
 *
 * Use this when the app needs a credential, not only a login. The screen shows
 * the Connect button and the connection guide. `requestedCredentials` says
 * which schemas to ask for, and `partner` is what the extension displays.
 * `onConnected` runs with the session when the challenge matches.
 */
import React from "react";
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

type ThemeProp = "light" | "dark";

interface ConnectYourSelfPropsBase {
  /** Base used to build the challenge link when the app already has a challenge DID. */
  challengeBaseUrl?: string;
  /**
   * Runs instead of the built-in button behavior.
   * When set, the component does not open the extension or the mobile app.
   */
  onConnectPress?: () => void;
  /** Polled with `?challenge=` until the connection matches. */
  pollForAuthUrl?: string;
  /** "light" uses light text. "dark" uses dark text, for a light page. */
  theme?: ThemeProp;
  /** Draws the SELF logo and the title above the QR code. */
  showLogo?: boolean;
  /** Draws the connection guide and the app-store badges. */
  showInstructions?: boolean;
  /**
   * Desktop extension detection. `false` skips the extension and opens the
   * challenge link. `detectionTimeoutMs` is how long to wait for the extension.
   */
  extensionConfig?: ExtensionBridgeConfig | false;
  /** Name and image the extension shows for this app. */
  partner?: ExtensionPartner;
  /** Schemas, and optional attesters, to include when this component creates the challenge. */
  requestedCredentials?: RequestedCredential[];
  /** Called with the person's DID when the poll reports a match. */
  onConnected?: (session: SignInSession) => void;
  /**
   * @deprecated Use `onConnected`. Still called so existing Connect screens keep working.
   */
  onAuthenticated?: (session: SignInSession) => void;
  /** Called with each extension status, including rejection and errors. */
  onExtensionResult?: (result: ExtensionSignInResult) => void;
}

type ConnectYourSelfProps =
  | (ConnectYourSelfPropsBase & {
      /** Challenge the app already created. */
      challengeDID: string;
      /** Partner URL that returns `{ challenge, challengeUrl }`. Optional when `challengeDID` is set. */
      createChallengeUrl?: string;
    })
  | (ConnectYourSelfPropsBase & {
      challengeDID?: string;
      /** Partner URL that returns `{ challenge, challengeUrl }`. Required when no `challengeDID` is passed. */
      createChallengeUrl: string;
    });

const ConnectYourSelf: React.FC<ConnectYourSelfProps> = ({
  onConnectPress,
  onConnected,
  onAuthenticated,
  ...flowProps
}) => {
  return (
    <ChallengeFlowBase
      {...flowProps}
      variant="connect"
      onPress={onConnectPress}
      onAuthenticated={(session) => {
        onConnected?.(session);
        onAuthenticated?.(session);
      }}
    />
  );
};

export default ConnectYourSelf;
