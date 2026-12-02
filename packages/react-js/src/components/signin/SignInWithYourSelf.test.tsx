import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SignInWithYourSelf } from "../..";
import {
  assignActiveWindow,
  EXTENSION_STORE_URLS,
  MOBILE_APP_STORE_URLS,
} from "../../utils/extensionBridge";

jest.mock("../../utils/extensionBridge", () => {
  const actual = jest.requireActual("../../utils/extensionBridge");
  return {
    ...actual,
    assignActiveWindow: jest.fn(),
  };
});

const challengeUrl = "http://challenge-url";
const onSiwysPress = jest.fn();
const challengeDid = "did:challenge";
const checkAuthUrl = "http//backend/auth";
const createChallengeUrl = "http//backend/challenges";
let fetchMock: any;
const originalUserAgent = navigator.userAgent;

const fetchMockImpl = (input: RequestInfo | URL) => {
  const url = input.toString();

  if (url.includes("/auth")) {
    return Promise.resolve({
      status: 200,
      json: () => Promise.resolve({ match: true }),
    });
  }

  if (url.includes("/challenges")) {
    return Promise.resolve({
      status: 200,
      json: () =>
        Promise.resolve({
          challenge: challengeDid,
          challengeUrl: "http://challenge-url",
        }),
    });
  }

  return Promise.resolve({
    status: 404,
    json: () => Promise.resolve({ error: "Not Found" }),
  });
};

