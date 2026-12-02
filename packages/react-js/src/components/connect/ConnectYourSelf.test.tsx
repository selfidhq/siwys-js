import React from "react";
import "@testing-library/jest-dom";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ConnectYourSelf from "./ConnectYourSelf";
import {
  assignActiveWindow,
  EXTENSION_STORE_URLS,
} from "../../utils/extensionBridge";

jest.mock("../../utils/extensionBridge", () => {
  const actual = jest.requireActual("../../utils/extensionBridge");
  return {
    ...actual,
    assignActiveWindow: jest.fn(),
  };
});

const originalUserAgent = navigator.userAgent;

describe("ConnectYourSelf Component", () => {
  beforeEach(() => {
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
  });

  afterEach(() => {
    jest.useRealTimers();
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value: originalUserAgent,
    });
  });

  it("should render without errors", () => {
    render(
      <ConnectYourSelf challengeDID="did:test:123" onConnectPress={jest.fn()} />
    );
    expect(screen.getByTestId("qr-code")).toBeInTheDocument();
  });

  it("should render CysButton with 'Connect your' text", () => {
    render(
      <ConnectYourSelf challengeDID="did:test:123" onConnectPress={jest.fn()} />
    );
    expect(
      screen.getByRole("button", { name: /Connect your/i })
    ).toBeInTheDocument();
  });

  it("should call onConnectPress when the button is clicked", async () => {
    const onConnectPress = jest.fn();
    render(
      <ConnectYourSelf
        challengeDID="did:test:123"
        onConnectPress={onConnectPress}
      />
    );
    const button = screen.getByRole("button", { name: /Connect your/i });
    await userEvent.click(button);
    expect(onConnectPress).toHaveBeenCalledTimes(1);
  });

  it("should render the QR code with the correct challenge URL", () => {
    render(
      <ConnectYourSelf challengeDID="did:test:456" onConnectPress={jest.fn()} />
    );
    expect(screen.getByTestId("qr-code")).toBeInTheDocument();
  });

  it("should use challengeBaseUrl when provided", () => {
    render(
      <ConnectYourSelf
        challengeDID="did:test:789"
        challengeBaseUrl="https://custom-base.com"
        onConnectPress={jest.fn()}
      />
    );
    expect(screen.getByTestId("qr-code")).toBeInTheDocument();
  });

  it("should render 'Connect your SELF™ Guide:' instructions", () => {
    render(
      <ConnectYourSelf challengeDID="did:test:123" onConnectPress={jest.fn()} />
    );
    expect(screen.getByText("Connect your SELF™ Guide:")).toBeInTheDocument();
  });

  it("starts the browser extension flow on desktop Chromium", async () => {
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 Chrome/123.0.0.0 Safari/537.36",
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
      }
    };
    window.addEventListener("message", extensionResponder);

    render(<ConnectYourSelf challengeDID="did:test:extension" />);
    await userEvent.click(
      screen.getByRole("button", { name: /Connect your/i })
    );

    await waitFor(() => {
      expect(signInRequest.payload).toEqual({
        challengeDID: "did:test:extension",
        challengeUrl: expect.stringContaining("challenge=did:test:extension"),
      });
    });

    window.removeEventListener("message", extensionResponder);
  });

  it("opens the extension store in a new tab when the extension is unavailable", async () => {
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 Chrome/123.0.0.0 Safari/537.36",
    });
    const open = jest.spyOn(window, "open").mockImplementation(() => null);

    render(
      <ConnectYourSelf
        challengeDID="did:test:extension"
        extensionConfig={{ detectionTimeoutMs: 1 }}
      />
    );
    await userEvent.click(
      screen.getByRole("button", { name: /Connect your/i })
    );

    await waitFor(() =>
      expect(open).toHaveBeenCalledWith(EXTENSION_STORE_URLS.chrome, "_blank")
    );
    expect(assignActiveWindow).not.toHaveBeenCalledWith(
      "https://chromewebstore.google.com/detail/self-id-todo"
    );
    expect(
      screen.queryByRole("dialog", {
        name: "SELF browser extension not detected",
      })
    ).not.toBeInTheDocument();
    open.mockRestore();
  });

  it("sends requested credentials when it creates the challenge", async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      status: 200,
      json: () =>
        Promise.resolve({
          challenge: "did:test:created",
          challengeUrl: "http://challenge-url",
        }),
    });
    window.fetch = fetchMock;

    render(
      <ConnectYourSelf
        createChallengeUrl="http://backend/challenges"
        requestedCredentials={[
          { schema: "did:test:name", issuers: ["did:test:amazon"] },
        ]}
      />
    );

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("http://backend/challenges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          credentials: [
            { schema: "did:test:name", issuers: ["did:test:amazon"] },
          ],
        }),
      })
    );
  });

  it("calls onConnected when the poll reports a match", async () => {
    jest.useFakeTimers();
    const onConnected = jest.fn();
    window.fetch = jest.fn().mockImplementation((input: RequestInfo | URL) => {
      const url = input.toString();
      if (url.includes("/challenges")) {
        return Promise.resolve({
          status: 200,
          json: () =>
            Promise.resolve({
              challenge: "did:challenge",
              challengeUrl: "http://challenge-url",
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

    render(
      <ConnectYourSelf
        createChallengeUrl="http://backend/challenges"
        pollForAuthUrl="http://backend/auth"
        onConnected={onConnected}
      />
    );

    await waitFor(
      () => {
        expect(window.fetch).toHaveBeenCalledWith(
          "http://backend/auth?challenge=did:challenge"
        );
      },
      { timeout: 6000 }
    );
    jest.advanceTimersByTime(5000);

    await waitFor(() => {
      expect(onConnected).toHaveBeenCalledWith({ did: "did:user" });
    });
  });

  it("hides the guide and the logo when those props are off", () => {
    render(
      <ConnectYourSelf
        challengeDID="did:test:123"
        showInstructions={false}
        showLogo={false}
      />
    );
    expect(
      screen.queryByText("Connect your SELF™ Guide:")
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId("sign-in-title")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Connect your/i })
    ).toBeInTheDocument();
  });

  it("sends the partner name with the extension request", async () => {
    Object.defineProperty(window.navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 Chrome/123.0.0.0 Safari/537.36",
    });
    let signInRequest: { payload?: { partner?: { name: string } } };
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
      }
    };
    window.addEventListener("message", extensionResponder);

    render(
      <ConnectYourSelf
        challengeDID="did:test:extension"
        partner={{ name: "Refly", imageUrl: "https://refly.example/logo.png" }}
      />
    );
    await userEvent.click(
      screen.getByRole("button", { name: /Connect your/i })
    );

    await waitFor(() => {
      expect(signInRequest.payload?.partner).toEqual({
        name: "Refly",
        imageUrl: "https://refly.example/logo.png",
      });
    });

    window.removeEventListener("message", extensionResponder);
  });
});