describe("SignInWithYourSelf Component", () => {
  beforeEach(() => {
    window.fetch = jest.fn().mockImplementation(fetchMockImpl);

    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: jest.fn().mockImplementation((query) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: jest.fn(),
        removeListener: jest.fn(),
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
        dispatchEvent: jest.fn(),
      })),
    });
    // @ts-ignore
    fetchMock = jest.spyOn(window, "fetch").mockImplementation(fetchMockImpl);
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value: originalUserAgent,
    });
  });

  it("should call the createChallengeUrl to generate a Challange", async () => {
    render(
      <SignInWithYourSelf
        createChallengeUrl={createChallengeUrl}
        pollForAuthUrl={checkAuthUrl}
        challengeDID={challengeDid}
        onSiwysPress={onSiwysPress}
        successComponent={<div>Success</div>}
      />
    );
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(createChallengeUrl, {
        method: "POST",
      })
    );
  });

  it("sends the schemas the partner asked for when creating the challenge", async () => {
    render(
      <SignInWithYourSelf
        createChallengeUrl={createChallengeUrl}
        requestedCredentials={[
          { schema: "did:test:name", issuers: ["did:test:amazon"] },
        ]}
      />
    );

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(createChallengeUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          credentials: [{ schema: "did:test:name", issuers: ["did:test:amazon"] }],
        }),
      })
    );
  });

  it("does not create another challenge when the same schemas arrive in a new array", async () => {
    const { rerender } = render(
      <SignInWithYourSelf
        createChallengeUrl={createChallengeUrl}
        requestedCredentials={[{ schema: "did:test:name" }]}
      />
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    rerender(
      <SignInWithYourSelf
        createChallengeUrl={createChallengeUrl}
        requestedCredentials={[{ schema: "did:test:name" }]}
      />
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not create a challenge when a schema is not a DID", async () => {
    render(
      <SignInWithYourSelf
        createChallengeUrl={createChallengeUrl}
        requestedCredentials={[{ schema: "LinkedIn" }]}
      />
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to create a challenge."
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByTestId("qr-code")).not.toBeInTheDocument();
  });

  it("does not create a challenge when a credential is missing", async () => {
    render(
      <SignInWithYourSelf
        createChallengeUrl={createChallengeUrl}
        requestedCredentials={[null as unknown as { schema: string }]}
      />
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to create a challenge."
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts a challenge response without requiring challengeDID", async () => {
    window.fetch = jest.fn().mockResolvedValue({
      status: 201,
      json: () =>
        Promise.resolve({
          challenge: challengeDid,
          challengeUrl,
        }),
    });

    render(<SignInWithYourSelf createChallengeUrl={createChallengeUrl} />);

    expect(screen.getByRole("status")).toHaveAccessibleName(
      "Creating sign-in challenge"
    );
    expect(await screen.findByTestId("qr-code")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("accepts challengeDid from the challenge creation response", async () => {
    window.fetch = jest.fn().mockResolvedValue({
      status: 200,
      json: () =>
        Promise.resolve({
          challengeDid,
          challengeUrl,
        }),
    });

    render(<SignInWithYourSelf createChallengeUrl={createChallengeUrl} />);

    expect(await screen.findByTestId("qr-code")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows an error when challenge creation fails", async () => {
    window.fetch = jest.fn().mockRejectedValue(new Error("Network error"));

    render(<SignInWithYourSelf createChallengeUrl={createChallengeUrl} />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to create a challenge."
    );
    expect(screen.queryByTestId("qr-code")).not.toBeInTheDocument();
  });

  it("shows an error for an invalid challenge creation response", async () => {
    window.fetch = jest.fn().mockResolvedValue({
      status: 200,
      json: () => Promise.resolve({ challengeUrl }),
    });

    render(<SignInWithYourSelf createChallengeUrl={createChallengeUrl} />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to create a challenge."
    );
    expect(screen.queryByTestId("qr-code")).not.toBeInTheDocument();
  });

  it("renders the QR code with the provided challenge URL", () => {
    render(
      <SignInWithYourSelf
        challengeDID={challengeDid}
        onSiwysPress={onSiwysPress}
      />
    );
    expect(screen.getByTestId("qr-code")).toBeInTheDocument();
  });

  it("calls onSiwysPress when the sign-in button is clicked", async () => {
    render(
      <SignInWithYourSelf
        challengeDID={challengeDid}
        onSiwysPress={onSiwysPress}
      />
    );
    const signInButton = screen.getByRole("button", {
      name: /Sign in with your/i,
    });
    await userEvent.click(signInButton);
    expect(onSiwysPress).toHaveBeenCalledTimes(1);
  });

  it("calls onSiwysPress when the QR code is clicked", async () => {
    render(
      <SignInWithYourSelf
        challengeDID={challengeDid}
        onSiwysPress={onSiwysPress}
      />
    );
    const qrButton = screen.getByRole("button", {
      name: /Open the challenge in the SELF app or extension/i,
    });
    expect(qrButton).toContainElement(screen.getByTestId("qr-code"));
    await userEvent.click(qrButton);
    expect(onSiwysPress).toHaveBeenCalledTimes(1);
  });

  it("opens challengeUrl in a new window when the QR code is clicked and extension flow is disabled", () => {
    const open = jest.spyOn(window, "open").mockImplementation(() => null);
    render(
      <SignInWithYourSelf
        challengeDID={challengeDid}
        extensionConfig={false}
      />
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: /Open the challenge in the SELF app or extension/i,
      })
    );
    expect(open).toHaveBeenCalledWith(
      expect.stringContaining("challenge="),
      "_blank"
    );
    open.mockRestore();
  });

  it("starts extension detection when the QR code is clicked on desktop", async () => {
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 Firefox/123.0",
    });
    const postMessageSpy = jest
      .spyOn(window, "postMessage")
      .mockImplementation(() => {});

    render(<SignInWithYourSelf challengeDID={challengeDid} />);
    await userEvent.click(
      screen.getByRole("button", {
        name: /Open the challenge in the SELF app or extension/i,
      })
    );

    await waitFor(() => {
      expect(postMessageSpy).toHaveBeenCalled();
    });
    expect(postMessageSpy.mock.calls[0][0].type).toBe("self-id:extension:detect");

    postMessageSpy.mockRestore();
  });

  it("makes the QR code clickable in Connect your SELF", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    render(
      <SignInWithYourSelf
        challengeDID={challengeDid}
        onSiwysPress={onSiwysPress}
        isCYS
      />
    );
    await userEvent.click(
      screen.getByRole("button", {
        name: /Open the challenge in the SELF app or extension/i,
      })
    );
    expect(onSiwysPress).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("renders CysButton instead of SiwysButton when isCYS is true", () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    render(
      <SignInWithYourSelf
        challengeDID={challengeDid}
        onSiwysPress={onSiwysPress}
        isCYS
      />
    );
    expect(
      screen.getByRole("button", { name: /Connect your/i })
    ).toBeInTheDocument();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("<ConnectYourSelf />")
    );
    warn.mockRestore();
  });

  it("opens the App Store when Apple button is clicked", async () => {
    const open = jest.spyOn(window, "open").mockImplementation(() => null);
    render(
      <SignInWithYourSelf
        challengeDID={challengeDid}
        onSiwysPress={onSiwysPress}
      />
    );
    const appStoreButton = screen.getByTestId("apple-store-svg");
    expect(appStoreButton).toBeInTheDocument();
    await userEvent.click(appStoreButton);
    expect(open).toHaveBeenCalledWith(
      "https://apps.apple.com/us/app/self-id/id1663745416",
      "_blank"
    );
    open.mockRestore();
  });

  it("opens the Play Store when Google Play button is clicked", async () => {
    const open = jest.spyOn(window, "open").mockImplementation(() => null);
    render(
      <SignInWithYourSelf
        challengeDID={challengeDid}
        onSiwysPress={onSiwysPress}
      />
    );
    const playStoreButton = screen.getByTestId("play-store-svg");
    expect(playStoreButton).toBeInTheDocument();
    await userEvent.click(playStoreButton);
    expect(open).toHaveBeenCalledWith(
      "https://play.google.com/store/apps/details?id=id.selfid",
      "_blank"
    );
    open.mockRestore();
  });

  it("should call the auth URL after receiving Challenge", async () => {
    jest.useFakeTimers();
    render(
      <SignInWithYourSelf
        createChallengeUrl={createChallengeUrl}
        pollForAuthUrl={checkAuthUrl}
        challengeDID={challengeDid}
        onSiwysPress={onSiwysPress}
        successComponent={<div>Success</div>}
      />
    );
    await waitFor(
      () => {
        expect(fetchMock).toHaveBeenLastCalledWith(
          `${checkAuthUrl}?challenge=${challengeDid}`
        );
      },
      { timeout: 6000 }
    );
  });

  it("should call the auth URL after receiving Challenge and render success component on authentication", async () => {
    jest.useFakeTimers();
    render(
      <SignInWithYourSelf
        createChallengeUrl={createChallengeUrl}
        pollForAuthUrl={checkAuthUrl}
        challengeDID={challengeDid}
        onSiwysPress={onSiwysPress}
        successComponent={<div data-testid="success">Success</div>}
      />
    );

    expect(fetchMock).not.toHaveBeenCalledWith(checkAuthUrl);

    await waitFor(
      () => {
        expect(fetchMock).toHaveBeenLastCalledWith(
          `${checkAuthUrl}?challenge=${challengeDid}`
        );
      },
      { timeout: 6000 }
    );

    // Move time forward to trigger authentication
    jest.advanceTimersByTime(5000);

    await waitFor(() => {
      expect(screen.getByTestId("success")).toBeInTheDocument();
    });
  });

  it("should not call the auth URL if not configured", async () => {
    jest.useFakeTimers();
    render(
      <SignInWithYourSelf
        challengeDID={challengeDid}
        onSiwysPress={onSiwysPress}
        createChallengeUrl={createChallengeUrl}
      />
    );

    await waitFor(
      () => {
        expect(fetchMock).not.toHaveBeenLastCalledWith(
          `${checkAuthUrl}?challenge=${challengeDid}`
        );
      },
      { timeout: 6000 }
    );
  });

  describe("showLogo prop", () => {
    it("should show logo when showLogo is true (default)", () => {
      render(
        <SignInWithYourSelf
          challengeDID={challengeDid}
          onSiwysPress={onSiwysPress}
        />
      );

      expect(screen.getByTestId("sign-in-title")).toBeInTheDocument();
    });

    it("should show logo when showLogo is explicitly true", () => {
      render(
        <SignInWithYourSelf
          challengeDID={challengeDid}
          onSiwysPress={onSiwysPress}
          showLogo={true}
        />
      );
      expect(screen.getByTestId("sign-in-title")).toBeInTheDocument();
    });

    it("should hide logo when showLogo is false", () => {
      render(
        <SignInWithYourSelf
          challengeDID={challengeDid}
          onSiwysPress={onSiwysPress}
          showLogo={false}
        />
      );

      expect(screen.queryByTestId("sign-in-title")).not.toBeInTheDocument();
    });
  });

  describe("showInstructions prop", () => {
    it("should show instructions when showInstructions is true (default)", () => {
      render(
        <SignInWithYourSelf
          challengeDID={challengeDid}
          onSiwysPress={onSiwysPress}
        />
      );

      expect(
        screen.getByText("Sign in with your SELF™ Guide:")
      ).toBeInTheDocument();
    });

    it("should show instructions when showInstructions is explicitly true", () => {
      render(
        <SignInWithYourSelf
          challengeDID={challengeDid}
          onSiwysPress={onSiwysPress}
          showInstructions={true}
        />
      );

      expect(
        screen.getByText("Sign in with your SELF™ Guide:")
      ).toBeInTheDocument();
    });

    it("should hide instructions when showInstructions is false", () => {
      render(
        <SignInWithYourSelf
          challengeDID={challengeDid}
          onSiwysPress={onSiwysPress}
          showInstructions={false}
        />
      );

      expect(
        screen.queryByText("Sign in with your SELF™ Guide:")
      ).not.toBeInTheDocument();
    });
  });

  it("opens challengeUrl in a new window when extension flow is disabled", () => {
    const open = jest.spyOn(window, "open").mockImplementation(() => null);
    render(
      <SignInWithYourSelf
        challengeDID={challengeDid}
        extensionConfig={false}
      />
    );
    const signInButton = screen.getByRole("button", {
      name: /Sign in with your/i,
    });
    fireEvent.click(signInButton);
    expect(open).toHaveBeenCalledWith(
      expect.stringContaining("challenge="),
      "_blank"
    );
    open.mockRestore();
  });

  it("does not render the QR code on iOS", () => {
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
    });

    render(<SignInWithYourSelf challengeDID={challengeDid} />);

    expect(screen.queryByTestId("qr-code")).not.toBeInTheDocument();
  });

  it("does not render the QR code on Android", () => {
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value:
        "Mozilla/5.0 (Linux; Android 14; Pixel) AppleWebKit/537.36 Chrome/123.0.0.0 Mobile Safari/537.36",
    });

    render(<SignInWithYourSelf challengeDID={challengeDid} />);

    expect(screen.queryByTestId("qr-code")).not.toBeInTheDocument();
  });

  it("starts extension detection on desktop Firefox", async () => {
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 Firefox/123.0",
    });
    const postMessageSpy = jest
      .spyOn(window, "postMessage")
      .mockImplementation(() => {});

    render(<SignInWithYourSelf challengeDID={challengeDid} />);
    await userEvent.click(
      screen.getByRole("button", { name: /Sign in with your/i })
    );

    await waitFor(() => {
      expect(postMessageSpy).toHaveBeenCalled();
    });
    expect(postMessageSpy.mock.calls[0][0].type).toBe("self-id:extension:detect");

    postMessageSpy.mockRestore();
  });

  it("should open the challenge link before the App Store on mobile Safari", () => {
    jest.useFakeTimers();
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
    });
    const open = jest.spyOn(window, "open").mockImplementation(() => null);
    render(<SignInWithYourSelf challengeDID={challengeDid} />);
    fireEvent.click(
      screen.getByRole("button", { name: /Sign in with your/i })
    );
    expect(assignActiveWindow).toHaveBeenCalledWith(
      expect.stringContaining(`challenge=${challengeDid}`)
    );
    expect(assignActiveWindow).not.toHaveBeenCalledWith(
      MOBILE_APP_STORE_URLS.ios
    );
    jest.advanceTimersByTime(1500);
    expect(assignActiveWindow).toHaveBeenLastCalledWith(
      MOBILE_APP_STORE_URLS.ios
    );
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
    jest.useRealTimers();
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value: originalUserAgent,
    });
  });

  it("should open the challenge link before the Play Store on Android", () => {
    jest.useFakeTimers();
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value:
        "Mozilla/5.0 (Linux; Android 14; Pixel) AppleWebKit/537.36 Chrome/123.0.0.0 Mobile Safari/537.36",
    });
    const open = jest.spyOn(window, "open").mockImplementation(() => null);
    render(<SignInWithYourSelf challengeDID={challengeDid} />);
    fireEvent.click(
      screen.getByRole("button", { name: /Sign in with your/i })
    );
    expect(assignActiveWindow).toHaveBeenCalledWith(
      expect.stringContaining(`challenge=${challengeDid}`)
    );
    expect(assignActiveWindow).not.toHaveBeenCalledWith(
      MOBILE_APP_STORE_URLS.android
    );
    jest.advanceTimersByTime(1500);
    expect(assignActiveWindow).toHaveBeenLastCalledWith(
      MOBILE_APP_STORE_URLS.android
    );
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
    jest.useRealTimers();
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value: originalUserAgent,
    });
  });

  it("should handle non-200 polling response without setting authenticated", async () => {
    jest.useFakeTimers();
    const non200FetchMock = jest
      .fn()
      .mockImplementation((input: RequestInfo | URL) => {
        const url = input.toString();
        if (url.includes("/challenges")) {
          return Promise.resolve({
            status: 200,
            json: () =>
              Promise.resolve({
                challenge: challengeDid,
                challengeUrl: "http://challenge-url",
              }),
          });
        }
        if (url.includes("/auth")) {
          return Promise.resolve({
            status: 500,
            json: () => Promise.resolve({ error: "Server Error" }),
          });
        }
        return Promise.resolve({
          status: 404,
          json: () => Promise.resolve({}),
        });
      });
    window.fetch = non200FetchMock;

    render(
      <SignInWithYourSelf
        createChallengeUrl={createChallengeUrl}
        pollForAuthUrl={checkAuthUrl}
        challengeDID={challengeDid}
        onSiwysPress={onSiwysPress}
        successComponent={<div data-testid="success">Success</div>}
      />
    );

    await waitFor(
      () => {
        expect(non200FetchMock).toHaveBeenLastCalledWith(
          `${checkAuthUrl}?challenge=${challengeDid}`
        );
      },
      { timeout: 6000 }
    );

    jest.advanceTimersByTime(5000);

    expect(screen.queryByTestId("success")).not.toBeInTheDocument();
  });

  it("starts the extension sign-in flow on desktop Chromium", async () => {
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 Chrome/123.0.0.0 Safari/537.36",
    });
    const logSpy = jest.spyOn(console, "info").mockImplementation();
    let signInRequest: any;
    const extensionResponder = (event: MessageEvent) => {
      const request = event.data;
      if (request.source !== "self-id-partner-web-sdk") return;

      if (request.type === "self-id:extension:detect") {
        window.dispatchEvent(
          new MessageEvent("message", {
            source: window,
            data: {
              source: "self-id-browser-extension",
              version: "1",
              type: "self-id:extension:available",
              requestId: request.requestId,
            },
          })
        );
      }
      if (request.type === "self-id:extension:sign-in") {
        signInRequest = request;
        window.dispatchEvent(
          new MessageEvent("message", {
            source: window,
            data: {
              source: "self-id-browser-extension",
              version: "1",
              type: "self-id:extension:status",
              requestId: request.requestId,
              status: "approved",
            },
          })
        );
      }
    };
    window.addEventListener("message", extensionResponder);

    render(<SignInWithYourSelf challengeDID={challengeDid} />);
    await userEvent.click(
      screen.getByRole("button", { name: /Sign in with your/i })
    );

    await waitFor(() => expect(signInRequest).toBeDefined());
    expect(signInRequest.payload).toEqual({
      challengeDID: challengeDid,
      challengeUrl: expect.stringContaining(`challenge=${challengeDid}`),
    });
    expect(
      screen.queryByText("Approve the request in the SELF browser extension.")
    ).not.toBeInTheDocument();
    await waitFor(() => {
      expect(
        logSpy.mock.calls.some(([, message]) =>
          String(message).includes("Approval received")
        )
      ).toBe(true);
    });

    window.removeEventListener("message", extensionResponder);
    logSpy.mockRestore();
  });

  it("reports a stable result and sends the partner mark", async () => {
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 Chrome/123.0.0.0 Safari/537.36",
    });
    const onExtensionResult = jest.fn();
    let signInRequest: any;
    const extensionResponder = (event: MessageEvent) => {
      const request = event.data;
      if (request.source !== "self-id-partner-web-sdk") return;

      if (request.type === "self-id:extension:detect") {
        window.dispatchEvent(
          new MessageEvent("message", {
            source: window,
            data: {
              source: "self-id-browser-extension",
              version: "1",
              type: "self-id:extension:available",
              requestId: request.requestId,
            },
          })
        );
      }
      if (request.type === "self-id:extension:sign-in") {
        signInRequest = request;
        window.dispatchEvent(
          new MessageEvent("message", {
            source: window,
            data: {
              source: "self-id-browser-extension",
              version: "1",
              type: "self-id:extension:status",
              requestId: request.requestId,
              status: "error",
              error: "The request expired.",
            },
          })
        );
      }
    };
    window.addEventListener("message", extensionResponder);

    render(
      <SignInWithYourSelf
        challengeDID={challengeDid}
        onExtensionResult={onExtensionResult}
        partner={{
          name: "DMV",
          imageUrl: "javascript:alert(1)",
        }}
      />
    );
    await userEvent.click(
      screen.getByRole("button", { name: /Sign in with your/i })
    );

    await waitFor(() =>
      expect(onExtensionResult).toHaveBeenCalledWith(
        expect.objectContaining({
          challengeDID: challengeDid,
          status: "error",
          code: "expired",
        })
      )
    );
    expect(signInRequest.payload.partner).toEqual({ name: "DMV" });
    expect(screen.queryByText("The request expired.")).not.toBeInTheDocument();

    window.removeEventListener("message", extensionResponder);
  });

  it("completes sign-in when the poll reports challengeResponseSuccess", async () => {
    jest.useFakeTimers();
    const onAuthenticated = jest.fn();
    const coreFetch = jest.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = input.toString();
      if (url.includes("/challenges")) {
        return Promise.resolve({
          status: 200,
          json: () =>
            Promise.resolve({
              challenge: challengeDid,
              challengeUrl,
            }),
        });
      }
      return Promise.resolve({
        status: 200,
        json: () =>
          Promise.resolve({
            challengeResponseSuccess: true,
            userSessionDid: "did:user",
          }),
      });
    });
    window.fetch = coreFetch;

    render(
      <SignInWithYourSelf
        createChallengeUrl={createChallengeUrl}
        pollForAuthUrl={checkAuthUrl}
        onAuthenticated={onAuthenticated}
        successComponent={<div data-testid="success">Success</div>}
      />
    );

    await waitFor(
      () => {
        expect(coreFetch).toHaveBeenCalledWith(
          `${checkAuthUrl}?challenge=${challengeDid}`
        );
      },
      { timeout: 6000 }
    );
    jest.advanceTimersByTime(5000);

    await waitFor(() => {
      expect(screen.getByTestId("success")).toBeInTheDocument();
    });
    expect(onAuthenticated).toHaveBeenCalledWith({ did: "did:user" });
  });

  it("does not complete a molecule request when the signature brought no molecules", async () => {
    jest.useFakeTimers();
    const onAuthenticated = jest.fn();
    window.fetch = jest.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = input.toString();
      if (url.includes("/challenges")) {
        return Promise.resolve({
          status: 200,
          json: () =>
            Promise.resolve({
              challenge: challengeDid,
              challengeUrl,
            }),
        });
      }
      return Promise.resolve({
        status: 200,
        json: () =>
          Promise.resolve({
            challengeResponseSuccess: true,
            match: false,
            credentials: [],
            userSessionDid: "did:user",
          }),
      });
    });

    render(
      <SignInWithYourSelf
        createChallengeUrl={createChallengeUrl}
        pollForAuthUrl={checkAuthUrl}
        requestedCredentials={[{ schema: "did:test:linkedin" }]}
        onAuthenticated={onAuthenticated}
        successComponent={<div data-testid="success">Success</div>}
      />
    );

    await waitFor(
      () => {
        expect(window.fetch).toHaveBeenCalledWith(
          `${checkAuthUrl}?challenge=${challengeDid}`
        );
      },
      { timeout: 6000 }
    );
    jest.advanceTimersByTime(5000);

    await waitFor(() => {
      const polls = (window.fetch as jest.Mock).mock.calls.filter(([url]) =>
        String(url).includes("?challenge=")
      );
      expect(polls.length).toBeGreaterThan(1);
    });
    expect(screen.queryByTestId("success")).not.toBeInTheDocument();
    expect(onAuthenticated).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  it("completes a molecule request when the poll reports a match", async () => {
    jest.useFakeTimers();
    const onAuthenticated = jest.fn();
    window.fetch = jest.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = input.toString();
      if (url.includes("/challenges")) {
        return Promise.resolve({
          status: 200,
          json: () =>
            Promise.resolve({
              challenge: challengeDid,
              challengeUrl,
            }),
        });
      }
      return Promise.resolve({
        status: 200,
        json: () =>
          Promise.resolve({
            match: true,
            credentials: [{ schema: "did:test:linkedin" }],
            userSessionDid: "did:user",
          }),
      });
    });

    render(
      <SignInWithYourSelf
        createChallengeUrl={createChallengeUrl}
        pollForAuthUrl={checkAuthUrl}
        requestedCredentials={[{ schema: "did:test:linkedin" }]}
        onAuthenticated={onAuthenticated}
        successComponent={<div data-testid="success">Success</div>}
      />
    );

    await waitFor(
      () => {
        expect(window.fetch).toHaveBeenCalledWith(
          `${checkAuthUrl}?challenge=${challengeDid}`
        );
      },
      { timeout: 6000 }
    );
    jest.advanceTimersByTime(5000);

    await waitFor(() => {
      expect(screen.getByTestId("success")).toBeInTheDocument();
    });
    expect(onAuthenticated).toHaveBeenCalledWith({ did: "did:user" });
    jest.useRealTimers();
  });

  it("asks for another challenge after the request expires", async () => {
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 Chrome/123.0.0.0 Safari/537.36",
    });
    const created = ["did:first", "did:second"];
    let posts = 0;
    window.fetch = jest.fn().mockImplementation(() => {
      const did = created[Math.min(posts, created.length - 1)];
      posts += 1;
      return Promise.resolve({
        status: 200,
        json: () =>
          Promise.resolve({
            challengeDid: did,
            challengeUrl: `http://challenge-url?challenge=${did}`,
          }),
      });
    });
    let signInRequest: any;
    const extensionResponder = (event: MessageEvent) => {
      const request = event.data;
      if (request.source !== "self-id-partner-web-sdk") return;

      if (request.type === "self-id:extension:detect") {
        window.dispatchEvent(
          new MessageEvent("message", {
            source: window,
            data: {
              source: "self-id-browser-extension",
              version: "1",
              type: "self-id:extension:available",
              requestId: request.requestId,
            },
          })
        );
      }
      if (request.type === "self-id:extension:sign-in") {
        signInRequest = request;
        window.dispatchEvent(
          new MessageEvent("message", {
            source: window,
            data: {
              source: "self-id-browser-extension",
              version: "1",
              type: "self-id:extension:status",
              requestId: request.requestId,
              status: "error",
              error: "The request expired.",
            },
          })
        );
      }
    };
    window.addEventListener("message", extensionResponder);

    render(<SignInWithYourSelf createChallengeUrl={createChallengeUrl} />);
    expect(await screen.findByTestId("qr-code")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /Sign in with your/i })
    );
    await waitFor(() =>
      expect(signInRequest?.payload.challengeDID).toBe("did:first")
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /Sign in with your/i })
      ).toBeEnabled()
    );
    expect(screen.queryByText("The request expired.")).not.toBeInTheDocument();
    expect(posts).toBe(2);

    signInRequest = undefined;
    await userEvent.click(
      screen.getByRole("button", { name: /Sign in with your/i })
    );
    await waitFor(() =>
      expect(signInRequest?.payload.challengeDID).toBe("did:second")
    );

    window.removeEventListener("message", extensionResponder);
  });

  it("does not send a sign-in request when unmounted during extension detection", async () => {
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 Chrome/123.0.0.0 Safari/537.36",
    });
    const postMessageSpy = jest
      .spyOn(window, "postMessage")
      .mockImplementation(() => {});

    const { unmount } = render(
      <SignInWithYourSelf challengeDID={challengeDid} />
    );
    await userEvent.click(
      screen.getByRole("button", { name: /Sign in with your/i })
    );
    await waitFor(() => expect(postMessageSpy).toHaveBeenCalled());
    const detectRequest = postMessageSpy.mock.calls[0][0];
    expect(detectRequest.type).toBe("self-id:extension:detect");

    unmount();
    window.dispatchEvent(
      new MessageEvent("message", {
        source: window,
        data: {
          source: "self-id-browser-extension",
          version: "1",
          type: "self-id:extension:available",
          requestId: detectRequest.requestId,
        },
      })
    );
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(
      postMessageSpy.mock.calls.map(([message]) => message.type)
    ).toEqual(["self-id:extension:detect"]);
    postMessageSpy.mockRestore();
  });

  it("opens the Chrome browser store in a new tab when the extension is missing", async () => {
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 Chrome/123.0.0.0 Safari/537.36",
    });
    const open = jest.spyOn(window, "open").mockImplementation(() => null);

    render(
      <SignInWithYourSelf
        challengeDID={challengeDid}
        extensionConfig={{ detectionTimeoutMs: 1 }}
      />
    );
    await userEvent.click(
      screen.getByRole("button", { name: /Sign in with your/i })
    );

    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(EXTENSION_STORE_URLS.chrome, "_blank")
    );
    expect(assignActiveWindow).not.toHaveBeenCalledWith(
      EXTENSION_STORE_URLS.chrome
    );
    expect(screen.getByTestId("qr-container")).toBeInTheDocument();
    expect(
      screen.getByText(
        /SELF browser extension not detected\. Scan this QR with the SELF app/i
      )
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", {
        name: "SELF browser extension not detected",
      })
    ).not.toBeInTheDocument();
    open.mockRestore();
  });

  it("opens the browser store in a new tab when the extension is missing", async () => {
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 Firefox/123.0",
    });
    const open = jest.spyOn(window, "open").mockImplementation(() => null);

    render(
      <SignInWithYourSelf
        challengeDID={challengeDid}
        extensionConfig={{ detectionTimeoutMs: 1 }}
      />
    );
    await userEvent.click(
      screen.getByRole("button", { name: /Sign in with your/i })
    );

    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(EXTENSION_STORE_URLS.firefox, "_blank")
    );
    expect(assignActiveWindow).not.toHaveBeenCalledWith(
      EXTENSION_STORE_URLS.firefox
    );
    expect(screen.getByTestId("qr-code")).toBeInTheDocument();
    expect(
      screen.getByText(
        /SELF browser extension not detected\. Scan this QR with the SELF app/i
      )
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", {
        name: "SELF browser extension not detected",
      })
    ).not.toBeInTheDocument();
    open.mockRestore();
  });

  it("should open the challenge link before the App Store on mobile Safari", () => {
    jest.useFakeTimers();
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
    });
    const open = jest.spyOn(window, "open").mockImplementation(() => null);
    render(<SignInWithYourSelf challengeDID={challengeDid} />);
    fireEvent.click(screen.getByRole("button", { name: /Sign in with your/i }));
    expect(assignActiveWindow).toHaveBeenCalledWith(
      expect.stringContaining(`challenge=${challengeDid}`)
    );
    expect(assignActiveWindow).not.toHaveBeenCalledWith(
      MOBILE_APP_STORE_URLS.ios
    );
    jest.advanceTimersByTime(1500);
    expect(assignActiveWindow).toHaveBeenLastCalledWith(
      MOBILE_APP_STORE_URLS.ios
    );
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it("should open the challenge link before the Play Store on Android", () => {
    jest.useFakeTimers();
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value:
        "Mozilla/5.0 (Linux; Android 14; Pixel) AppleWebKit/537.36 Chrome/123.0.0.0 Mobile Safari/537.36",
    });
    const open = jest.spyOn(window, "open").mockImplementation(() => null);
    render(<SignInWithYourSelf challengeDID={challengeDid} />);
    fireEvent.click(screen.getByRole("button", { name: /Sign in with your/i }));
    expect(assignActiveWindow).toHaveBeenCalledWith(
      expect.stringContaining(`challenge=${challengeDid}`)
    );
    expect(assignActiveWindow).not.toHaveBeenCalledWith(
      MOBILE_APP_STORE_URLS.android
    );
    jest.advanceTimersByTime(1500);
    expect(assignActiveWindow).toHaveBeenLastCalledWith(
      MOBILE_APP_STORE_URLS.android
    );
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });
});
